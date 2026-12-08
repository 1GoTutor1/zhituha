-- Store first-touch attribution and one activation milestone only.
alter table public.players
  add column acquisition_source text,
  add column first_work_at timestamptz,
  add constraint players_acquisition_source_format_ck
    check (acquisition_source is null or acquisition_source ~ '^(src_[a-z0-9]{2,10}_[a-z0-9]{1,20}|referral|family_invite)$');

-- Funnel reads use a 30-day signup window. This index keeps that range scan
-- bounded as the player table grows; player_id indexes already cover the
-- daily-visit and paid-order existence checks.
create index players_growth_created_at_idx on public.players (created_at desc);

create or replace function public.admin_growth_funnel_rpc()
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
  with settings as (
    select (statement_timestamp() at time zone 'Europe/Moscow')::date as today
  ), cohort as (
    select p.id,
      coalesce(p.acquisition_source, 'untracked') as source,
      p.created_at,
      (p.created_at at time zone 'Europe/Moscow')::date as signup_day,
      p.first_work_at
    from public.players p
    where p.created_at >= statement_timestamp() - interval '30 days'
      and p.role not in ('admin', 'superadmin')
      and p.is_banned is distinct from true
  ), source_metrics as (
    select c.source,
      count(*) as registrations,
      count(*) filter (where c.first_work_at is not null) as first_work,
      count(*) filter (where c.signup_day <= s.today - 1) as eligible_d1,
      count(*) filter (
        where c.signup_day <= s.today - 1
          and exists (
            select 1 from public.referral_visit_days v
            where v.player_id = c.id and v.visit_date = c.signup_day + 1
          )
      ) as returned_d1,
      count(*) filter (where c.signup_day <= s.today - 7) as eligible_d7,
      count(*) filter (
        where c.signup_day <= s.today - 7
          and exists (
            select 1 from public.referral_visit_days v
            where v.player_id = c.id and v.visit_date = c.signup_day + 7
          )
      ) as returned_d7,
      count(*) filter (
        where exists (
          select 1 from public.donation_orders o
          where o.player_id = c.id and o.status = 'paid'
            and o.paid_at is not null and o.paid_at >= c.created_at
        )
      ) as payers
    from cohort c
    cross join settings s
    group by c.source
  )
  select jsonb_build_object(
    'window_days', 30,
    'generated_at', statement_timestamp(),
    'sources', coalesce(
      jsonb_agg(jsonb_build_object(
        'source', source,
        'registrations', registrations,
        'first_work', first_work,
        'eligible_d1', eligible_d1,
        'returned_d1', returned_d1,
        'eligible_d7', eligible_d7,
        'returned_d7', returned_d7,
        'payers', payers
      ) order by registrations desc, source),
      '[]'::jsonb
    )
  )
  from source_metrics;
$function$;

revoke all on function public.admin_growth_funnel_rpc() from public, anon, authenticated;
grant execute on function public.admin_growth_funnel_rpc() to service_role;

notify pgrst, 'reload schema';


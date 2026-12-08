
create index if not exists donation_orders_paid_at_growth_idx
  on public.donation_orders (paid_at)
  include (player_id, stars_amount)
  where status = 'paid' and paid_at is not null;

create index if not exists player_daily_missions_date_growth_idx
  on public.player_daily_missions (mission_date)
  include (player_id, progress, target);

create index if not exists season_pass_daily_quests_date_growth_idx
  on public.season_pass_daily_quests (quest_date)
  include (player_id, progress, target, completed);

create or replace function public.admin_growth_funnel_rpc()
returns jsonb
language sql
stable
security definer
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $function$
  with settings as (
    select
      (statement_timestamp() at time zone 'Europe/Moscow')::date as today,
      statement_timestamp() as now_at
  ),
  cohort as (
    select
      p.id,
      coalesce(p.acquisition_source, 'untracked') as source,
      p.created_at,
      (p.created_at at time zone 'Europe/Moscow')::date as signup_day,
      p.first_work_at
    from public.players p
    cross join settings s
    where p.created_at >= s.now_at - interval '60 days'
      and p.role not in ('admin', 'superadmin')
      and p.is_banned is distinct from true
  ),
  source_metrics as (
    select
      c.source,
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
      count(*) filter (where c.signup_day <= s.today - 30) as eligible_d30,
      count(*) filter (
        where c.signup_day <= s.today - 30
          and exists (
            select 1 from public.referral_visit_days v
            where v.player_id = c.id and v.visit_date = c.signup_day + 30
          )
      ) as returned_d30,
      count(*) filter (
        where exists (
          select 1 from public.donation_orders o
          where o.player_id = c.id
            and o.status = 'paid'
            and o.paid_at is not null
            and o.paid_at >= c.created_at
        )
      ) as payers
    from cohort c
    cross join settings s
    group by c.source
  ),
  activity as (
    select
      count(distinct v.player_id) filter (where v.visit_date = s.today) as dau,
      count(distinct v.player_id) filter (where v.visit_date between s.today - 29 and s.today) as mau
    from settings s
    left join public.referral_visit_days v
      on v.visit_date between s.today - 29 and s.today
  ),
  monetization as (
    select
      count(distinct o.player_id) filter (where o.paid_at >= s.now_at - interval '30 days') as payers_30d,
      coalesce(sum(o.stars_amount), 0) as revenue_total_stars,
      coalesce(sum(o.stars_amount) filter (where o.paid_at >= s.now_at - interval '30 days'), 0) as revenue_30d_stars
    from settings s
    left join public.donation_orders o
      on o.status = 'paid' and o.paid_at is not null
  ),
  daily_quests as (
    select
      count(m.player_id) as assigned_tasks,
      count(*) filter (where m.progress > 0) as started_tasks,
      count(*) filter (where m.progress >= m.target) as completed_tasks,
      count(distinct m.player_id) as assigned_players,
      count(distinct m.player_id) filter (where m.progress > 0) as started_players,
      count(distinct m.player_id) filter (where m.progress >= m.target) as completed_players
    from settings s
    left join public.player_daily_missions m
      on m.mission_date between s.today - 29 and s.today
  ),
  season_quests as (
    select
      count(q.player_id) as assigned_tasks,
      count(*) filter (where q.progress > 0) as started_tasks,
      count(*) filter (where q.completed or q.progress >= q.target) as completed_tasks,
      count(distinct q.player_id) as assigned_players,
      count(distinct q.player_id) filter (where q.progress > 0) as started_players,
      count(distinct q.player_id) filter (where q.completed or q.progress >= q.target) as completed_players
    from settings s
    left join public.season_pass_daily_quests q
      on q.quest_date between s.today - 29 and s.today
  )
  select jsonb_build_object(
    'window_days', 60,
    'generated_at', statement_timestamp(),
    'activity', (
      select jsonb_build_object(
        'dau', a.dau,
        'mau', a.mau,
        'dau_mau_pct', coalesce(round(100.0 * a.dau / nullif(a.mau, 0), 1), 0)
      ) from activity a
    ),
    'monetization', (
      select jsonb_build_object(
        'payers_30d', m.payers_30d,
        'payer_pct_30d', coalesce(round(100.0 * m.payers_30d / nullif(a.mau, 0), 1), 0),
        'revenue_total_stars', m.revenue_total_stars,
        'revenue_30d_stars', m.revenue_30d_stars,
        'arpu_30d_stars', coalesce(round(m.revenue_30d_stars::numeric / nullif(a.mau, 0), 1), 0)
      ) from monetization m cross join activity a
    ),
    'quests', jsonb_build_object(
      'daily', (select to_jsonb(d) from daily_quests d),
      'season', (select to_jsonb(q) from season_quests q)
    ),
    'sources', coalesce(
      (select jsonb_agg(jsonb_build_object(
        'source', source,
        'registrations', registrations,
        'first_work', first_work,
        'eligible_d1', eligible_d1,
        'returned_d1', returned_d1,
        'eligible_d7', eligible_d7,
        'returned_d7', returned_d7,
        'eligible_d30', eligible_d30,
        'returned_d30', returned_d30,
        'payers', payers
      ) order by registrations desc, source) from source_metrics),
      '[]'::jsonb
    )
  );
$function$;

revoke all on function public.admin_growth_funnel_rpc() from public, anon, authenticated;
grant execute on function public.admin_growth_funnel_rpc() to service_role;


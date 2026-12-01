-- Keep applications for seven days and make them reversible. Leaving a family
-- starts a 24-hour cooldown before the player can join or create another one.

update public.family_requests
set expires_at = least(expires_at, created_at + interval '7 days')
where request_type = 'application'
  and status = 'pending';

update public.family_requests
set status = 'expired'
where request_type = 'application'
  and status = 'pending'
  and expires_at <= clock_timestamp();

create or replace function public.family_create_rpc(p_player_id uuid, p_name text, p_tag text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  p public.players;
  family_id uuid;
  clean_name text := regexp_replace(btrim(coalesce(p_name,'')), '\s+', ' ', 'g');
  clean_tag text := upper(regexp_replace(btrim(coalesce(p_tag,'')), '[^[:alnum:]]', '', 'g'));
begin
  if length(clean_name) < 3 or length(clean_name) > 24 then
    return jsonb_build_object('error','Название семьи: от 3 до 24 символов');
  end if;
  if length(clean_tag) < 2 or length(clean_tag) > 5 then
    return jsonb_build_object('error','Тег семьи: от 2 до 5 букв или цифр');
  end if;

  select * into p from public.players where id = p_player_id for update;
  if not found then return jsonb_build_object('error','Игрок не найден'); end if;
  if coalesce(p.player_level,1) < 5 then return jsonb_build_object('error','Создать семью можно с 5 уровня'); end if;
  if exists(select 1 from public.family_memberships where player_id = p_player_id and left_at is null) then
    return jsonb_build_object('error','Ты уже состоишь в семье');
  end if;
  if p.family_switch_until > clock_timestamp() then
    return jsonb_build_object('error','После выхода из семьи до вступления или создания новой осталось ждать: ' || ceil(extract(epoch from (p.family_switch_until - clock_timestamp())) / 3600)::int || ' ч.');
  end if;
  if coalesce(p.money,0) < 50000 then return jsonb_build_object('error','Для создания семьи нужно 50 000 ₽'); end if;

  begin
    insert into public.families(name,tag,leader_id)
    values(clean_name,clean_tag,p_player_id)
    returning id into family_id;
  exception when unique_violation then
    return jsonb_build_object('error','Название или тег семьи уже заняты');
  end;

  insert into public.family_memberships(family_id,player_id,member_role)
  values(family_id,p_player_id,'leader');
  update public.family_requests
  set status = 'cancelled'
  where player_id = p_player_id and status = 'pending';
  update public.players
  set money = money - 50000, family_switch_until = null
  where id = p_player_id
  returning * into p;

  return jsonb_build_object('success',true,'family_id',family_id,'money',p.money);
end;
$$;

create or replace function public.family_apply_rpc(p_player_id uuid, p_family_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  p public.players;
  family_row public.families;
begin
  select * into p from public.players where id = p_player_id for update;
  if not found then return jsonb_build_object('error','Игрок не найден'); end if;
  if exists(select 1 from public.family_memberships where player_id = p_player_id and left_at is null) then
    return jsonb_build_object('error','Сначала выйди из своей семьи');
  end if;
  if p.family_switch_until > clock_timestamp() then
    return jsonb_build_object('error','После выхода из семьи до вступления осталось ждать: ' || ceil(extract(epoch from (p.family_switch_until - clock_timestamp())) / 3600)::int || ' ч.');
  end if;

  select * into family_row from public.families where id = p_family_id and disbanded_at is null;
  if not found then return jsonb_build_object('error','Семья не найдена'); end if;
  if (select count(*) from public.family_memberships where family_id = p_family_id and left_at is null) >= 10 then
    return jsonb_build_object('error','В семье уже 10 участников');
  end if;

  update public.family_requests
  set status = 'expired'
  where player_id = p_player_id and status = 'pending' and expires_at <= clock_timestamp();
  if exists (
    select 1 from public.family_requests
    where player_id = p_player_id and status = 'pending'
      and request_type = 'invite' and family_id = p_family_id
  ) then
    return jsonb_build_object('error','У тебя уже есть приглашение от этой семьи');
  end if;
  if exists (
    select 1 from public.family_requests
    where player_id = p_player_id and family_id = p_family_id
      and status = 'pending' and request_type = 'application'
  ) then
    return jsonb_build_object('error','Заявка в эту семью уже отправлена');
  end if;

  update public.family_requests
  set status = 'cancelled'
  where player_id = p_player_id and status = 'pending' and request_type = 'application';

  insert into public.family_requests(family_id,player_id,created_by,request_type,expires_at)
  values(p_family_id,p_player_id,p_player_id,'application',clock_timestamp() + interval '7 days');

  return jsonb_build_object('success',true,'expires_in_hours',168);
end;
$$;

create or replace function public.family_leave_rpc(p_player_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  member public.family_memberships;
  family_row public.families;
  successor public.family_memberships;
  v_season_no bigint;
begin
  select * into member from public.family_memberships where player_id=p_player_id and left_at is null for update;
  if not found then return jsonb_build_object('error','Ты не состоишь в семье'); end if;
  select * into family_row from public.families where id=member.family_id for update;
  v_season_no := public.family_ensure_current_season();
  if member.member_role='leader' then
    select m.* into successor from public.family_memberships m
    left join lateral (select coalesce(sum(cp.points),0)::integer as points from public.family_cycle_points cp where cp.membership_id=m.id and cp.season_no=v_season_no) score on true
    where m.family_id=member.family_id and m.left_at is null and m.player_id<>p_player_id
    order by case when m.player_id=family_row.deputy_id then 0 else 1 end, score.points desc, m.joined_at asc limit 1 for update of m;
    if successor.id is null then
      update public.families set leader_id=null,deputy_id=null,disbanded_at=clock_timestamp() where id=member.family_id;
      update public.family_territories set owner_family_id=null,defense_value=base_value,captured_at=null,updated_at=clock_timestamp() where owner_family_id=member.family_id;
      update public.family_requests set status='cancelled' where family_id=member.family_id and status='pending';
    else
      update public.family_memberships set member_role='member' where family_id=member.family_id and player_id=family_row.leader_id and left_at is null;
      update public.family_memberships set member_role='leader' where id=successor.id;
      update public.families set leader_id=successor.player_id,
        deputy_id=case when successor.player_id=family_row.deputy_id then null else family_row.deputy_id end
      where id=member.family_id;
    end if;
  elsif member.member_role='deputy' then
    update public.families set deputy_id=null where id=member.family_id;
  end if;
  update public.family_memberships set left_at=clock_timestamp() where id=member.id;
  update public.players set family_switch_until=clock_timestamp()+interval '24 hours' where id=p_player_id;
  return jsonb_build_object('success',true,'cooldown_hours',24);
end $$;

create or replace function public.family_cancel_application_rpc(p_player_id uuid, p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  cancelled_id uuid;
begin
  perform 1 from public.players where id = p_player_id for update;
  if not found then return jsonb_build_object('error','Игрок не найден'); end if;

  update public.family_requests
  set status = 'cancelled'
  where id = p_request_id
    and player_id = p_player_id
    and request_type = 'application'
    and status = 'pending'
    and expires_at > clock_timestamp()
  returning id into cancelled_id;

  if cancelled_id is null then
    return jsonb_build_object('error','Заявка уже закрыта или не найдена');
  end if;
  return jsonb_build_object('success',true,'request_id',cancelled_id);
end;
$$;

revoke all on function public.family_create_rpc(uuid,text,text),
  public.family_apply_rpc(uuid,uuid),
  public.family_leave_rpc(uuid),
  public.family_cancel_application_rpc(uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.family_create_rpc(uuid,text,text),
  public.family_apply_rpc(uuid,uuid),
  public.family_leave_rpc(uuid),
  public.family_cancel_application_rpc(uuid,uuid)
  to service_role;

notify pgrst, 'reload schema';

begin;

alter table public.players
  add column if not exists chat_is_muted boolean not null default false,
  add column if not exists chat_muted_until timestamptz,
  add column if not exists chat_mute_reason text;

create table if not exists public.game_chat_messages (
  id bigint generated always as identity primary key,
  player_id uuid not null references public.players(id) on delete cascade,
  nickname text not null,
  body text not null check (char_length(body) between 1 and 280),
  created_at timestamptz not null default clock_timestamp()
);

create index if not exists game_chat_messages_created_idx
  on public.game_chat_messages (created_at desc, id desc);
create index if not exists game_chat_messages_player_created_idx
  on public.game_chat_messages (player_id, created_at desc);

alter table public.game_chat_messages enable row level security;
revoke all on public.game_chat_messages from public, anon, authenticated;
grant select, insert, delete on public.game_chat_messages to service_role;
grant usage, select on sequence public.game_chat_messages_id_seq to service_role;

create or replace function public.game_chat_send_rpc(p_player_id uuid, p_message text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_player public.players%rowtype;
  v_message public.game_chat_messages%rowtype;
  v_last_sent_at timestamptz;
  v_retry_after integer;
  v_message_text text;
begin
  v_message_text := btrim(coalesce(p_message, ''));
  if v_player_id is null or char_length(v_message_text) < 1 or char_length(v_message_text) > 280 then
    return jsonb_build_object('error', 'Неверная длина сообщения', 'code', 'invalid_message');
  end if;

  -- Serialize chat writes so per-player cooldowns and the global 500-row cap
  -- cannot be bypassed by parallel requests.
  perform pg_catalog.pg_advisory_xact_lock(1837264101);
  select * into v_player
    from public.players
   where id = p_player_id
   for update;
  if not found then return jsonb_build_object('error', 'Игрок не найден', 'code', 'player_missing'); end if;
  if coalesce(v_player.is_banned, false) then
    return jsonb_build_object('error', 'Аккаунт заблокирован', 'code', 'banned');
  end if;
  if coalesce(v_player.is_subscribed, false) is distinct from true then
    return jsonb_build_object('error', 'Нет доступа к чату', 'code', 'not_subscribed');
  end if;
  if coalesce(v_player.chat_is_muted, false)
     and (v_player.chat_muted_until is null or v_player.chat_muted_until > pg_catalog.clock_timestamp()) then
    return jsonb_build_object('error', 'Тебе выдали мут', 'code', 'muted', 'muted_until', v_player.chat_muted_until);
  end if;

  select created_at into v_last_sent_at
    from public.game_chat_messages
   where player_id = p_player_id
   order by created_at desc, id desc
   limit 1;
  if v_last_sent_at is not null and v_last_sent_at > pg_catalog.clock_timestamp() - interval '3 seconds' then
    v_retry_after := greatest(1, ceil(extract(epoch from (v_last_sent_at + interval '3 seconds' - pg_catalog.clock_timestamp())))::integer);
    return jsonb_build_object('error', 'Пиши не так быстро', 'code', 'rate_limited', 'retry_after', v_retry_after);
  end if;
  if exists (
    select 1 from public.game_chat_messages
     where player_id = p_player_id
       and lower(btrim(body)) = lower(v_message_text)
       and created_at > pg_catalog.clock_timestamp() - interval '45 seconds'
  ) then
    return jsonb_build_object('error', 'Не отправляй одинаковое сообщение подряд', 'code', 'duplicate', 'retry_after', 45);
  end if;

  insert into public.game_chat_messages (player_id, nickname, body)
  values (p_player_id, left(coalesce(v_player.nickname, 'Игрок'), 40), v_message_text)
  returning * into v_message;

  delete from public.game_chat_messages
   where id in (
     select id from public.game_chat_messages
      order by created_at desc, id desc
      offset 500
   );

  return jsonb_build_object('message', jsonb_build_object(
    'id', v_message.id,
    'nickname', v_message.nickname,
    'body', v_message.body,
    'created_at', v_message.created_at
  ));
end;
$$;

revoke all on function public.game_chat_send_rpc(uuid, text) from public, anon, authenticated;
grant execute on function public.game_chat_send_rpc(uuid, text) to service_role;

create or replace function public.admin_set_chat_mute_rpc(
  p_admin_id uuid,
  p_target_player_id uuid,
  p_duration_minutes integer,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_role text;
  v_target public.players%rowtype;
  v_muted_until timestamptz;
  v_action text;
begin
  select role into v_admin_role from public.players where id = p_admin_id for share;
  if v_admin_role is null or v_admin_role not in ('admin', 'superadmin') then
    return jsonb_build_object('error', 'Недостаточно прав');
  end if;
  if p_target_player_id is null or p_target_player_id = p_admin_id then
    return jsonb_build_object('error', 'Нельзя выдать мут самому себе');
  end if;
  if p_duration_minutes is null or p_duration_minutes not in (-1, 0, 5, 15, 60, 1440, 10080) then
    return jsonb_build_object('error', 'Выбери срок мута из списка');
  end if;

  select * into v_target from public.players where id = p_target_player_id for update;
  if not found then return jsonb_build_object('error', 'Игрок не найден'); end if;
  if v_target.role in ('admin', 'superadmin') then
    return jsonb_build_object('error', 'Нельзя выдать мут администратору');
  end if;

  v_muted_until := case
    when p_duration_minutes > 0 then pg_catalog.clock_timestamp() + pg_catalog.make_interval(mins => p_duration_minutes)
    else null
  end;
  update public.players
     set chat_is_muted = p_duration_minutes <> 0,
         chat_muted_until = v_muted_until,
         chat_mute_reason = case when p_duration_minutes = 0 then null else left(nullif(btrim(coalesce(p_reason, '')), ''), 160) end
   where id = p_target_player_id;

  v_action := case when p_duration_minutes = 0 then 'admin_chat_unmute' else 'admin_chat_mute' end;
  perform public.log_action_rpc(
    p_admin_id,
    v_action,
    pg_catalog.jsonb_build_object(
      'target_id', p_target_player_id,
      'target_nick', v_target.nickname,
      'duration_minutes', p_duration_minutes,
      'reason', case when p_duration_minutes = 0 then null else left(nullif(btrim(coalesce(p_reason, '')), ''), 160) end
    ),
    null,
    null
  );

  return pg_catalog.jsonb_build_object(
    'success', true,
    'muted', p_duration_minutes <> 0,
    'muted_until', v_muted_until
  );
end;
$$;

revoke all on function public.admin_set_chat_mute_rpc(uuid, uuid, integer, text) from public, anon, authenticated;
grant execute on function public.admin_set_chat_mute_rpc(uuid, uuid, integer, text) to service_role;

commit;

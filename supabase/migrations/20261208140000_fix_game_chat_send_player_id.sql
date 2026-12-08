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
  if p_player_id is null or char_length(v_message_text) < 1 or char_length(v_message_text) > 280 then
    return jsonb_build_object('error', 'РќРµРІРµСЂРЅР°СЏ РґР»РёРЅР° СЃРѕРѕР±С‰РµРЅРёСЏ', 'code', 'invalid_message');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(1837264101);
  select * into v_player
    from public.players
   where id = p_player_id
   for update;
  if not found then return jsonb_build_object('error', 'РРіСЂРѕРє РЅРµ РЅР°Р№РґРµРЅ', 'code', 'player_missing'); end if;
  if coalesce(v_player.is_banned, false) then
    return jsonb_build_object('error', 'РђРєРєР°СѓРЅС‚ Р·Р°Р±Р»РѕРєРёСЂРѕРІР°РЅ', 'code', 'banned');
  end if;
  if coalesce(v_player.is_subscribed, false) is distinct from true then
    return jsonb_build_object('error', 'РќРµС‚ РґРѕСЃС‚СѓРїР° Рє С‡Р°С‚Сѓ', 'code', 'not_subscribed');
  end if;
  if coalesce(v_player.chat_is_muted, false)
     and (v_player.chat_muted_until is null or v_player.chat_muted_until > pg_catalog.clock_timestamp()) then
    return jsonb_build_object('error', 'РўРµР±Рµ РІС‹РґР°Р»Рё РјСѓС‚', 'code', 'muted', 'muted_until', v_player.chat_muted_until);
  end if;

  select created_at into v_last_sent_at
    from public.game_chat_messages
   where player_id = p_player_id
   order by created_at desc, id desc
   limit 1;
  if v_last_sent_at is not null and v_last_sent_at > pg_catalog.clock_timestamp() - interval '3 seconds' then
    v_retry_after := greatest(1, ceil(extract(epoch from (v_last_sent_at + interval '3 seconds' - pg_catalog.clock_timestamp())))::integer);
    return jsonb_build_object('error', 'РџРёС€Рё РЅРµ С‚Р°Рє Р±С‹СЃС‚СЂРѕ', 'code', 'rate_limited', 'retry_after', v_retry_after);
  end if;
  if exists (
    select 1 from public.game_chat_messages
     where player_id = p_player_id
       and lower(btrim(body)) = lower(v_message_text)
       and created_at > pg_catalog.clock_timestamp() - interval '45 seconds'
  ) then
    return jsonb_build_object('error', 'РќРµ РѕС‚РїСЂР°РІР»СЏР№ РѕРґРёРЅР°РєРѕРІРѕРµ СЃРѕРѕР±С‰РµРЅРёРµ РїРѕРґСЂСЏРґ', 'code', 'duplicate', 'retry_after', 45);
  end if;

  insert into public.game_chat_messages (player_id, nickname, body)
  values (p_player_id, left(coalesce(v_player.nickname, 'РРіСЂРѕРє'), 40), v_message_text)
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


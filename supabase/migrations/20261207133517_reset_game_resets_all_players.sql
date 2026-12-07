-- The admin UI says that /resetgame resets the game for everyone, but the
-- previous RPC only called the single-player reset for the admin account.
-- Reuse the established per-player reset so cosmetics, family membership,
-- referrals, subscriptions, and payment history keep their existing rules.
create or replace function public.reset_game_rpc(p_admin_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_role text;
  v_player_id uuid;
  v_result jsonb;
  v_players_reset integer := 0;
begin
  select role into v_admin_role
  from public.players
  where id = p_admin_id;

  if coalesce(v_admin_role, '') not in ('admin', 'superadmin') then
    return jsonb_build_object('error', 'Недостаточно прав');
  end if;

  for v_player_id in
    select id from public.players order by id
  loop
    v_result := public.admin_reset_player_rpc(p_admin_id, v_player_id);
    if coalesce(v_result->>'success', 'false') <> 'true' then
      raise exception 'Could not reset player %: %',
        v_player_id, coalesce(v_result->>'error', 'unknown error');
    end if;
    v_players_reset := v_players_reset + 1;
  end loop;

  -- Reset helpers can return auction escrow to a player who was already
  -- processed earlier in the loop. Enforce the starting balance after all
  -- players and auctions have been handled.
  update public.players
  set money = 3500
  where money is distinct from 3500;

  perform public.log_action_rpc(
    p_admin_id,
    'reset_game',
    jsonb_build_object(
      'players_reset', v_players_reset,
      'cosmetics_preserved', true
    ),
    null,
    null
  );

  return jsonb_build_object(
    'success', true,
    'players_reset', v_players_reset,
    'cosmetics_preserved', true
  );
end;
$$;

revoke all on function public.reset_game_rpc(uuid) from public, anon, authenticated;
grant execute on function public.reset_game_rpc(uuid) to service_role;

notify pgrst, 'reload schema';

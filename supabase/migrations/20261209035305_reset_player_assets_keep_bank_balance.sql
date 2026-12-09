-- A newbie reset clears gameplay inventory and bank investments while keeping
-- the player's existing bank-account balance and established account cosmetics.

alter function public.admin_reset_player_rpc(uuid, uuid)
  rename to admin_reset_player_rpc_before_asset_reset;

create function public.admin_reset_player_rpc(
  p_admin_id uuid,
  p_target_player_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_result jsonb;
  v_bank_balance bigint;
  v_had_bank_account boolean := false;
begin
  if to_regclass('public.bank_accounts') is not null then
    execute 'select balance from public.bank_accounts where player_id = $1 for update'
      into v_bank_balance
      using p_target_player_id;
    v_had_bank_account := found;
  end if;

  v_result := public.admin_reset_player_rpc_before_asset_reset(
    p_admin_id,
    p_target_player_id
  );
  if coalesce(v_result->>'success', 'false') <> 'true' then
    return v_result;
  end if;

  -- The base reset clears the original inventory, but newer features store
  -- collectible assets in separate tables.
  if to_regclass('public.player_mining_inventory') is not null then
    execute 'delete from public.player_mining_inventory where player_id = $1'
      using p_target_player_id;
  end if;
  if to_regclass('public.player_mining_rigs') is not null then
    execute 'delete from public.player_mining_rigs where player_id = $1'
      using p_target_player_id;
  end if;
  if to_regclass('public.player_mining_accounts') is not null then
    execute 'delete from public.player_mining_accounts where player_id = $1'
      using p_target_player_id;
  end if;
  if to_regclass('public.player_phone_numbers') is not null then
    execute 'delete from public.player_phone_numbers where player_id = $1'
      using p_target_player_id;
  end if;
  if to_regclass('public.player_car_numbers') is not null then
    execute 'delete from public.player_car_numbers where player_id = $1'
      using p_target_player_id;
  end if;
  if to_regclass('public.player_forever_car_numbers') is not null then
    execute 'delete from public.player_forever_car_numbers where player_id = $1'
      using p_target_player_id;
  end if;
  if to_regclass('public.player_car_plate_rolls') is not null then
    execute 'delete from public.player_car_plate_rolls where player_id = $1'
      using p_target_player_id;
  end if;
  if to_regclass('public.player_number_case_state') is not null then
    execute 'delete from public.player_number_case_state where player_id = $1'
      using p_target_player_id;
  end if;
  if to_regclass('public.player_card_album_action_results') is not null then
    execute 'delete from public.player_card_album_action_results where player_id = $1'
      using p_target_player_id;
  end if;
  if to_regclass('public.player_card_album_progress') is not null then
    execute 'delete from public.player_card_album_progress where player_id = $1'
      using p_target_player_id;
  end if;
  if to_regclass('public.player_card_collection') is not null then
    execute 'delete from public.player_card_collection where player_id = $1'
      using p_target_player_id;
  end if;
  if to_regclass('public.forever_number_leaderboard') is not null then
    execute 'delete from public.forever_number_leaderboard where player_id = $1'
      using p_target_player_id;
  end if;
  if to_regclass('public.bank_transfer_daily_totals') is not null then
    execute 'delete from public.bank_transfer_daily_totals where player_id = $1'
      using p_target_player_id;
  end if;

  -- The previous reset intentionally zeros the account. Restore the exact
  -- pre-reset balance; deposits, shares, and loans remain cleared by that reset.
  if v_had_bank_account then
    execute 'update public.bank_accounts
      set balance = $2, updated_at = clock_timestamp()
      where player_id = $1'
      using p_target_player_id, v_bank_balance;
    v_result := v_result || jsonb_build_object('bank_balance', v_bank_balance);
  end if;

  return v_result;
end;
$$;

revoke all on function public.admin_reset_player_rpc(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.admin_reset_player_rpc(uuid, uuid)
  to service_role;

notify pgrst, 'reload schema';


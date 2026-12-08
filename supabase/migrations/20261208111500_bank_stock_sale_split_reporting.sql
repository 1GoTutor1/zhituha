create or replace function public.bank_sell_stock_rpc(p_player_id uuid, p_symbol text, p_shares integer)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  q public.bank_stock_quotes;
  h public.bank_stock_holdings;
  proceeds bigint;
  sold_cost numeric(30,6);
  v_old_balance bigint;
  v_balance bigint;
  v_wallet bigint;
  v_bank_credit bigint;
  v_wallet_credit bigint;
begin
  if p_shares is null or p_shares < 1 or p_shares > 1000000 then
    return jsonb_build_object('error', 'Некорректное количество акций (максимум 1 000 000 за операцию)');
  end if;
  select * into q from public.bank_stock_quotes where symbol = p_symbol for update;
  if not found then return jsonb_build_object('error', 'Акция не найдена'); end if;
  perform 1 from public.players where id = p_player_id for update;
  if not found then return jsonb_build_object('error', 'Игрок не найден'); end if;
  select * into h from public.bank_stock_holdings where player_id = p_player_id and symbol = p_symbol for update;
  if not found or h.shares < p_shares then return jsonb_build_object('error', 'Недостаточно акций'); end if;

  proceeds := floor(q.price * p_shares * 0.95)::bigint;
  sold_cost := h.cost_basis * p_shares / h.shares;
  update public.bank_stock_holdings set shares = shares - p_shares,
    cost_basis = greatest(0, cost_basis - sold_cost),
    realized_profit = realized_profit + proceeds - sold_cost, updated_at = clock_timestamp()
    where player_id = p_player_id and symbol = p_symbol;
  insert into public.bank_accounts(player_id) values (p_player_id) on conflict (player_id) do nothing;
  select balance into v_old_balance from public.bank_accounts where player_id = p_player_id for update;
  update public.bank_accounts set balance = balance + proceeds, updated_at = clock_timestamp()
    where player_id = p_player_id;
  select balance into v_balance from public.bank_accounts where player_id = p_player_id;
  select money into v_wallet from public.players where id = p_player_id;
  v_bank_credit := greatest(0, v_balance - v_old_balance);
  v_wallet_credit := proceeds - v_bank_credit;
  insert into public.bank_transactions(player_id, operation, amount, details)
    values (p_player_id, 'stock_sell', proceeds,
      jsonb_build_object('symbol', p_symbol, 'shares', p_shares, 'price', q.price,
        'payout_percent', 95, 'bank_credited', v_bank_credit, 'wallet_credited', v_wallet_credit));
  return jsonb_build_object('success', true, 'proceeds', proceeds, 'price', q.price,
    'balance', v_balance, 'wallet', v_wallet, 'bank_credited', v_bank_credit,
    'wallet_credited', v_wallet_credit);
end;
$function$;

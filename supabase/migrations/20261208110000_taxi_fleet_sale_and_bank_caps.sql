create or replace function public.enforce_bank_balance_cap()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  v_limit bigint;
  v_ceiling bigint;
  v_overflow bigint;
  v_wallet bigint;
  v_safe_wallet constant bigint := 9007199254740991;
begin
  if new.balance <= old.balance then
    return new;
  end if;

  select case when premium_until > clock_timestamp() then 2000000000 else 1000000000 end
    into v_limit
    from public.players
   where id = new.player_id;

  if not found then
    raise exception 'Bank account owner not found';
  end if;

  -- Keep any legacy balance already above the new cap intact. Future credits
  -- are redirected to the wallet instead of silently reducing old balances.
  v_ceiling := greatest(old.balance, v_limit);
  v_overflow := greatest(0, new.balance - v_ceiling);
  if v_overflow = 0 then
    return new;
  end if;

  select money into v_wallet from public.players where id = new.player_id for update;
  if coalesce(v_wallet, 0) > v_safe_wallet - v_overflow then
    raise exception 'Bank overflow does not fit in wallet';
  end if;

  update public.players set money = coalesce(money, 0) + v_overflow where id = new.player_id;
  update public.bank_accounts set balance = v_ceiling, updated_at = clock_timestamp()
   where player_id = new.player_id;
  return null;
end;
$function$;

revoke all on function public.enforce_bank_balance_cap() from public, anon, authenticated;

drop trigger if exists bank_accounts_enforce_balance_cap on public.bank_accounts;
create trigger bank_accounts_enforce_balance_cap
after update of balance on public.bank_accounts
for each row execute function public.enforce_bank_balance_cap();

create or replace function public.bank_move_cash_rpc(p_player_id uuid, p_amount bigint, p_direction text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  p public.players;
  a public.bank_accounts;
  v_limit bigint;
  v_room bigint;
  v_move bigint;
  v_new_balance bigint;
  v_new_wallet bigint;
  v_max_safe constant bigint := 9007199254740991;
begin
  if p_amount is null or p_amount < 1 or p_amount > v_max_safe then
    return jsonb_build_object('error', 'Сумма должна быть от 1 до 9 007 199 254 740 991 ₽');
  end if;
  if p_direction not in ('deposit', 'withdraw') then
    return jsonb_build_object('error', 'Некорректная операция');
  end if;

  select * into p from public.players where id = p_player_id for update;
  if not found then return jsonb_build_object('error', 'Игрок не найден'); end if;
  insert into public.bank_accounts(player_id) values (p_player_id) on conflict (player_id) do nothing;
  select * into a from public.bank_accounts where player_id = p_player_id for update;

  if p_direction = 'deposit' then
    v_limit := case when p.premium_until > clock_timestamp() then 2000000000 else 1000000000 end;
    v_room := greatest(0, v_limit - a.balance);
    v_move := least(p_amount, v_room);
    if v_move = 0 then return jsonb_build_object('error', 'На банковском счёте уже достигнут лимит'); end if;
    if coalesce(p.money, 0) < v_move then return jsonb_build_object('error', 'Недостаточно наличных'); end if;
    update public.players set money = money - v_move where id = p_player_id returning money into v_new_wallet;
    update public.bank_accounts set balance = balance + v_move, updated_at = clock_timestamp()
      where player_id = p_player_id returning balance into v_new_balance;
    insert into public.bank_transactions(player_id, operation, amount, details)
      values (p_player_id, 'cash_deposit', v_move,
        jsonb_build_object('requested', p_amount, 'wallet_remainder', p_amount - v_move));
    return jsonb_build_object('balance', v_new_balance, 'wallet', v_new_wallet,
      'amount_deposited', v_move, 'remainder', p_amount - v_move);
  end if;

  if a.balance < p_amount then return jsonb_build_object('error', 'Недостаточно денег на счёте'); end if;
  if coalesce(p.money, 0) > v_max_safe - p_amount then
    return jsonb_build_object('error', 'В кошельке не помещается такая сумма');
  end if;
  update public.players set money = money + p_amount where id = p_player_id returning money into v_new_wallet;
  update public.bank_accounts set balance = balance - p_amount, updated_at = clock_timestamp()
    where player_id = p_player_id returning balance into v_new_balance;
  insert into public.bank_transactions(player_id, operation, amount)
    values (p_player_id, 'cash_withdraw', p_amount);
  return jsonb_build_object('balance', v_new_balance, 'wallet', v_new_wallet);
end;
$function$;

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
  -- The trigger has already routed overflow to the wallet; report the split.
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

create or replace function public.taxi_sell_vehicle_rpc(
  p_player_id uuid,
  p_taxi_business_id uuid,
  p_car_index integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  taxi public.businesses;
  cars jsonb;
  car jsonb;
  new_cars jsonb := '[]'::jsonb;
  sale_price bigint;
  v_base_price bigint;
  i integer;
  v_cash bigint;
begin
  if p_player_id is null or p_taxi_business_id is null or p_car_index is null or p_car_index < 0 then
    return jsonb_build_object('error', 'Некорректная машина');
  end if;
  -- Match the profession-cycle lock order: players, then business, then
  -- assignments. This prevents a shift from starting against a moved car.
  perform 1 from public.players
   where id in (select player_id from public.taxi_driver_assignments where business_id = p_taxi_business_id)
   order by id for update;
  select * into taxi from public.businesses
   where id = p_taxi_business_id and owner_id = p_player_id and biz_type = 'taxi'
   for update;
  if not found then return jsonb_build_object('error', 'Таксопарк не найден'); end if;

  cars := case when jsonb_typeof(taxi.stock->'taxi_cars') = 'array'
    then taxi.stock->'taxi_cars' else '[]'::jsonb end;
  if p_car_index >= jsonb_array_length(cars) then
    return jsonb_build_object('error', 'Машина уже отсутствует в парке');
  end if;

  -- Lock assignments in a stable order and refuse fleet edits during any
  -- active taxi shift so car indexes cannot change under a running cycle.
  perform 1 from public.taxi_driver_assignments
   where business_id = taxi.id order by player_id for update;
  if exists(select 1 from public.taxi_driver_assignments
    where business_id = taxi.id and active_cycle_id is not null) then
    return jsonb_build_object('error', 'Дождись завершения смен водителей перед продажей машины');
  end if;

  car := cars->p_car_index;
  select coalesce(catalog.base_price, 0) into v_base_price
    from public.business_vehicle_catalog catalog where catalog.model_id = car->>'model';
  if v_base_price is null then v_base_price := 0; end if;
  sale_price := floor(v_base_price * greatest(0, least(100, coalesce((car->>'health')::integer, 100))) / 200.0)::bigint;

  for i in 0..jsonb_array_length(cars)-1 loop
    if i <> p_car_index then new_cars := new_cars || jsonb_build_array(cars->i); end if;
  end loop;

  delete from public.taxi_driver_assignments
   where business_id = taxi.id and car_index = p_car_index;
  update public.taxi_driver_assignments set car_index = car_index - 1, updated_at = clock_timestamp()
   where business_id = taxi.id and car_index > p_car_index;

  update public.businesses
     set stock = jsonb_set(coalesce(stock, '{}'::jsonb), '{taxi_cars}', new_cars, true),
         cash_balance = coalesce(cash_balance, 0) + sale_price
   where id = taxi.id returning cash_balance into v_cash;

  return jsonb_build_object('success', true, 'cars', new_cars, 'cash_balance', v_cash,
    'sale_price', sale_price, 'model_name', coalesce(car->>'model_name', car->>'model'));
end;
$function$;

create or replace function public.bank_get_state_rpc(p_player_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  result jsonb;
  v_limit bigint;
  v_balance bigint;
  v_premium boolean;
begin
  select premium_until > clock_timestamp() into v_premium
    from public.players where id = p_player_id;
  if not found then return jsonb_build_object('error', 'player not found'); end if;
  v_limit := case when v_premium then 2000000000 else 1000000000 end;
  insert into public.bank_accounts(player_id) values (p_player_id) on conflict (player_id) do nothing;
  select balance into v_balance from public.bank_accounts where player_id = p_player_id;
  result := jsonb_build_object(
    'wallet', (select money from public.players where id = p_player_id),
    'balance', v_balance,
    'bank_limit', v_limit,
    'bank_room', greatest(0, v_limit - v_balance),
    'vip_active', coalesce(v_premium, false),
    'deposits', coalesce((select jsonb_agg(jsonb_build_object(
      'id', d.id, 'principal', d.principal, 'rate_bps', d.rate_bps, 'term_hours', d.term_hours,
      'maturity_at', d.maturity_at, 'status', d.status, 'created_at', d.created_at
    ) order by d.created_at desc) from public.bank_deposits d
      where d.player_id = p_player_id and d.status = 'active'), '[]'::jsonb),
    'loan', (select to_jsonb(l) from public.bank_loans l
      where l.player_id = p_player_id and l.status in ('active', 'foreclosed') and l.amount_due > 0
      order by l.created_at desc limit 1),
    'holdings', coalesce((select jsonb_agg(jsonb_build_object(
      'symbol', h.symbol, 'shares', h.shares, 'price', q.price, 'value', h.shares * q.price,
      'cost_basis', h.cost_basis, 'realized_profit', h.realized_profit,
      'liquidation_value', floor(h.shares * q.price * 0.95),
      'dividends_received', coalesce((select sum(t.amount) from public.bank_transactions t
        where t.player_id = p_player_id and t.operation = 'stock_dividend'
          and t.details ->> 'symbol' = h.symbol), 0)
    ) order by h.symbol) from public.bank_stock_holdings h join public.bank_stock_quotes q using (symbol)
      where h.player_id = p_player_id and (h.shares > 0 or h.realized_profit <> 0)), '[]'::jsonb),
    'stocks', coalesce((select jsonb_agg(jsonb_build_object(
      'symbol', q.symbol, 'title', q.title, 'price', q.price, 'previous_price', q.previous_price,
      'updated_at', q.updated_at, 'last_dividend_per_share', q.last_dividend_per_share,
      'last_dividend_at', q.last_dividend_at,
      'history', coalesce((select jsonb_agg(jsonb_build_object('price', t.price, 'at', t.created_at) order by t.created_at)
        from (select price, created_at from public.bank_stock_ticks where symbol = q.symbol
          order by created_at desc limit 60) t), '[]'::jsonb)
    ) order by q.symbol) from public.bank_stock_quotes q), '[]'::jsonb),
    'transactions', coalesce((select jsonb_agg(jsonb_build_object(
      'id', t.id, 'operation', t.operation, 'amount', t.amount, 'details', t.details, 'created_at', t.created_at
    ) order by t.created_at desc) from (select * from public.bank_transactions where player_id = p_player_id
      order by created_at desc limit 30) t), '[]'::jsonb),
    'server_now', clock_timestamp()
  );
  return result;
end;
$function$;

-- Lock both users before accounts so the cap-trigger's wallet credit follows
-- the same lock order as deposits, stock sales, and loan issuance.
create or replace function public.bank_transfer_rpc(p_player_id uuid, p_recipient_nickname text, p_amount bigint)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  v_now timestamptz := clock_timestamp();
  v_transfer_date date := (v_now at time zone 'Europe/Moscow')::date;
  v_recipient_id uuid;
  v_sender_balance bigint;
  v_limit bigint;
  v_used bigint;
  v_premium_until timestamptz;
  v_fee_percent integer := 0;
  v_fee bigint := 0;
  v_result jsonb;
  v_new_balance bigint;
begin
  if p_player_id is null then return jsonb_build_object('error', 'Не удалось определить отправителя перевода'); end if;
  if p_amount is null or p_amount < 1 or p_amount > 10000000 then
    return jsonb_build_object('error', 'Сумма перевода должна быть от 1 до 10 000 000 ₽');
  end if;
  select id into v_recipient_id from public.players
   where lower(nickname) = lower(trim(p_recipient_nickname)) limit 1;
  if v_recipient_id is null then return jsonb_build_object('error', 'Игрок с таким ником не найден'); end if;
  if v_recipient_id = p_player_id then return jsonb_build_object('error', 'Нельзя перевести деньги самому себе'); end if;

  perform 1 from public.players where id in (p_player_id, v_recipient_id) order by id for update;
  select premium_until into v_premium_until from public.players where id = p_player_id;
  if not found then return jsonb_build_object('error', 'Игрок не найден'); end if;
  v_limit := case when v_premium_until > v_now then 250000 else 100000 end;
  v_fee_percent := case when v_premium_until > v_now then 10 else 20 end;

  insert into public.bank_accounts(player_id)
    select ids.player_id from unnest(array[p_player_id, v_recipient_id]) as ids(player_id)
     order by ids.player_id on conflict (player_id) do nothing;
  perform 1 from public.bank_accounts where player_id in (p_player_id, v_recipient_id) order by player_id for update;
  select balance into v_sender_balance from public.bank_accounts where player_id = p_player_id;
  insert into public.bank_transfer_daily_totals(player_id, transfer_date, amount_sent)
    values (p_player_id, v_transfer_date, 0) on conflict (player_id, transfer_date) do nothing;
  select amount_sent into v_used from public.bank_transfer_daily_totals
    where player_id = p_player_id and transfer_date = v_transfer_date for update;
  if v_used + p_amount > v_limit then v_fee := greatest(1, ceil(p_amount * v_fee_percent / 100.0)::bigint);
  else v_fee_percent := 0; end if;
  if coalesce(v_sender_balance, 0) < p_amount + v_fee then
    return jsonb_build_object('error', case when v_fee > 0
      then format('На счёте не хватает денег на перевод и комиссию %s%%', v_fee_percent)
      else 'Недостаточно денег на банковском счёте' end,
      'transfer_amount', p_amount, 'fee', v_fee, 'commission_percent', v_fee_percent);
  end if;

  v_result := public.bank_transfer_rpc_before_daily_limit(p_player_id, p_recipient_nickname, p_amount);
  if v_result is null or v_result ? 'error' or coalesce((v_result->>'success')::boolean, false) is not true then
    return coalesce(v_result, jsonb_build_object('error', 'Не удалось выполнить перевод'));
  end if;
  if v_fee > 0 then
    update public.bank_accounts set balance = balance - v_fee, updated_at = v_now
      where player_id = p_player_id returning balance into v_new_balance;
    insert into public.bank_transactions(player_id, operation, amount, details)
      values (p_player_id, 'transfer_fee', -v_fee,
        jsonb_build_object('nickname', p_recipient_nickname, 'transfer_amount', p_amount, 'commission_percent', v_fee_percent));
  else v_new_balance := (v_result->>'balance')::bigint; end if;
  update public.bank_transfer_daily_totals set amount_sent = v_used + p_amount, updated_at = v_now
   where player_id = p_player_id and transfer_date = v_transfer_date;
  return v_result || jsonb_build_object('balance', v_new_balance, 'transfer_amount', p_amount,
    'fee', v_fee, 'commission_percent', v_fee_percent, 'sender_debit', p_amount + v_fee,
    'daily_limit', v_limit, 'daily_used', v_used + p_amount,
    'daily_remaining', greatest(0, v_limit - v_used - p_amount));
end;
$function$;

create or replace function public.bank_close_deposit_rpc(p_player_id uuid, p_deposit_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  d public.bank_deposits;
  payout bigint;
  interest bigint;
  early boolean;
begin
  perform 1 from public.players where id = p_player_id for update;
  if not found then return jsonb_build_object('error', 'Игрок не найден'); end if;
  select * into d from public.bank_deposits where id = p_deposit_id and player_id = p_player_id for update;
  if not found or d.status <> 'active' then return jsonb_build_object('error', 'Активный вклад не найден'); end if;
  early := clock_timestamp() < d.maturity_at;
  interest := case when early then 0 else floor(d.principal * d.rate_bps / 10000.0)::bigint end;
  payout := d.principal + interest;
  update public.bank_deposits set status = case when early then 'closed' else 'claimed' end,
    closed_at = clock_timestamp() where id = d.id;
  update public.bank_accounts set balance = balance + payout, updated_at = clock_timestamp()
   where player_id = p_player_id;
  insert into public.bank_transactions(player_id, operation, amount, details)
    values (p_player_id, case when early then 'deposit_early_close' else 'deposit_payout' end,
      payout, jsonb_build_object('deposit_id', d.id, 'interest', interest));
  return jsonb_build_object('success', true, 'payout', payout, 'interest', interest, 'early', early);
end;
$function$;

create or replace function public.bank_market_tick_rpc()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  tick_result jsonb;
  q public.bank_stock_quotes;
  utc_day timestamptz;
  eligible_shares bigint;
  pool_balance bigint;
  dividend_budget bigint;
  total_paid bigint;
  per_share bigint;
  holder record;
begin
  tick_result := public.bank_market_tick_rpc_before_dividends();
  if tick_result is null or tick_result ? 'error' then return tick_result; end if;
  utc_day := date_trunc('day', clock_timestamp() at time zone 'UTC') at time zone 'UTC';
  for q in select * from public.bank_stock_quotes order by symbol for update loop
    if q.last_dividend_at is null or q.last_dividend_at < utc_day then
      select coalesce(sum(h.shares), 0) into eligible_shares from public.bank_stock_holdings h
       where h.symbol = q.symbol and h.shares > 0 and h.updated_at <= clock_timestamp() - interval '6 hours';
      select coalesce(p.balance, 0) into pool_balance from public.bank_stock_dividend_pools p
       where p.symbol = q.symbol for update;
      dividend_budget := greatest(0, coalesce(pool_balance, 0));
      total_paid := 0;
      if eligible_shares > 0 and dividend_budget > 0 then
        for holder in
          with eligible as (
            select h.player_id, h.shares::bigint as shares,
              (dividend_budget::numeric * h.shares::numeric / eligible_shares::numeric) as exact_payout
              from public.bank_stock_holdings h where h.symbol = q.symbol and h.shares > 0
                and h.updated_at <= clock_timestamp() - interval '6 hours'
          ), allocated as (
            select e.player_id, e.shares, floor(e.exact_payout)::bigint as base_payout,
              e.exact_payout - floor(e.exact_payout) as fractional_remainder from eligible e
          ), ranked as (
            select a.*, row_number() over (order by a.fractional_remainder desc, a.shares desc, a.player_id) as remainder_rank,
              greatest(0, dividend_budget - sum(a.base_payout) over ()) as leftover from allocated a
          ), final_payouts as (
            select r.player_id, r.shares, r.base_payout + case when r.remainder_rank <= r.leftover then 1 else 0 end as payout
              from ranked r
          ) select f.player_id, f.shares, f.payout from final_payouts f where f.payout > 0
        loop
          perform 1 from public.players where id = holder.player_id for update;
          insert into public.bank_accounts(player_id) values (holder.player_id) on conflict (player_id) do nothing;
          update public.bank_accounts set balance = balance + holder.payout, updated_at = clock_timestamp()
            where player_id = holder.player_id;
          insert into public.bank_transactions(player_id, operation, amount, details)
            values (holder.player_id, 'stock_dividend', holder.payout,
              jsonb_build_object('symbol', q.symbol, 'shares', holder.shares,
                'per_share', floor(dividend_budget::numeric / eligible_shares)::bigint,
                'allocation', 'proportional_largest_remainder'));
          total_paid := total_paid + holder.payout;
        end loop;
      end if;
      per_share := case when eligible_shares > 0 then floor(total_paid::numeric / eligible_shares)::bigint else 0 end;
      update public.bank_stock_dividend_pools set balance = greatest(0, balance - total_paid), updated_at = clock_timestamp()
       where symbol = q.symbol;
      update public.bank_stock_quotes set last_dividend_per_share = per_share, last_dividend_at = clock_timestamp()
       where symbol = q.symbol;
    end if;
  end loop;
  return tick_result;
end;
$function$;

revoke all on function public.taxi_sell_vehicle_rpc(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.taxi_sell_vehicle_rpc(uuid, uuid, integer) to service_role;

-- Give regular work a predictable level-based payout while keeping its current
-- energy cost. Keep the existing business, referral and work-shift wrappers.
create or replace function public.work_rpc_legacy(p_player_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  p public.players;
  business_bonus integer;
  energy_cost integer;
  work_pay integer;
  today text;
  hash_value bigint := 0;
  day_index integer;
  i integer;
  player_level integer;
begin
  select * into p from public.players where id = p_player_id for update;
  if not found then return jsonb_build_object('error', 'Игрок не найден'); end if;

  player_level := greatest(1, coalesce(p.player_level, 1));
  energy_cost := case when p.has_car then 10 else 20 end;
  if coalesce(p.energy, 0) < energy_cost then
    return jsonb_build_object('error', 'Недостаточно энергии', 'energy_cost', energy_cost);
  end if;

  select coalesce(sum(case biz_type when 'coffee' then 5 when 'salon' then 10 when 'taxi' then 15
    when 'phone_factory' then 20 when 'construction' then 25 else 0 end), 0)::integer
    into business_bonus from public.businesses where owner_id = p_player_id;

  today := to_char(now() at time zone 'UTC', 'YYYY-MM-DD');
  for i in 1..length(today) loop
    hash_value := mod(hash_value * 31 + ascii(substr(today, i, 1)), 4294967296);
    if hash_value < 0 then hash_value := hash_value + 4294967296; end if;
    if hash_value >= 2147483648 then hash_value := hash_value - 4294967296; end if;
  end loop;
  day_index := mod(abs(hash_value), 10)::integer;

  -- Level 1 starts at the existing 150 ₽; each level adds a fixed 10 ₽.
  work_pay := floor((150 + (player_level - 1) * 10) * (1 + business_bonus / 100.0));

  update public.players
  set money = coalesce(money, 0) + work_pay,
      energy = coalesce(energy, 0) - energy_cost
  where id = p_player_id
  returning * into p;

  if p.referred_by is not null then
    update public.players
    set referral_balance = coalesce(referral_balance, 0) +
      floor(work_pay * 0.05 * case when day_index = 6 then 2 else 1 end)
    where telegram_id = p.referred_by;
  end if;

  return jsonb_build_object('money', p.money, 'energy', p.energy,
    'energy_cost', energy_cost, 'work_pay', work_pay);
end;
$$;

-- The profession XP threshold already rises by level. Reduce each completed
-- cycle's XP as well, down to 5, so higher unlocks take longer to reach.
do $$
declare
  original_definition text;
  patched_definition text;
begin
  original_definition := pg_get_functiondef(
    'public.finish_profession_cycle_rpc_legacy(uuid)'::regprocedure
  );
  patched_definition := regexp_replace(
    original_definition,
    'xp_gain bigint[[:space:]]*:= *25;',
    'xp_gain bigint;',
    'g'
  );
  if patched_definition = original_definition then
    raise exception 'Could not locate the profession XP declaration';
  end if;

  original_definition := patched_definition;
  patched_definition := regexp_replace(
    patched_definition,
    '(if not found then return jsonb_build_object\(''error'',[[:space:]]*''Игрок не найден''\); end if;)',
    E'\\1\n  xp_gain := greatest(5, 25 - 2 * (greatest(1, coalesce(p.player_level, 1)) - 1));',
    'g'
  );
  if patched_definition = original_definition then
    raise exception 'Could not locate the player check in the profession cycle function';
  end if;
  execute patched_definition;
end;
$$;

-- Let an employed taxi driver repair a damaged fleet car at a staffed repair
-- shop using their own balance. The shop and its mechanic receive the normal
-- repair payment/commission, matching the owner's existing repair flow.
create or replace function public.taxi_driver_repair_rpc(
  p_player_id uuid,
  p_shop_id uuid,
  p_car_index integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_shop public.businesses;
  v_fleet public.businesses;
  v_driver public.business_workers;
  v_mechanic public.business_workers;
  v_assignment public.taxi_driver_assignments;
  v_player public.players;
  v_cars jsonb;
  v_car jsonb;
  v_model text;
  v_cost bigint;
  v_commission bigint;
begin
  if p_car_index is null or p_car_index < 0 then
    return jsonb_build_object('error', 'Некорректная машина');
  end if;
  if exists (
    select 1 from public.profession_cycles
    where player_id = p_player_id and status = 'active'
  ) then
    return jsonb_build_object('error', 'Сначала заверши текущую смену');
  end if;

  select * into v_shop
  from public.businesses
  where id = p_shop_id and biz_type = 'auto_repair'
  for update;
  if not found then return jsonb_build_object('error', 'Автомастерская не найдена'); end if;
  if v_shop.owner_id = p_player_id then
    return jsonb_build_object('error', 'Выбери чужую автомастерскую');
  end if;

  select * into v_mechanic
  from public.business_workers
  where business_id = v_shop.id and role = 'Механик'
  order by created_at
  limit 1
  for update;
  if not found then return jsonb_build_object('error', 'Автомастерская закрыта: нет механика'); end if;

  select * into v_driver
  from public.business_workers
  where player_id = p_player_id and role = 'Водитель'
  order by created_at
  limit 1
  for update;
  if not found then return jsonb_build_object('error', 'Сначала устройся водителем в таксопарк'); end if;

  select * into v_fleet
  from public.businesses
  where id = v_driver.business_id and biz_type = 'taxi'
  for update;
  if not found then return jsonb_build_object('error', 'Таксопарк не найден'); end if;

  v_cars := case when jsonb_typeof(v_fleet.stock->'taxi_cars') = 'array'
    then v_fleet.stock->'taxi_cars' else '[]'::jsonb end;
  if p_car_index >= jsonb_array_length(v_cars) then
    return jsonb_build_object('error', 'Машина не найдена');
  end if;

  select * into v_assignment
  from public.taxi_driver_assignments
  where business_id = v_fleet.id and car_index = p_car_index
  for update;
  if found and v_assignment.player_id <> p_player_id then
    return jsonb_build_object('error', 'Машина закреплена за другим водителем');
  end if;

  v_car := v_cars->p_car_index;
  if coalesce((v_car->>'health')::integer, 0) >= 100 then
    return jsonb_build_object('error', 'Машина уже полностью исправна');
  end if;
  v_model := v_car->>'model';
  select coalesce(
    (select catalog.repair_price from public.business_vehicle_catalog catalog where catalog.model_id = v_model),
    case when v_model = 'lada' then 3000 else 10000 end
  )::bigint into v_cost;

  select * into v_player from public.players where id = p_player_id for update;
  if not found then return jsonb_build_object('error', 'Игрок не найден'); end if;
  if coalesce(v_player.money, 0) < v_cost then
    return jsonb_build_object('error', 'Не хватает ₽ на ремонт этой машины');
  end if;

  v_commission := floor(v_cost * 3 / 100.0)::bigint;
  update public.players
  set money = coalesce(money, 0) - v_cost
  where id = p_player_id
  returning * into v_player;

  v_cars := jsonb_set(v_cars, array[p_car_index::text], jsonb_set(v_car, '{health}', '100'::jsonb));
  update public.businesses
  set stock = jsonb_set(coalesce(stock, '{}'::jsonb), '{taxi_cars}', v_cars)
  where id = v_fleet.id;
  update public.players
  set money = coalesce(money, 0) + v_commission
  where id = v_mechanic.player_id;
  update public.businesses
  set cash_balance = coalesce(cash_balance, 0) + v_cost - v_commission
  where id = v_shop.id;

  insert into public.taxi_driver_assignments(player_id, business_id, car_index)
  values (p_player_id, v_fleet.id, p_car_index)
  on conflict (player_id) do update
    set business_id = excluded.business_id,
        car_index = excluded.car_index,
        active_cycle_id = null,
        updated_at = clock_timestamp();

  return jsonb_build_object(
    'success', true,
    'cost', v_cost,
    'commission', v_commission,
    'money', v_player.money,
    'cars', v_cars,
    'fleet', public.taxi_fleet_rpc(p_player_id)
  );
end;
$$;

revoke all on function public.taxi_driver_repair_rpc(uuid, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.taxi_driver_repair_rpc(uuid, uuid, integer) to service_role;

notify pgrst, 'reload schema';

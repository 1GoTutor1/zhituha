create table public.card_album_catalog (
  card_id text primary key,
  category text not null check (category in ('work', 'city', 'business', 'tech')),
  title text not null,
  rarity text not null check (rarity in ('common', 'uncommon', 'rare', 'epic')),
  image_path text not null,
  category_order smallint not null,
  card_order smallint not null,
  unique (category, card_order)
);

insert into public.card_album_catalog
  (card_id, category, title, rarity, image_path, category_order, card_order)
values
  ('work_miner', 'work', 'Шахтёр', 'common', '/images/card-album/work/work_miner.png', 1, 1),
  ('work_lumberjack', 'work', 'Лесоруб', 'common', '/images/card-album/work/work_lumberjack.png', 1, 2),
  ('work_fisherman', 'work', 'Рыбак', 'common', '/images/card-album/work/work_fisherman.png', 1, 3),
  ('work_farmer', 'work', 'Фермер', 'common', '/images/card-album/work/work_farmer.png', 1, 4),
  ('work_courier', 'work', 'Курьер', 'uncommon', '/images/card-album/work/work_courier.png', 1, 5),
  ('work_taxi_driver', 'work', 'Таксист', 'uncommon', '/images/card-album/work/work_taxi_driver.png', 1, 6),
  ('work_factory_shift', 'work', 'Заводская смена', 'rare', '/images/card-album/work/work_factory_shift.png', 1, 7),
  ('work_mechanic', 'work', 'Автомеханик', 'epic', '/images/card-album/work/work_mechanic.png', 1, 8),

  ('city_center_taxi', 'city', 'Такси в центре', 'common', '/images/card-album/city/city_center_taxi.png', 2, 1),
  ('city_residential_car', 'city', 'Дорога домой', 'common', '/images/card-album/city/city_residential_car.png', 2, 2),
  ('city_factory_gate', 'city', 'У проходной', 'common', '/images/card-album/city/city_factory_gate.png', 2, 3),
  ('city_rain_crosswalk', 'city', 'Дождливый переход', 'common', '/images/card-album/city/city_rain_crosswalk.png', 2, 4),
  ('city_garage_car', 'city', 'Гаражный двор', 'uncommon', '/images/card-album/city/city_garage_car.png', 2, 5),
  ('city_taxi_rooflight', 'city', 'Ночная поездка', 'uncommon', '/images/card-album/city/city_taxi_rooflight.png', 2, 6),
  ('city_overpass_ride', 'city', 'Городская развязка', 'rare', '/images/card-album/city/city_overpass_ride.png', 2, 7),
  ('city_taxi_depot', 'city', 'Таксопарк', 'epic', '/images/card-album/city/city_taxi_depot.png', 2, 8),

  ('business_coffee', 'business', 'Кофейня', 'common', '/images/card-album/business/business_coffee.png', 3, 1),
  ('business_salon', 'business', 'Салон красоты', 'common', '/images/card-album/business/business_salon.png', 3, 2),
  ('business_minimarket', 'business', 'Минимаркет', 'common', '/images/card-album/business/business_minimarket.png', 3, 3),
  ('business_construction', 'business', 'Стройка', 'common', '/images/card-album/business/business_construction.png', 3, 4),
  ('business_taxi_fleet', 'business', 'Свой автопарк', 'uncommon', '/images/card-album/business/business_taxi_fleet.png', 3, 5),
  ('business_auto_repair', 'business', 'Автосервис', 'uncommon', '/images/card-album/business/business_auto_repair.png', 3, 6),
  ('business_phone_factory', 'business', 'Телефонный завод', 'rare', '/images/card-album/business/business_phone_factory.png', 3, 7),
  ('business_black_market', 'business', 'Чёрный рынок', 'epic', '/images/card-album/business/business_black_market.png', 3, 8),

  ('tech_gpu', 'tech', 'Видеокарта', 'common', '/images/card-album/tech/tech_gpu.png', 4, 1),
  ('tech_rig', 'tech', 'Майнинг-риг', 'common', '/images/card-album/tech/tech_rig.png', 4, 2),
  ('tech_server', 'tech', 'Серверная стойка', 'common', '/images/card-album/tech/tech_server.png', 4, 3),
  ('tech_psu', 'tech', 'Блок питания', 'common', '/images/card-album/tech/tech_psu.png', 4, 4),
  ('tech_cooling', 'tech', 'Система охлаждения', 'uncommon', '/images/card-album/tech/tech_cooling.png', 4, 5),
  ('tech_motherboard', 'tech', 'Материнская плата', 'uncommon', '/images/card-album/tech/tech_motherboard.png', 4, 6),
  ('tech_room_rig', 'tech', 'Майнинг-комната', 'rare', '/images/card-album/tech/tech_room_rig.png', 4, 7),
  ('tech_crystal', 'tech', 'Кристалл шахтёра', 'epic', '/images/card-album/tech/tech_crystal.png', 4, 8);

create table public.player_card_album_progress (
  player_id uuid primary key references public.players(id) on delete cascade,
  actions_since_drop smallint not null default 0 check (actions_since_drop between 0 and 9),
  updated_at timestamptz not null default now()
);

create table public.player_card_collection (
  player_id uuid not null references public.players(id) on delete cascade,
  card_id text not null references public.card_album_catalog(card_id),
  copies integer not null default 1 check (copies > 0),
  first_obtained_at timestamptz not null default now(),
  last_obtained_at timestamptz not null default now(),
  primary key (player_id, card_id)
);

create table public.player_card_album_action_results (
  player_id uuid not null references public.players(id) on delete cascade,
  action_id uuid not null,
  category text not null check (category in ('work', 'city', 'business', 'tech')),
  card_id text references public.card_album_catalog(card_id),
  is_new boolean not null default false,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (player_id, action_id)
);

create index player_card_album_action_results_created_at_idx
  on public.player_card_album_action_results (created_at);

alter table public.card_album_catalog enable row level security;
alter table public.player_card_album_progress enable row level security;
alter table public.player_card_collection enable row level security;
alter table public.player_card_album_action_results enable row level security;

revoke all on public.card_album_catalog,
  public.player_card_album_progress,
  public.player_card_collection,
  public.player_card_album_action_results
from public, anon, authenticated;

grant select on public.card_album_catalog to service_role;
grant select, insert, update, delete on public.player_card_album_progress,
  public.player_card_collection,
  public.player_card_album_action_results to service_role;

create or replace function public.card_album_state_rpc(p_player_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select jsonb_build_object(
    'cards', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', c.card_id,
          'category', c.category,
          'title', c.title,
          'rarity', c.rarity,
          'image_path', c.image_path
        ) order by c.category_order, c.card_order
      )
      from public.card_album_catalog c
    ), '[]'::jsonb),
    'owned_cards', coalesce((
      select jsonb_object_agg(collection.card_id, collection.copies)
      from public.player_card_collection collection
      where collection.player_id = p_player_id
    ), '{}'::jsonb),
    'total_owned', coalesce((
      select count(*)::integer
      from public.player_card_collection collection
      where collection.player_id = p_player_id
    ), 0),
    'total_cards', (select count(*)::integer from public.card_album_catalog),
    'actions_since_drop', coalesce((
      select progress.actions_since_drop::integer
      from public.player_card_album_progress progress
      where progress.player_id = p_player_id
    ), 0),
    'actions_until_guaranteed_drop', greatest(1, 10 - coalesce((
      select progress.actions_since_drop::integer
      from public.player_card_album_progress progress
      where progress.player_id = p_player_id
    ), 0)),
    'drop_chance_percent', 12
  );
$$;

create or replace function public.card_album_award_rpc(
  p_player_id uuid,
  p_action_id uuid,
  p_category text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_progress public.player_card_album_progress%rowtype;
  v_card public.card_album_catalog%rowtype;
  v_existing_result jsonb;
  v_rarity text;
  v_roll numeric;
  v_next_actions integer;
  v_is_new boolean;
  v_result jsonb;
begin
  if p_player_id is null or p_action_id is null or p_category is null
     or p_category not in ('work', 'city', 'business', 'tech') then
    raise exception 'Invalid card album award request';
  end if;

  if not exists (select 1 from public.players where id = p_player_id) then
    raise exception 'Player not found';
  end if;

  insert into public.player_card_album_progress (player_id)
  values (p_player_id)
  on conflict (player_id) do nothing;

  select * into v_progress
  from public.player_card_album_progress
  where player_id = p_player_id
  for update;

  select action_result.result into v_existing_result
  from public.player_card_album_action_results action_result
  where action_result.player_id = p_player_id and action_result.action_id = p_action_id;

  if found then
    return v_existing_result;
  end if;

  v_next_actions := v_progress.actions_since_drop + 1;
  if v_next_actions >= 10 or random() < 0.12 then
    v_roll := random();
    v_rarity := case
      when v_roll < 0.60 then 'common'
      when v_roll < 0.85 then 'uncommon'
      when v_roll < 0.97 then 'rare'
      else 'epic'
    end;

    select * into v_card
    from public.card_album_catalog
    where category = p_category and rarity = v_rarity
    order by random()
    limit 1;

    if not found then
      raise exception 'Card album catalog is missing % cards for category %', v_rarity, p_category;
    end if;

    select not exists (
      select 1
      from public.player_card_collection
      where player_id = p_player_id and card_id = v_card.card_id
    ) into v_is_new;

    insert into public.player_card_collection as existing_collection (player_id, card_id, copies)
    values (p_player_id, v_card.card_id, 1)
    on conflict (player_id, card_id) do update
      set copies = existing_collection.copies + 1,
          last_obtained_at = now();

    update public.player_card_album_progress
    set actions_since_drop = 0, updated_at = now()
    where player_id = p_player_id;

    v_result := jsonb_build_object(
      'dropped', true,
      'is_new', v_is_new,
      'category', p_category,
      'actions_since_drop', 0,
      'actions_until_guaranteed_drop', 10,
      'card', jsonb_build_object(
        'id', v_card.card_id,
        'title', v_card.title,
        'category', v_card.category,
        'rarity', v_card.rarity,
        'image_path', v_card.image_path
      )
    );
  else
    update public.player_card_album_progress
    set actions_since_drop = v_next_actions, updated_at = now()
    where player_id = p_player_id;

    v_result := jsonb_build_object(
      'dropped', false,
      'is_new', false,
      'category', p_category,
      'actions_since_drop', v_next_actions,
      'actions_until_guaranteed_drop', 10 - v_next_actions,
      'card', null
    );
  end if;

  insert into public.player_card_album_action_results
    (player_id, action_id, category, card_id, is_new, result)
  values (
    p_player_id,
    p_action_id,
    p_category,
    case when v_result->>'dropped' = 'true' then v_card.card_id else null end,
    coalesce((v_result->>'is_new')::boolean, false),
    v_result
  );

  if get_byte(pg_catalog.uuid_send(p_action_id), 0) % 64 = 0 then
    delete from public.player_card_album_action_results
    where created_at < now() - interval '14 days';
  end if;

  return v_result;
end;
$$;

revoke all on function public.card_album_state_rpc(uuid),
  public.card_album_award_rpc(uuid, uuid, text)
from public, anon, authenticated;

grant execute on function public.card_album_state_rpc(uuid),
  public.card_album_award_rpc(uuid, uuid, text) to service_role;

notify pgrst, 'reload schema';

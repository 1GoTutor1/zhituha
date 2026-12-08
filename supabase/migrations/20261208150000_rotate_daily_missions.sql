create or replace function public.daily_missions_state_rpc(p_player_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  today_utc date := timezone('UTC', clock_timestamp())::date;
  rotation integer;
  work_target integer;
  sell_target integer;
  profession_target integer;
  mission record;
begin
  if not exists (select 1 from public.players where id = p_player_id) then
    return jsonb_build_object('error', 'Игрок не найден');
  end if;

  -- Rotate each player's goals daily while keeping one goal for each supported activity.
  rotation := mod((today_utc - date '2026-01-01')::bigint + abs(hashtext(p_player_id::text)::bigint), 21)::integer;
  work_target := 2 + mod(rotation, 7);
  sell_target := 1 + mod(rotation + 1, 3);
  profession_target := 1 + mod(rotation + 2, 3);

  for mission in
    select * from (values
      ('work_' || work_target::text, 'work', work_target, 500::bigint),
      ('sell_' || sell_target::text, 'sell', sell_target, 700::bigint),
      ('profession_' || profession_target::text, 'profession', profession_target, 800::bigint)
    ) as selected(mission_id, activity, target, reward)
  loop
    -- Preserve any progress already made today when replacing the old fixed goals.
    update public.player_daily_missions
       set mission_id = mission.mission_id,
           target = mission.target,
           reward = mission.reward,
           progress = least(progress, mission.target)
     where player_id = p_player_id
       and mission_date = today_utc
       and mission_id = case mission.activity
         when 'work' then 'work_5'
         when 'sell' then 'sell_1'
         else 'profession_1'
       end;

    insert into public.player_daily_missions(player_id, mission_date, mission_id, target, reward)
    values (p_player_id, today_utc, mission.mission_id, mission.target, mission.reward)
    on conflict (player_id, mission_date, mission_id) do update
      set target = excluded.target,
          reward = excluded.reward,
          progress = least(public.player_daily_missions.progress, excluded.target);
  end loop;

  return jsonb_build_object(
    'date', today_utc,
    'missions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', mission_id,
        'title', case mission_id
          when 'work_3' then 'Поработай 3 раза'
          when 'work_5' then 'Поработай 5 раз'
          when 'work_2' then 'Поработай 2 раза'
          when 'work_4' then 'Поработай 4 раза'
          when 'work_6' then 'Поработай 6 раз'
          when 'work_7' then 'Поработай 7 раз'
          when 'work_8' then 'Поработай 8 раз'
          when 'sell_1' then 'Продай 1 предмет из инвентаря'
          when 'sell_2' then 'Продай 2 предмета из инвентаря'
          when 'sell_3' then 'Продай 3 предмета из инвентаря'
          when 'profession_1' then 'Заверши действие в профессии'
          when 'profession_2' then 'Заверши 2 действия в профессии'
          when 'profession_3' then 'Заверши 3 действия в профессии'
          else 'Выполни ежедневное задание'
        end,
        'progress', progress,
        'target', target,
        'reward', reward,
        'claimed', claimed_at is not null
      ) order by case
        when mission_id like 'work_%' then 1
        when mission_id like 'sell_%' then 2
        else 3
      end)
      from public.player_daily_missions
      where player_id = p_player_id and mission_date = today_utc
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.daily_mission_add_progress(
  p_player_id uuid,
  p_mission_id text,
  p_amount integer
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  today_utc date := timezone('UTC', clock_timestamp())::date;
  activity_prefix text := split_part(coalesce(p_mission_id, ''), '_', 1);
begin
  if p_amount <= 0 or activity_prefix not in ('work', 'sell', 'profession') then return; end if;

  if not exists (
    select 1 from public.player_daily_missions
     where player_id = p_player_id and mission_date = today_utc
  ) then
    perform public.daily_missions_state_rpc(p_player_id);
  end if;

  update public.player_daily_missions
     set progress = least(target, progress + p_amount)
   where player_id = p_player_id
     and mission_date = today_utc
     and split_part(mission_id, '_', 1) = activity_prefix
     and claimed_at is null;
end;
$$;

notify pgrst, 'reload schema';


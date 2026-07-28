-- Server-owned profiles and progression awarded only from canonical completed
-- matches. Public leaderboard identity is an opaque UUID, never auth.users.id.

create table public.roomroast_profiles (
  auth_user_id pg_catalog.uuid primary key references auth.users(id) on delete restrict,
  public_id pg_catalog.uuid not null default pg_catalog.gen_random_uuid() unique,
  display_name pg_catalog.text not null
    check (pg_catalog.char_length(display_name) between 2 and 18)
    check (display_name !~ '[[:cntrl:]]'),
  avatar_id pg_catalog.text not null default 'blaze' check (
    avatar_id in ('blaze', 'brain', 'bot', 'frog', 'ghost', 'rocket', 'tiger', 'alien')
  ),
  public_profile pg_catalog.boolean not null default false,
  created_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp()
);

create table public.roomroast_profile_stats (
  auth_user_id pg_catalog.uuid primary key
    references public.roomroast_profiles(auth_user_id) on delete restrict,
  total_xp pg_catalog.bigint not null default 0
    check (total_xp between 0 and 9000000000000000),
  games_completed pg_catalog.integer not null default 0
    check (games_completed between 0 and 1000000000),
  wins pg_catalog.integer not null default 0
    check (wins between 0 and games_completed),
  total_score pg_catalog.bigint not null default 0
    check (total_score between 0 and 9000000000000000),
  correct_answers pg_catalog.bigint not null default 0
    check (correct_answers between 0 and 9000000000000000),
  updated_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp()
);

create index roomroast_profile_stats_wins_idx
  on public.roomroast_profile_stats(wins desc, total_score desc, games_completed desc);
create index roomroast_profile_stats_score_idx
  on public.roomroast_profile_stats(total_score desc, wins desc, games_completed desc);
create index roomroast_profile_stats_games_idx
  on public.roomroast_profile_stats(games_completed desc, total_score desc, wins desc);

create table public.roomroast_match_participation (
  id pg_catalog.uuid primary key default pg_catalog.gen_random_uuid(),
  auth_user_id pg_catalog.uuid not null
    references public.roomroast_profiles(auth_user_id) on delete restrict,
  match_id pg_catalog.uuid not null,
  room_id pg_catalog.uuid not null,
  player_id pg_catalog.uuid not null,
  source_event_id pg_catalog.uuid not null
    references public.roomroast_domain_events(event_id) on delete restrict,
  quiz_title pg_catalog.text not null
    check (pg_catalog.char_length(quiz_title) between 1 and 120),
  final_rank pg_catalog.integer not null check (final_rank between 1 and 20),
  score pg_catalog.integer not null check (score between 0 and 10000000),
  correct_count pg_catalog.integer not null check (correct_count between 0 and 10000),
  total_questions pg_catalog.integer not null check (total_questions between 2 and 10000),
  total_response_ms pg_catalog.bigint not null
    check (total_response_ms between 0 and 3000000000),
  is_host pg_catalog.boolean not null,
  remained_connected pg_catalog.boolean not null,
  completed_at pg_catalog.timestamptz not null,
  constraint roomroast_match_participation_room_match_fk
    foreign key (room_id, match_id)
    references public.roomroast_event_streams(room_id, match_id)
    on delete restrict,
  constraint roomroast_match_participation_player_fk
    foreign key (room_id, player_id)
    references public.roomroast_players(room_id, id)
    on delete restrict,
  constraint roomroast_match_participation_user_match_key
    unique (auth_user_id, match_id),
  constraint roomroast_match_participation_player_match_key
    unique (player_id, match_id)
);

create index roomroast_match_participation_user_time_idx
  on public.roomroast_match_participation(auth_user_id, completed_at desc, id desc);
create index roomroast_match_participation_week_idx
  on public.roomroast_match_participation(completed_at desc, score desc, final_rank);

create table public.roomroast_xp_ledger (
  id pg_catalog.uuid primary key default pg_catalog.gen_random_uuid(),
  auth_user_id pg_catalog.uuid not null
    references public.roomroast_profiles(auth_user_id) on delete restrict,
  source_event_id pg_catalog.uuid not null
    references public.roomroast_domain_events(event_id) on delete restrict,
  match_id pg_catalog.uuid not null,
  reason_code pg_catalog.text not null check (
    reason_code in (
      'match_completed',
      'match_win',
      'reliable_player',
      'host_completed'
    )
  ),
  points pg_catalog.integer not null check (
    (reason_code operator(pg_catalog.=) 'match_completed' and points operator(pg_catalog.=) 100)
    or (reason_code operator(pg_catalog.=) 'match_win' and points operator(pg_catalog.=) 50)
    or (reason_code operator(pg_catalog.=) 'reliable_player' and points operator(pg_catalog.=) 25)
    or (reason_code operator(pg_catalog.=) 'host_completed' and points operator(pg_catalog.=) 25)
  ),
  awarded_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  constraint roomroast_xp_ledger_idempotency_key
    unique (auth_user_id, source_event_id, reason_code)
);

create index roomroast_xp_ledger_user_time_idx
  on public.roomroast_xp_ledger(auth_user_id, awarded_at desc);

create table public.roomroast_achievement_definitions (
  code pg_catalog.text not null,
  version pg_catalog.smallint not null check (version operator(pg_catalog.=) 1),
  title pg_catalog.text not null check (pg_catalog.char_length(title) between 2 and 40),
  description pg_catalog.text not null
    check (pg_catalog.char_length(description) between 5 and 160),
  icon pg_catalog.text not null check (pg_catalog.char_length(icon) between 1 and 8),
  primary key (code, version),
  constraint roomroast_achievement_code_check check (
    code in (
      'first_game',
      'first_win',
      'quick_thinker',
      'perfect_match',
      'social_host',
      'reliable_player',
      'voice_debut'
    )
  )
);

insert into public.roomroast_achievement_definitions (
  code, version, title, description, icon
) values
  ('first_game', 1, 'First Game', 'Complete your first authoritative multiplayer match.', '🎮'),
  ('first_win', 1, 'First Win', 'Finish at the top of a completed match.', '🏆'),
  ('quick_thinker', 1, 'Quick Thinker', 'Answer at least three questions correctly with a five-second average.', '⚡'),
  ('perfect_match', 1, 'Perfect Match', 'Answer every question correctly in a completed match.', '💯'),
  ('social_host', 1, 'Social Host', 'Host a completed match with at least three players.', '🔥'),
  ('reliable_player', 1, 'Reliable Player', 'Complete a match without a recorded disconnect.', '🛡️'),
  ('voice_debut', 1, 'Voice Debut', 'Join optional voice during a completed match.', '🎙️');

create table public.roomroast_achievement_unlocks (
  id pg_catalog.uuid primary key default pg_catalog.gen_random_uuid(),
  auth_user_id pg_catalog.uuid not null
    references public.roomroast_profiles(auth_user_id) on delete restrict,
  achievement_code pg_catalog.text not null,
  achievement_version pg_catalog.smallint not null,
  source_event_id pg_catalog.uuid not null
    references public.roomroast_domain_events(event_id) on delete restrict,
  match_id pg_catalog.uuid not null,
  unlocked_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  constraint roomroast_achievement_unlock_definition_fk
    foreign key (achievement_code, achievement_version)
    references public.roomroast_achievement_definitions(code, version)
    on delete restrict,
  constraint roomroast_achievement_unlock_idempotency_key
    unique (auth_user_id, achievement_code, achievement_version)
);

create index roomroast_achievement_unlocks_user_time_idx
  on public.roomroast_achievement_unlocks(auth_user_id, unlocked_at desc);

alter table public.roomroast_profiles enable row level security;
alter table public.roomroast_profile_stats enable row level security;
alter table public.roomroast_match_participation enable row level security;
alter table public.roomroast_xp_ledger enable row level security;
alter table public.roomroast_achievement_definitions enable row level security;
alter table public.roomroast_achievement_unlocks enable row level security;

revoke all privileges on table public.roomroast_profiles from public;
revoke all privileges on table public.roomroast_profiles from anon;
revoke all privileges on table public.roomroast_profiles from authenticated;
revoke all privileges on table public.roomroast_profile_stats from public;
revoke all privileges on table public.roomroast_profile_stats from anon;
revoke all privileges on table public.roomroast_profile_stats from authenticated;
revoke all privileges on table public.roomroast_match_participation from public;
revoke all privileges on table public.roomroast_match_participation from anon;
revoke all privileges on table public.roomroast_match_participation from authenticated;
revoke all privileges on table public.roomroast_xp_ledger from public;
revoke all privileges on table public.roomroast_xp_ledger from anon;
revoke all privileges on table public.roomroast_xp_ledger from authenticated;
revoke all privileges on table public.roomroast_achievement_definitions from public;
revoke all privileges on table public.roomroast_achievement_definitions from anon;
revoke all privileges on table public.roomroast_achievement_definitions from authenticated;
revoke all privileges on table public.roomroast_achievement_unlocks from public;
revoke all privileges on table public.roomroast_achievement_unlocks from anon;
revoke all privileges on table public.roomroast_achievement_unlocks from authenticated;

create function public.roomroast_level_for_xp(p_total_xp pg_catalog.bigint)
returns pg_catalog.integer
language sql
immutable
security invoker
set search_path = pg_catalog
as $$
  select case
    when p_total_xp is null or p_total_xp operator(pg_catalog.<) 0 then 1
    else pg_catalog.floor(
      pg_catalog.sqrt(p_total_xp::pg_catalog.double precision / 100)
    )::pg_catalog.integer operator(pg_catalog.+) 1
  end;
$$;

create function public.roomroast_award_xp(
  p_auth_user_id pg_catalog.uuid,
  p_player_id pg_catalog.uuid,
  p_source_event_id pg_catalog.uuid,
  p_reason_code pg_catalog.text,
  p_points pg_catalog.integer
)
returns pg_catalog.boolean
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_event public.roomroast_domain_events%rowtype;
  v_ledger_id pg_catalog.uuid;
  v_total_xp pg_catalog.bigint;
begin
  select event.* into v_event
  from public.roomroast_domain_events as event
  where event.event_id operator(pg_catalog.=) p_source_event_id;
  if not found then return false; end if;

  insert into public.roomroast_xp_ledger (
    auth_user_id,
    source_event_id,
    match_id,
    reason_code,
    points
  ) values (
    p_auth_user_id,
    p_source_event_id,
    v_event.match_id,
    p_reason_code,
    p_points
  )
  on conflict (auth_user_id, source_event_id, reason_code) do nothing
  returning id into v_ledger_id;
  if v_ledger_id is null then return false; end if;

  update public.roomroast_profile_stats
  set total_xp = total_xp operator(pg_catalog.+) p_points,
      updated_at = pg_catalog.clock_timestamp()
  where auth_user_id operator(pg_catalog.=) p_auth_user_id
  returning total_xp into v_total_xp;

  perform public.roomroast_append_domain_event(
    v_event.room_id,
    'experience.awarded',
    v_event.round_id,
    p_player_id,
    v_ledger_id,
    v_event.event_id,
    pg_catalog.jsonb_build_object(
      'reasonCode', p_reason_code,
      'points', p_points,
      'totalXp', v_total_xp,
      'level', public.roomroast_level_for_xp(v_total_xp)
    )
  );
  return true;
end;
$$;

create function public.roomroast_unlock_achievement(
  p_auth_user_id pg_catalog.uuid,
  p_player_id pg_catalog.uuid,
  p_source_event_id pg_catalog.uuid,
  p_achievement_code pg_catalog.text
)
returns pg_catalog.boolean
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_event public.roomroast_domain_events%rowtype;
  v_unlock_id pg_catalog.uuid;
begin
  select event.* into v_event
  from public.roomroast_domain_events as event
  where event.event_id operator(pg_catalog.=) p_source_event_id;
  if not found then return false; end if;

  insert into public.roomroast_achievement_unlocks (
    auth_user_id,
    achievement_code,
    achievement_version,
    source_event_id,
    match_id
  ) values (
    p_auth_user_id,
    p_achievement_code,
    1,
    p_source_event_id,
    v_event.match_id
  )
  on conflict (auth_user_id, achievement_code, achievement_version) do nothing
  returning id into v_unlock_id;
  if v_unlock_id is null then return false; end if;

  perform public.roomroast_append_domain_event(
    v_event.room_id,
    'achievement.unlocked',
    v_event.round_id,
    p_player_id,
    v_unlock_id,
    v_event.event_id,
    pg_catalog.jsonb_build_object(
      'achievementCode', p_achievement_code,
      'achievementVersion', 1
    )
  );
  return true;
end;
$$;

create function public.roomroast_process_completed_match_progression()
returns pg_catalog.trigger
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_room public.roomroast_rooms%rowtype;
  v_total_questions pg_catalog.integer;
  v_participant_count pg_catalog.integer;
  v_row pg_catalog.record;
  v_inserted_count pg_catalog.integer;
  v_answer_count pg_catalog.integer;
  v_average_response_ms pg_catalog.numeric;
  v_remained_connected pg_catalog.boolean;
  v_voice_joined pg_catalog.boolean;
begin
  if new.event_type operator(pg_catalog.<>) 'game.completed' then
    return null;
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.id operator(pg_catalog.=) new.room_id;
  if not found then return null; end if;

  select pg_catalog.count(*)::pg_catalog.integer into v_total_questions
  from public.roomroast_public_questions as question
  where question.room_id operator(pg_catalog.=) v_room.id;

  select pg_catalog.count(*)::pg_catalog.integer into v_participant_count
  from public.roomroast_players as player
  where player.room_id operator(pg_catalog.=) v_room.id
    and not player.is_bot;

  if v_total_questions operator(pg_catalog.<) 2
    or v_participant_count operator(pg_catalog.<) 2
  then
    return null;
  end if;

  for v_row in
    select
      player.id as player_id,
      identity.auth_user_id,
      player.display_name,
      player.avatar_id,
      player.score,
      player.correct_count,
      player.total_response_ms,
      pg_catalog.row_number() over (
        order by
          player.score desc,
          player.correct_count desc,
          player.total_response_ms,
          player.joined_at,
          player.id
      )::pg_catalog.integer as final_rank,
      room_identity.host_auth_user_id
        operator(pg_catalog.=) identity.auth_user_id as is_host
    from public.roomroast_players as player
    join public.roomroast_player_identities as identity
      on identity.room_id operator(pg_catalog.=) player.room_id
     and identity.player_id operator(pg_catalog.=) player.id
    join public.roomroast_room_identities as room_identity
      on room_identity.room_id operator(pg_catalog.=) player.room_id
    where player.room_id operator(pg_catalog.=) v_room.id
      and not player.is_bot
    order by
      player.score desc,
      player.correct_count desc,
      player.total_response_ms,
      player.joined_at,
      player.id
  loop
    select not exists (
      select 1
      from public.roomroast_domain_events as event
      where event.match_id operator(pg_catalog.=) new.match_id
        and event.actor_id operator(pg_catalog.=) v_row.player_id
        and event.event_type operator(pg_catalog.=) 'player.disconnected'
    ) into v_remained_connected;

    select exists (
      select 1
      from public.roomroast_domain_events as event
      where event.match_id operator(pg_catalog.=) new.match_id
        and event.actor_id operator(pg_catalog.=) v_row.player_id
        and event.event_type operator(pg_catalog.=) 'voice.joined'
    ) into v_voice_joined;

    select
      pg_catalog.count(*)::pg_catalog.integer,
      coalesce(pg_catalog.avg(answer.response_ms), 0)
    into v_answer_count, v_average_response_ms
    from public.roomroast_answers as answer
    where answer.room_id operator(pg_catalog.=) v_room.id
      and answer.player_id operator(pg_catalog.=) v_row.player_id;

    insert into public.roomroast_profiles (
      auth_user_id,
      display_name,
      avatar_id
    ) values (
      v_row.auth_user_id,
      v_row.display_name,
      v_row.avatar_id
    )
    on conflict (auth_user_id) do nothing;

    insert into public.roomroast_profile_stats (auth_user_id)
    values (v_row.auth_user_id)
    on conflict (auth_user_id) do nothing;

    insert into public.roomroast_match_participation (
      auth_user_id,
      match_id,
      room_id,
      player_id,
      source_event_id,
      quiz_title,
      final_rank,
      score,
      correct_count,
      total_questions,
      total_response_ms,
      is_host,
      remained_connected,
      completed_at
    ) values (
      v_row.auth_user_id,
      new.match_id,
      v_room.id,
      v_row.player_id,
      new.event_id,
      v_room.quiz_title,
      v_row.final_rank,
      v_row.score,
      v_row.correct_count,
      v_total_questions,
      v_row.total_response_ms,
      v_row.is_host,
      v_remained_connected,
      new.server_timestamp
    )
    on conflict (auth_user_id, match_id) do nothing;
    get diagnostics v_inserted_count = row_count;
    if v_inserted_count operator(pg_catalog.=) 0 then
      continue;
    end if;

    update public.roomroast_profile_stats
    set games_completed = games_completed operator(pg_catalog.+) 1,
        wins = wins operator(pg_catalog.+) case
          when v_row.final_rank operator(pg_catalog.=) 1 then 1 else 0 end,
        total_score = total_score operator(pg_catalog.+) v_row.score,
        correct_answers = correct_answers operator(pg_catalog.+) v_row.correct_count,
        updated_at = pg_catalog.clock_timestamp()
    where auth_user_id operator(pg_catalog.=) v_row.auth_user_id;

    perform public.roomroast_award_xp(
      v_row.auth_user_id,
      v_row.player_id,
      new.event_id,
      'match_completed',
      100
    );
    if v_row.final_rank operator(pg_catalog.=) 1 then
      perform public.roomroast_award_xp(
        v_row.auth_user_id, v_row.player_id, new.event_id, 'match_win', 50
      );
    end if;
    if v_remained_connected then
      perform public.roomroast_award_xp(
        v_row.auth_user_id, v_row.player_id, new.event_id, 'reliable_player', 25
      );
    end if;
    if v_row.is_host then
      perform public.roomroast_award_xp(
        v_row.auth_user_id, v_row.player_id, new.event_id, 'host_completed', 25
      );
    end if;

    perform public.roomroast_unlock_achievement(
      v_row.auth_user_id, v_row.player_id, new.event_id, 'first_game'
    );
    if v_row.final_rank operator(pg_catalog.=) 1 then
      perform public.roomroast_unlock_achievement(
        v_row.auth_user_id, v_row.player_id, new.event_id, 'first_win'
      );
    end if;
    if v_answer_count operator(pg_catalog.>=) 3
      and v_row.correct_count operator(pg_catalog.>=) 3
      and v_average_response_ms operator(pg_catalog.<=) 5000
    then
      perform public.roomroast_unlock_achievement(
        v_row.auth_user_id, v_row.player_id, new.event_id, 'quick_thinker'
      );
    end if;
    if v_row.correct_count operator(pg_catalog.=) v_total_questions then
      perform public.roomroast_unlock_achievement(
        v_row.auth_user_id, v_row.player_id, new.event_id, 'perfect_match'
      );
    end if;
    if v_row.is_host and v_participant_count operator(pg_catalog.>=) 3 then
      perform public.roomroast_unlock_achievement(
        v_row.auth_user_id, v_row.player_id, new.event_id, 'social_host'
      );
    end if;
    if v_remained_connected then
      perform public.roomroast_unlock_achievement(
        v_row.auth_user_id, v_row.player_id, new.event_id, 'reliable_player'
      );
    end if;
    if v_voice_joined then
      perform public.roomroast_unlock_achievement(
        v_row.auth_user_id, v_row.player_id, new.event_id, 'voice_debut'
      );
    end if;
  end loop;
  return null;
end;
$$;

create trigger roomroast_domain_events_progression
after insert on public.roomroast_domain_events
for each row
execute function public.roomroast_process_completed_match_progression();

create function public.roomroast_get_my_profile()
returns pg_catalog.jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_auth_user_id pg_catalog.uuid := auth.uid();
  v_profile public.roomroast_profiles%rowtype;
  v_stats public.roomroast_profile_stats%rowtype;
  v_default_name pg_catalog.text;
  v_default_avatar pg_catalog.text;
  v_achievements pg_catalog.jsonb;
  v_matches pg_catalog.jsonb;
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;

  select player.display_name, player.avatar_id
  into v_default_name, v_default_avatar
  from public.roomroast_player_identities as identity
  join public.roomroast_players as player
    on player.room_id operator(pg_catalog.=) identity.room_id
   and player.id operator(pg_catalog.=) identity.player_id
  where identity.auth_user_id operator(pg_catalog.=) v_auth_user_id
  order by player.joined_at desc
  limit 1;

  insert into public.roomroast_profiles (
    auth_user_id,
    display_name,
    avatar_id
  ) values (
    v_auth_user_id,
    coalesce(v_default_name, 'Roaster'),
    coalesce(v_default_avatar, 'blaze')
  )
  on conflict (auth_user_id) do nothing;

  insert into public.roomroast_profile_stats (auth_user_id)
  values (v_auth_user_id)
  on conflict (auth_user_id) do nothing;

  select profile.* into v_profile
  from public.roomroast_profiles as profile
  where profile.auth_user_id operator(pg_catalog.=) v_auth_user_id;
  select stats.* into v_stats
  from public.roomroast_profile_stats as stats
  where stats.auth_user_id operator(pg_catalog.=) v_auth_user_id;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'code', definition.code,
        'version', definition.version,
        'title', definition.title,
        'description', definition.description,
        'icon', definition.icon,
        'unlockedAt', unlock.unlocked_at
      )
      order by unlock.unlocked_at desc, definition.code
    ),
    '[]'::pg_catalog.jsonb
  ) into v_achievements
  from public.roomroast_achievement_unlocks as unlock
  join public.roomroast_achievement_definitions as definition
    on definition.code operator(pg_catalog.=) unlock.achievement_code
   and definition.version operator(pg_catalog.=) unlock.achievement_version
  where unlock.auth_user_id operator(pg_catalog.=) v_auth_user_id;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'matchId', participation.match_id,
        'quizTitle', participation.quiz_title,
        'rank', participation.final_rank,
        'score', participation.score,
        'correctCount', participation.correct_count,
        'totalQuestions', participation.total_questions,
        'isHost', participation.is_host,
        'completedAt', participation.completed_at
      )
      order by participation.completed_at desc, participation.id desc
    ),
    '[]'::pg_catalog.jsonb
  ) into v_matches
  from (
    select match.*
    from public.roomroast_match_participation as match
    where match.auth_user_id operator(pg_catalog.=) v_auth_user_id
    order by match.completed_at desc, match.id desc
    limit 20
  ) as participation;

  return pg_catalog.jsonb_build_object(
    'publicId', v_profile.public_id,
    'displayName', v_profile.display_name,
    'avatarId', v_profile.avatar_id,
    'publicProfile', v_profile.public_profile,
    'totalXp', v_stats.total_xp,
    'level', public.roomroast_level_for_xp(v_stats.total_xp),
    'gamesCompleted', v_stats.games_completed,
    'wins', v_stats.wins,
    'totalScore', v_stats.total_score,
    'correctAnswers', v_stats.correct_answers,
    'achievements', v_achievements,
    'recentMatches', v_matches
  );
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_update_my_profile(
  p_display_name pg_catalog.text,
  p_avatar_id pg_catalog.text,
  p_public_profile pg_catalog.boolean
)
returns pg_catalog.jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_auth_user_id pg_catalog.uuid := auth.uid();
  v_display_name pg_catalog.text := pg_catalog.btrim(p_display_name);
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if pg_catalog.char_length(v_display_name) not between 2 and 18
    or v_display_name ~ '[[:cntrl:]]'
    or p_avatar_id not in (
      'blaze', 'brain', 'bot', 'frog', 'ghost', 'rocket', 'tiger', 'alien'
    )
    or p_public_profile is null
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_PROFILE';
  end if;

  insert into public.roomroast_profiles (
    auth_user_id,
    display_name,
    avatar_id,
    public_profile
  ) values (
    v_auth_user_id,
    v_display_name,
    p_avatar_id,
    p_public_profile
  )
  on conflict (auth_user_id) do update
  set display_name = excluded.display_name,
      avatar_id = excluded.avatar_id,
      public_profile = excluded.public_profile,
      updated_at = pg_catalog.clock_timestamp();

  insert into public.roomroast_profile_stats (auth_user_id)
  values (v_auth_user_id)
  on conflict (auth_user_id) do nothing;

  return public.roomroast_get_my_profile();
exception
  when unique_violation then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_PROFILE_CONFLICT';
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_get_progression_leaderboard(
  p_metric pg_catalog.text default 'total_score',
  p_period pg_catalog.text default 'all_time',
  p_after_rank pg_catalog.integer default 0,
  p_limit pg_catalog.integer default 25
)
returns pg_catalog.jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  v_entries pg_catalog.jsonb;
  v_next_rank pg_catalog.integer;
  v_week_start pg_catalog.timestamptz := (
    pg_catalog.date_trunc(
      'week',
      pg_catalog.clock_timestamp() at time zone 'UTC'
    ) at time zone 'UTC'
  );
begin
  if p_metric is null
    or p_metric not in ('wins', 'total_score', 'games_completed')
    or p_period is null
    or p_period not in ('all_time', 'weekly')
    or p_after_rank is null
    or p_after_rank not between 0 and 1000000
    or p_limit is null
    or p_limit not between 1 and 50
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_LEADERBOARD_REQUEST';
  end if;

  with weekly as (
    select
      participation.auth_user_id,
      pg_catalog.count(*)::pg_catalog.integer as games_completed,
      pg_catalog.count(*) filter (
        where participation.final_rank operator(pg_catalog.=) 1
      )::pg_catalog.integer as wins,
      coalesce(pg_catalog.sum(participation.score), 0)::pg_catalog.bigint as total_score
    from public.roomroast_match_participation as participation
    where participation.completed_at operator(pg_catalog.>=) v_week_start
    group by participation.auth_user_id
  ),
  base as (
    select
      profile.public_id,
      profile.display_name,
      profile.avatar_id,
      stats.total_xp,
      stats.games_completed,
      stats.wins,
      stats.total_score
    from public.roomroast_profiles as profile
    join public.roomroast_profile_stats as stats
      on stats.auth_user_id operator(pg_catalog.=) profile.auth_user_id
    where profile.public_profile
      and p_period operator(pg_catalog.=) 'all_time'
      and stats.games_completed operator(pg_catalog.>) 0
    union all
    select
      profile.public_id,
      profile.display_name,
      profile.avatar_id,
      stats.total_xp,
      weekly.games_completed,
      weekly.wins,
      weekly.total_score
    from weekly
    join public.roomroast_profiles as profile
      on profile.auth_user_id operator(pg_catalog.=) weekly.auth_user_id
    join public.roomroast_profile_stats as stats
      on stats.auth_user_id operator(pg_catalog.=) weekly.auth_user_id
    where profile.public_profile
      and p_period operator(pg_catalog.=) 'weekly'
  ),
  ranked as (
    select
      base.*,
      pg_catalog.row_number() over (
        order by
          case when p_metric operator(pg_catalog.=) 'wins' then base.wins end desc,
          case when p_metric operator(pg_catalog.=) 'total_score' then base.total_score end desc,
          case when p_metric operator(pg_catalog.=) 'games_completed' then base.games_completed end desc,
          base.total_score desc,
          base.wins desc,
          base.games_completed desc,
          base.public_id
      )::pg_catalog.integer as rank
    from base
  ),
  page as (
    select ranked.*
    from ranked
    where ranked.rank operator(pg_catalog.>) p_after_rank
    order by ranked.rank
    limit p_limit
  )
  select
    coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'rank', page.rank,
          'publicId', page.public_id,
          'displayName', page.display_name,
          'avatarId', page.avatar_id,
          'level', public.roomroast_level_for_xp(page.total_xp),
          'gamesCompleted', page.games_completed,
          'wins', page.wins,
          'totalScore', page.total_score,
          'metricValue', case
            when p_metric operator(pg_catalog.=) 'wins' then page.wins::pg_catalog.bigint
            when p_metric operator(pg_catalog.=) 'games_completed' then page.games_completed::pg_catalog.bigint
            else page.total_score
          end
        )
        order by page.rank
      ),
      '[]'::pg_catalog.jsonb
    ),
    case
      when pg_catalog.count(*) operator(pg_catalog.=) p_limit
      then pg_catalog.max(page.rank)::pg_catalog.integer
      else null
    end
  into v_entries, v_next_rank
  from page;

  return pg_catalog.jsonb_build_object(
    'metric', p_metric,
    'period', p_period,
    'periodStartedAt', case when p_period operator(pg_catalog.=) 'weekly'
      then v_week_start else null end,
    'entries', v_entries,
    'nextAfterRank', v_next_rank
  );
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

revoke all on function public.roomroast_level_for_xp(pg_catalog.bigint) from public;
revoke all on function public.roomroast_level_for_xp(pg_catalog.bigint) from anon;
revoke all on function public.roomroast_level_for_xp(pg_catalog.bigint) from authenticated;
revoke all on function public.roomroast_award_xp(
  pg_catalog.uuid, pg_catalog.uuid, pg_catalog.uuid, pg_catalog.text, pg_catalog.integer
) from public;
revoke all on function public.roomroast_award_xp(
  pg_catalog.uuid, pg_catalog.uuid, pg_catalog.uuid, pg_catalog.text, pg_catalog.integer
) from anon;
revoke all on function public.roomroast_award_xp(
  pg_catalog.uuid, pg_catalog.uuid, pg_catalog.uuid, pg_catalog.text, pg_catalog.integer
) from authenticated;
revoke all on function public.roomroast_unlock_achievement(
  pg_catalog.uuid, pg_catalog.uuid, pg_catalog.uuid, pg_catalog.text
) from public;
revoke all on function public.roomroast_unlock_achievement(
  pg_catalog.uuid, pg_catalog.uuid, pg_catalog.uuid, pg_catalog.text
) from anon;
revoke all on function public.roomroast_unlock_achievement(
  pg_catalog.uuid, pg_catalog.uuid, pg_catalog.uuid, pg_catalog.text
) from authenticated;
revoke all on function public.roomroast_process_completed_match_progression() from public;
revoke all on function public.roomroast_process_completed_match_progression() from anon;
revoke all on function public.roomroast_process_completed_match_progression() from authenticated;

revoke all on function public.roomroast_get_my_profile() from public;
revoke all on function public.roomroast_get_my_profile() from anon;
grant execute on function public.roomroast_get_my_profile() to authenticated;
revoke all on function public.roomroast_update_my_profile(
  pg_catalog.text, pg_catalog.text, pg_catalog.boolean
) from public;
revoke all on function public.roomroast_update_my_profile(
  pg_catalog.text, pg_catalog.text, pg_catalog.boolean
) from anon;
grant execute on function public.roomroast_update_my_profile(
  pg_catalog.text, pg_catalog.text, pg_catalog.boolean
) to authenticated;

revoke all on function public.roomroast_get_progression_leaderboard(
  pg_catalog.text, pg_catalog.text, pg_catalog.integer, pg_catalog.integer
) from public;
grant execute on function public.roomroast_get_progression_leaderboard(
  pg_catalog.text, pg_catalog.text, pg_catalog.integer, pg_catalog.integer
) to anon;
grant execute on function public.roomroast_get_progression_leaderboard(
  pg_catalog.text, pg_catalog.text, pg_catalog.integer, pg_catalog.integer
) to authenticated;

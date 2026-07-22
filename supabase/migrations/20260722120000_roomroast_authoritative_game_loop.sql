-- RoomRoast server-authoritative playable question loop.
-- Extends the existing immutable room question snapshots and participant-safe
-- invalidation channel without publishing answers or private questions.

alter table public.roomroast_rooms
  add column round_id pg_catalog.uuid,
  add column answer_deadline pg_catalog.timestamptz,
  add column round_resolved_at pg_catalog.timestamptz,
  add column eligible_player_count pg_catalog.integer not null default 0
    check (eligible_player_count operator(pg_catalog.>=) 0);

create table public.roomroast_round_players (
  room_id pg_catalog.uuid not null references public.roomroast_rooms(id) on delete restrict,
  round_id pg_catalog.uuid not null,
  question_index pg_catalog.integer not null check (question_index operator(pg_catalog.>=) 0),
  player_id pg_catalog.uuid not null,
  eligible_at pg_catalog.timestamptz not null default pg_catalog.now(),
  primary key (room_id, round_id, player_id),
  constraint roomroast_round_players_question_player_key
    unique (room_id, question_index, player_id),
  constraint roomroast_round_players_room_player_fk
    foreign key (room_id, player_id)
    references public.roomroast_players(room_id, id)
    on delete restrict,
  constraint roomroast_round_players_question_fk
    foreign key (room_id, question_index)
    references public.roomroast_public_questions(room_id, question_index)
    on delete restrict
);

create index roomroast_round_players_room_round_idx
  on public.roomroast_round_players(room_id, round_id);

alter table public.roomroast_round_players enable row level security;

revoke all privileges on table public.roomroast_round_players from public;
revoke all privileges on table public.roomroast_round_players from anon;
revoke all privileges on table public.roomroast_round_players from authenticated;

alter table public.roomroast_answers
  add column round_id pg_catalog.uuid,
  add column is_correct pg_catalog.boolean,
  add column points_awarded pg_catalog.integer not null default 0
    check (points_awarded operator(pg_catalog.>=) 0),
  add column scored_at pg_catalog.timestamptz,
  add constraint roomroast_answers_round_player_fk
    foreign key (room_id, round_id, player_id)
    references public.roomroast_round_players(room_id, round_id, player_id)
    on delete restrict;

create unique index roomroast_answers_once_per_round
  on public.roomroast_answers(room_id, round_id, player_id)
  where round_id is not null;

create function public.roomroast_resolve_round_if_ready(p_room_id pg_catalog.uuid)
returns pg_catalog.boolean
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_room public.roomroast_rooms%rowtype;
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
  v_answer_count pg_catalog.integer;
  v_eligible_count pg_catalog.integer;
  v_round_duration_ms pg_catalog.integer;
begin
  select room.* into v_room
  from public.roomroast_rooms as room
  where room.id operator(pg_catalog.=) p_room_id
  for update;

  if not found
    or v_room.phase operator(pg_catalog.<>) 'question'
    or v_room.round_id is null
    or v_room.answer_deadline is null
    or v_room.question_started_at is null
  then
    return false;
  end if;

  select pg_catalog.count(*)::pg_catalog.integer into v_eligible_count
  from public.roomroast_round_players as eligible
  where eligible.room_id operator(pg_catalog.=) v_room.id
    and eligible.round_id operator(pg_catalog.=) v_room.round_id
    and eligible.question_index operator(pg_catalog.=) v_room.current_question;

  select pg_catalog.count(*)::pg_catalog.integer into v_answer_count
  from public.roomroast_answers as answer
  where answer.room_id operator(pg_catalog.=) v_room.id
    and answer.round_id operator(pg_catalog.=) v_room.round_id
    and answer.question_index operator(pg_catalog.=) v_room.current_question;

  if v_answer_count operator(pg_catalog.<) v_eligible_count
    and v_now operator(pg_catalog.<) v_room.answer_deadline
  then
    return false;
  end if;

  if v_room.last_finalized_question operator(pg_catalog.>=) v_room.current_question then
    return false;
  end if;

  v_round_duration_ms := greatest(
    0,
    least(
      2147483647,
      pg_catalog.floor(
        extract(epoch from (v_room.answer_deadline operator(pg_catalog.-) v_room.question_started_at)) operator(pg_catalog.*) 1000
      )::pg_catalog.integer
    )
  );

  update public.roomroast_answers as answer
  set is_correct = answer.choice_index operator(pg_catalog.=) private_question.correct_answer_index,
      points_awarded = case
        when answer.choice_index operator(pg_catalog.=) private_question.correct_answer_index then 1000
        else 0
      end,
      scored_at = v_now
  from public.roomroast_private_questions as private_question
  where answer.room_id operator(pg_catalog.=) v_room.id
    and answer.round_id operator(pg_catalog.=) v_room.round_id
    and answer.question_index operator(pg_catalog.=) v_room.current_question
    and private_question.room_id operator(pg_catalog.=) answer.room_id
    and private_question.question_index operator(pg_catalog.=) answer.question_index
    and answer.scored_at is null;

  with outcomes as (
    select
      eligible.player_id,
      coalesce(answer.is_correct, false) as correct,
      coalesce(answer.points_awarded, 0)::pg_catalog.integer as points,
      coalesce(answer.response_ms, v_round_duration_ms)::pg_catalog.integer as response_ms
    from public.roomroast_round_players as eligible
    left join public.roomroast_answers as answer
      on answer.room_id operator(pg_catalog.=) eligible.room_id
     and answer.round_id operator(pg_catalog.=) eligible.round_id
     and answer.player_id operator(pg_catalog.=) eligible.player_id
    where eligible.room_id operator(pg_catalog.=) v_room.id
      and eligible.round_id operator(pg_catalog.=) v_room.round_id
      and eligible.question_index operator(pg_catalog.=) v_room.current_question
  )
  update public.roomroast_players as player
  set score = player.score operator(pg_catalog.+) outcome.points,
      streak = case when outcome.correct then player.streak operator(pg_catalog.+) 1 else 0 end,
      best_streak = case
        when outcome.correct then greatest(player.best_streak, player.streak operator(pg_catalog.+) 1)
        else player.best_streak
      end,
      correct_count = player.correct_count operator(pg_catalog.+) case when outcome.correct then 1 else 0 end,
      total_response_ms = player.total_response_ms operator(pg_catalog.+) outcome.response_ms,
      last_gain = outcome.points,
      last_message = case
        when outcome.correct then 'Correct. +1000 points.'
        when outcome.response_ms operator(pg_catalog.>=) v_round_duration_ms then 'Time expired. No points this round.'
        else 'No points this round.'
      end
  from outcomes as outcome
  where player.room_id operator(pg_catalog.=) v_room.id
    and player.id operator(pg_catalog.=) outcome.player_id;

  update public.roomroast_rooms
  set phase = 'reveal',
      previous_phase = 'question',
      answer_count = v_answer_count,
      eligible_player_count = v_eligible_count,
      last_finalized_question = v_room.current_question,
      round_resolved_at = v_now,
      updated_at = v_now,
      version = version operator(pg_catalog.+) 1
  where id operator(pg_catalog.=) v_room.id
    and phase operator(pg_catalog.=) 'question'
    and round_id operator(pg_catalog.=) v_room.round_id;

  return found;
end;
$$;

create function public.roomroast_build_game_state(p_room_id pg_catalog.uuid)
returns pg_catalog.jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  v_room public.roomroast_rooms%rowtype;
  v_actor public.roomroast_players%rowtype;
  v_is_host pg_catalog.boolean;
  v_host_player_id pg_catalog.uuid;
  v_total_questions pg_catalog.integer;
  v_players pg_catalog.jsonb;
  v_question pg_catalog.jsonb;
  v_my_answer pg_catalog.jsonb;
  v_revealed_answer pg_catalog.jsonb;
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
begin
  if auth.uid() is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.id operator(pg_catalog.=) p_room_id;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_NOT_FOUND';
  end if;

  select player.* into v_actor
  from public.roomroast_players as player
  join public.roomroast_player_identities as identity
    on identity.room_id operator(pg_catalog.=) player.room_id
   and identity.player_id operator(pg_catalog.=) player.id
  where player.room_id operator(pg_catalog.=) v_room.id
    and identity.auth_user_id operator(pg_catalog.=) auth.uid()
    and player.left_at is null
    and not player.is_bot;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_MEMBER';
  end if;

  select exists (
    select 1
    from public.roomroast_room_identities as identity
    where identity.room_id operator(pg_catalog.=) v_room.id
      and identity.host_auth_user_id operator(pg_catalog.=) auth.uid()
  ) into v_is_host;

  select player.id into v_host_player_id
  from public.roomroast_room_identities as room_identity
  join public.roomroast_player_identities as player_identity
    on player_identity.room_id operator(pg_catalog.=) room_identity.room_id
   and player_identity.auth_user_id operator(pg_catalog.=) room_identity.host_auth_user_id
  join public.roomroast_players as player
    on player.room_id operator(pg_catalog.=) player_identity.room_id
   and player.id operator(pg_catalog.=) player_identity.player_id
  where room_identity.room_id operator(pg_catalog.=) v_room.id
    and player.left_at is null
    and not player.is_bot;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_HOST_PLAYER_UNAVAILABLE';
  end if;

  select pg_catalog.count(*)::pg_catalog.integer into v_total_questions
  from public.roomroast_public_questions as question
  where question.room_id operator(pg_catalog.=) v_room.id;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', ranked.id,
        'nickname', ranked.display_name,
        'avatarId', ranked.avatar_id,
        'connectionState', ranked.connection_state,
        'score', ranked.score,
        'streak', ranked.streak,
        'bestStreak', ranked.best_streak,
        'correctCount', ranked.correct_count,
        'totalResponseMs', ranked.total_response_ms,
        'lastGain', ranked.last_gain,
        'lastMessage', ranked.last_message,
        'joinedAt', (extract(epoch from ranked.joined_at) operator(pg_catalog.*) 1000)::pg_catalog.bigint
      ) order by
        ranked.score desc,
        ranked.correct_count desc,
        ranked.total_response_ms,
        ranked.joined_at,
        ranked.id
    ),
    '[]'::pg_catalog.jsonb
  ) into v_players
  from public.roomroast_players as ranked
  where ranked.room_id operator(pg_catalog.=) v_room.id
    and ranked.left_at is null
    and not ranked.is_bot;

  if v_room.phase in ('question', 'reveal', 'leaderboard', 'final') then
    select pg_catalog.jsonb_build_object(
      'questionIndex', question.question_index,
      'prompt', question.prompt,
      'choices', question.choices,
      'timeLimit', question.time_limit_seconds,
      'media', question.public_media
    ) into v_question
    from public.roomroast_public_questions as question
    where question.room_id operator(pg_catalog.=) v_room.id
      and question.question_index operator(pg_catalog.=) v_room.current_question;
  end if;

  select pg_catalog.jsonb_build_object(
    'choiceIndex', answer.choice_index,
    'answeredAt', (extract(epoch from answer.answered_at) operator(pg_catalog.*) 1000)::pg_catalog.bigint,
    'responseMs', answer.response_ms,
    'correct', case when v_room.phase in ('reveal', 'leaderboard', 'final') then answer.is_correct else null end,
    'pointsAwarded', case when v_room.phase in ('reveal', 'leaderboard', 'final') then answer.points_awarded else null end
  ) into v_my_answer
  from public.roomroast_answers as answer
  where answer.room_id operator(pg_catalog.=) v_room.id
    and answer.round_id operator(pg_catalog.=) v_room.round_id
    and answer.question_index operator(pg_catalog.=) v_room.current_question
    and answer.player_id operator(pg_catalog.=) v_actor.id;

  if v_room.phase in ('reveal', 'leaderboard', 'final')
    and v_room.last_finalized_question operator(pg_catalog.=) v_room.current_question
  then
    select pg_catalog.jsonb_build_object(
      'questionIndex', private_question.question_index,
      'correctAnswerIndex', private_question.correct_answer_index,
      'explanation', private_question.private_explanation
    ) into v_revealed_answer
    from public.roomroast_private_questions as private_question
    where private_question.room_id operator(pg_catalog.=) v_room.id
      and private_question.question_index operator(pg_catalog.=) v_room.current_question;
  end if;

  return pg_catalog.jsonb_build_object(
    'room', pg_catalog.jsonb_build_object(
      'code', v_room.code,
      'status', v_room.status,
      'phase', v_room.phase,
      'quizTitle', v_room.quiz_title,
      'currentQuestion', v_room.current_question,
      'totalQuestions', v_total_questions,
      'roundId', v_room.round_id,
      'questionStartedAt', case when v_room.question_started_at is null then null
        else (extract(epoch from v_room.question_started_at) operator(pg_catalog.*) 1000)::pg_catalog.bigint end,
      'answerDeadline', case when v_room.answer_deadline is null then null
        else (extract(epoch from v_room.answer_deadline) operator(pg_catalog.*) 1000)::pg_catalog.bigint end,
      'roundResolvedAt', case when v_room.round_resolved_at is null then null
        else (extract(epoch from v_room.round_resolved_at) operator(pg_catalog.*) 1000)::pg_catalog.bigint end,
      'serverNow', (extract(epoch from v_now) operator(pg_catalog.*) 1000)::pg_catalog.bigint,
      'answerCount', v_room.answer_count,
      'eligiblePlayerCount', v_room.eligible_player_count,
      'hostPlayerId', v_host_player_id,
      'currentPlayerId', v_actor.id,
      'currentPlayerEligible', coalesce((
        select true
        from public.roomroast_round_players as eligible
        where eligible.room_id operator(pg_catalog.=) v_room.id
          and eligible.round_id operator(pg_catalog.=) v_room.round_id
          and eligible.question_index operator(pg_catalog.=) v_room.current_question
          and eligible.player_id operator(pg_catalog.=) v_actor.id
        limit 1
      ), false),
      'isHost', v_is_host,
      'canAdvance', v_is_host and v_room.phase operator(pg_catalog.=) 'reveal',
      'players', v_players,
      'currentQuestionData', v_question,
      'myAnswer', v_my_answer,
      'revealedAnswer', v_revealed_answer
    )
  );
end;
$$;

create or replace function public.roomroast_start_game(
  p_room_code pg_catalog.text,
  p_expected_phase pg_catalog.text
)
returns pg_catalog.jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_auth_user_id pg_catalog.uuid := auth.uid();
  v_code pg_catalog.text := public.roomroast_normalize_room_code(p_room_code);
  v_room public.roomroast_rooms%rowtype;
  v_actor public.roomroast_players%rowtype;
  v_is_host pg_catalog.boolean;
  v_active_player_count pg_catalog.integer;
  v_ready_player_count pg_catalog.integer;
  v_public_question_count pg_catalog.integer;
  v_private_question_count pg_catalog.integer;
  v_time_limit_seconds pg_catalog.integer;
  v_round_id pg_catalog.uuid := pg_catalog.gen_random_uuid();
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_code operator(pg_catalog.!~) '^[A-HJ-NP-Z2-9]{6}$'
    or coalesce(p_expected_phase, '') operator(pg_catalog.<>) 'lobby'
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_START_REQUEST';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code operator(pg_catalog.=) v_code
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_UNAVAILABLE';
  end if;

  select player.* into v_actor
  from public.roomroast_players as player
  join public.roomroast_player_identities as identity
    on identity.room_id operator(pg_catalog.=) player.room_id
   and identity.player_id operator(pg_catalog.=) player.id
  where player.room_id operator(pg_catalog.=) v_room.id
    and identity.auth_user_id operator(pg_catalog.=) v_auth_user_id
    and player.left_at is null
    and not player.is_bot
  for update of player;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_MEMBER';
  end if;

  select exists (
    select 1 from public.roomroast_room_identities as identity
    where identity.room_id operator(pg_catalog.=) v_room.id
      and identity.host_auth_user_id operator(pg_catalog.=) v_auth_user_id
  ) into v_is_host;

  if not v_is_host then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_HOST';
  end if;
  if v_room.status in ('completed', 'closed') or v_room.phase operator(pg_catalog.=) 'final' then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_CLOSED';
  end if;
  if v_room.status operator(pg_catalog.<>) 'open'
    or v_room.phase operator(pg_catalog.<>) 'lobby'
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_STARTED';
  end if;

  select
    pg_catalog.count(*)::pg_catalog.integer,
    (pg_catalog.count(*) filter (where player.ready))::pg_catalog.integer
  into v_active_player_count, v_ready_player_count
  from public.roomroast_players as player
  where player.room_id operator(pg_catalog.=) v_room.id
    and player.left_at is null
    and not player.is_bot;

  if v_active_player_count operator(pg_catalog.<) 2
    or v_ready_player_count operator(pg_catalog.<>) v_active_player_count
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_ENOUGH_PLAYERS';
  end if;

  select pg_catalog.count(*)::pg_catalog.integer into v_public_question_count
  from public.roomroast_public_questions as question
  where question.room_id operator(pg_catalog.=) v_room.id;

  select pg_catalog.count(*)::pg_catalog.integer into v_private_question_count
  from public.roomroast_private_questions as question
  where question.room_id operator(pg_catalog.=) v_room.id;

  select question.time_limit_seconds into v_time_limit_seconds
  from public.roomroast_public_questions as question
  where question.room_id operator(pg_catalog.=) v_room.id
    and question.question_index operator(pg_catalog.=) 0;

  if v_public_question_count operator(pg_catalog.<) 1
    or v_private_question_count operator(pg_catalog.<>) v_public_question_count
    or v_time_limit_seconds is null
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_QUIZ';
  end if;

  update public.roomroast_rooms
  set status = 'in_progress',
      phase = 'question',
      previous_phase = 'lobby',
      current_question = 0,
      round_id = v_round_id,
      question_started_at = v_now,
      answer_deadline = v_now operator(pg_catalog.+) pg_catalog.make_interval(secs => v_time_limit_seconds),
      round_resolved_at = null,
      answer_count = 0,
      eligible_player_count = v_active_player_count,
      updated_at = v_now,
      version = version operator(pg_catalog.+) 1
  where id operator(pg_catalog.=) v_room.id
    and status operator(pg_catalog.=) 'open'
    and phase operator(pg_catalog.=) 'lobby';

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_STARTED';
  end if;

  insert into public.roomroast_round_players (
    room_id, round_id, question_index, player_id, eligible_at
  )
  select player.room_id, v_round_id, 0, player.id, v_now
  from public.roomroast_players as player
  where player.room_id operator(pg_catalog.=) v_room.id
    and player.left_at is null
    and not player.is_bot;

  return public.roomroast_build_game_state(v_room.id);
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_get_game_state(p_room_code pg_catalog.text)
returns pg_catalog.jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_code pg_catalog.text := public.roomroast_normalize_room_code(p_room_code);
  v_room_id pg_catalog.uuid;
  v_phase pg_catalog.text;
  v_round_id pg_catalog.uuid;
begin
  if auth.uid() is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_code operator(pg_catalog.!~) '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_CODE';
  end if;

  select room.id, room.phase, room.round_id into v_room_id, v_phase, v_round_id
  from public.roomroast_rooms as room
  where room.code operator(pg_catalog.=) v_code;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_NOT_FOUND';
  end if;
  if not public.roomroast_is_room_member(v_room_id) then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_MEMBER';
  end if;
  if v_phase operator(pg_catalog.=) 'lobby' or v_round_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_GAME_NOT_STARTED';
  end if;

  perform public.roomroast_resolve_round_if_ready(v_room_id);
  return public.roomroast_build_game_state(v_room_id);
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_submit_answer(
  p_room_code pg_catalog.text,
  p_round_id pg_catalog.uuid,
  p_question_index pg_catalog.integer,
  p_choice_index pg_catalog.integer
)
returns pg_catalog.jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_auth_user_id pg_catalog.uuid := auth.uid();
  v_code pg_catalog.text := public.roomroast_normalize_room_code(p_room_code);
  v_room public.roomroast_rooms%rowtype;
  v_player public.roomroast_players%rowtype;
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
  v_response_ms pg_catalog.integer;
  v_choice_count pg_catalog.integer;
  v_duplicate pg_catalog.boolean;
  v_resolved pg_catalog.boolean;
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_code operator(pg_catalog.!~) '^[A-HJ-NP-Z2-9]{6}$'
    or p_round_id is null
    or p_question_index is null
    or p_question_index operator(pg_catalog.<) 0
    or p_choice_index is null
    or p_choice_index operator(pg_catalog.<) 0
    or p_choice_index operator(pg_catalog.>) 3
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_ANSWER';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code operator(pg_catalog.=) v_code
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_UNAVAILABLE';
  end if;

  select player.* into v_player
  from public.roomroast_players as player
  join public.roomroast_player_identities as identity
    on identity.room_id operator(pg_catalog.=) player.room_id
   and identity.player_id operator(pg_catalog.=) player.id
  where player.room_id operator(pg_catalog.=) v_room.id
    and identity.auth_user_id operator(pg_catalog.=) v_auth_user_id
    and player.left_at is null
    and not player.is_bot
  for update of player;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_MEMBER';
  end if;

  select exists (
    select 1 from public.roomroast_answers as answer
    where answer.room_id operator(pg_catalog.=) v_room.id
      and answer.round_id operator(pg_catalog.=) p_round_id
      and answer.question_index operator(pg_catalog.=) p_question_index
      and answer.player_id operator(pg_catalog.=) v_player.id
  ) into v_duplicate;

  if v_duplicate then
    return pg_catalog.jsonb_build_object(
      'accepted', false,
      'duplicate', true,
      'late', false,
      'roundId', p_round_id,
      'questionIndex', p_question_index,
      'submitted', true
    );
  end if;

  v_resolved := public.roomroast_resolve_round_if_ready(v_room.id);
  select room.* into v_room
  from public.roomroast_rooms as room
  where room.id operator(pg_catalog.=) v_room.id
  for update;

  if v_room.round_id is distinct from p_round_id
    or v_room.current_question operator(pg_catalog.<>) p_question_index
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_STALE_ROUND';
  end if;
  if v_resolved then
    return pg_catalog.jsonb_build_object(
      'accepted', false,
      'duplicate', false,
      'late', true,
      'roundId', p_round_id,
      'questionIndex', p_question_index,
      'submitted', false
    );
  end if;
  if v_room.phase operator(pg_catalog.<>) 'question'
    or v_room.answer_deadline is null
    or v_room.question_started_at is null
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROUND_NOT_ACCEPTING';
  end if;
  if v_now operator(pg_catalog.>=) v_room.answer_deadline then
    return pg_catalog.jsonb_build_object(
      'accepted', false,
      'duplicate', false,
      'late', true,
      'roundId', p_round_id,
      'questionIndex', p_question_index,
      'submitted', false
    );
  end if;
  if not exists (
    select 1 from public.roomroast_round_players as eligible
    where eligible.room_id operator(pg_catalog.=) v_room.id
      and eligible.round_id operator(pg_catalog.=) v_room.round_id
      and eligible.question_index operator(pg_catalog.=) v_room.current_question
      and eligible.player_id operator(pg_catalog.=) v_player.id
  ) then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_ELIGIBLE';
  end if;

  select pg_catalog.jsonb_array_length(question.choices) into v_choice_count
  from public.roomroast_public_questions as question
  where question.room_id operator(pg_catalog.=) v_room.id
    and question.question_index operator(pg_catalog.=) v_room.current_question;

  if v_choice_count is null or p_choice_index operator(pg_catalog.>=) v_choice_count then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_ANSWER';
  end if;

  v_response_ms := greatest(
    0,
    least(
      2147483647,
      pg_catalog.floor(
        extract(epoch from (v_now operator(pg_catalog.-) v_room.question_started_at)) operator(pg_catalog.*) 1000
      )::pg_catalog.integer
    )
  );

  insert into public.roomroast_answers (
    room_id, round_id, player_id, question_index, choice_index, answered_at, response_ms
  ) values (
    v_room.id, v_room.round_id, v_player.id, v_room.current_question, p_choice_index, v_now, v_response_ms
  );

  update public.roomroast_rooms
  set answer_count = (
        select pg_catalog.count(*)::pg_catalog.integer
        from public.roomroast_answers as answer
        where answer.room_id operator(pg_catalog.=) v_room.id
          and answer.round_id operator(pg_catalog.=) v_room.round_id
          and answer.question_index operator(pg_catalog.=) v_room.current_question
      ),
      updated_at = v_now,
      version = version operator(pg_catalog.+) 1
  where id operator(pg_catalog.=) v_room.id;

  perform public.roomroast_resolve_round_if_ready(v_room.id);

  return pg_catalog.jsonb_build_object(
    'accepted', true,
    'duplicate', false,
    'late', false,
    'roundId', v_room.round_id,
    'questionIndex', v_room.current_question,
    'submitted', true
  );
exception
  when sqlstate 'P0001' then raise;
  when unique_violation then
    return pg_catalog.jsonb_build_object(
      'accepted', false,
      'duplicate', true,
      'late', false,
      'roundId', p_round_id,
      'questionIndex', p_question_index,
      'submitted', true
    );
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_advance_game(
  p_room_code pg_catalog.text,
  p_expected_round_id pg_catalog.uuid,
  p_expected_question_index pg_catalog.integer
)
returns pg_catalog.jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_auth_user_id pg_catalog.uuid := auth.uid();
  v_code pg_catalog.text := public.roomroast_normalize_room_code(p_room_code);
  v_room public.roomroast_rooms%rowtype;
  v_player public.roomroast_players%rowtype;
  v_is_host pg_catalog.boolean;
  v_total_questions pg_catalog.integer;
  v_next_question pg_catalog.integer;
  v_time_limit_seconds pg_catalog.integer;
  v_eligible_count pg_catalog.integer;
  v_next_round_id pg_catalog.uuid := pg_catalog.gen_random_uuid();
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
  v_resolved pg_catalog.boolean;
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_code operator(pg_catalog.!~) '^[A-HJ-NP-Z2-9]{6}$'
    or p_expected_round_id is null
    or p_expected_question_index is null
    or p_expected_question_index operator(pg_catalog.<) 0
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_ADVANCE_REQUEST';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code operator(pg_catalog.=) v_code
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_UNAVAILABLE';
  end if;

  select player.* into v_player
  from public.roomroast_players as player
  join public.roomroast_player_identities as identity
    on identity.room_id operator(pg_catalog.=) player.room_id
   and identity.player_id operator(pg_catalog.=) player.id
  where player.room_id operator(pg_catalog.=) v_room.id
    and identity.auth_user_id operator(pg_catalog.=) v_auth_user_id
    and player.left_at is null
    and not player.is_bot
  for update of player;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_MEMBER';
  end if;

  select exists (
    select 1 from public.roomroast_room_identities as identity
    where identity.room_id operator(pg_catalog.=) v_room.id
      and identity.host_auth_user_id operator(pg_catalog.=) v_auth_user_id
  ) into v_is_host;

  if not v_is_host then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_HOST';
  end if;

  v_resolved := public.roomroast_resolve_round_if_ready(v_room.id);
  select room.* into v_room
  from public.roomroast_rooms as room
  where room.id operator(pg_catalog.=) v_room.id
  for update;

  if v_room.status operator(pg_catalog.=) 'completed' or v_room.phase operator(pg_catalog.=) 'final' then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_GAME_COMPLETED';
  end if;
  if v_room.round_id is distinct from p_expected_round_id
    or v_room.current_question operator(pg_catalog.<>) p_expected_question_index
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_STALE_ROUND';
  end if;
  if v_resolved then
    return public.roomroast_build_game_state(v_room.id);
  end if;
  if v_room.phase operator(pg_catalog.<>) 'reveal'
    or v_room.last_finalized_question operator(pg_catalog.<>) v_room.current_question
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROUND_NOT_READY';
  end if;

  select pg_catalog.count(*)::pg_catalog.integer into v_total_questions
  from public.roomroast_public_questions as question
  where question.room_id operator(pg_catalog.=) v_room.id;

  if v_room.current_question operator(pg_catalog.>=) v_total_questions operator(pg_catalog.-) 1 then
    update public.roomroast_rooms
    set status = 'completed',
        phase = 'final',
        previous_phase = 'reveal',
        question_started_at = null,
        answer_deadline = null,
        result_saved = true,
        updated_at = v_now,
        version = version operator(pg_catalog.+) 1
    where id operator(pg_catalog.=) v_room.id
      and phase operator(pg_catalog.=) 'reveal'
      and round_id operator(pg_catalog.=) p_expected_round_id;

    if not found then
      raise exception using errcode = 'P0001', message = 'ROOMROAST_STALE_ROUND';
    end if;

    return public.roomroast_build_game_state(v_room.id);
  end if;

  v_next_question := v_room.current_question operator(pg_catalog.+) 1;
  select question.time_limit_seconds into v_time_limit_seconds
  from public.roomroast_public_questions as question
  where question.room_id operator(pg_catalog.=) v_room.id
    and question.question_index operator(pg_catalog.=) v_next_question;

  if v_time_limit_seconds is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_QUIZ';
  end if;

  select pg_catalog.count(*)::pg_catalog.integer into v_eligible_count
  from public.roomroast_players as player
  where player.room_id operator(pg_catalog.=) v_room.id
    and player.left_at is null
    and not player.is_bot;

  update public.roomroast_players
  set last_gain = 0
  where room_id operator(pg_catalog.=) v_room.id
    and left_at is null;

  update public.roomroast_rooms
  set phase = 'question',
      previous_phase = 'reveal',
      current_question = v_next_question,
      round_id = v_next_round_id,
      question_started_at = v_now,
      answer_deadline = v_now operator(pg_catalog.+) pg_catalog.make_interval(secs => v_time_limit_seconds),
      round_resolved_at = null,
      answer_count = 0,
      eligible_player_count = v_eligible_count,
      updated_at = v_now,
      version = version operator(pg_catalog.+) 1
  where id operator(pg_catalog.=) v_room.id
    and phase operator(pg_catalog.=) 'reveal'
    and round_id operator(pg_catalog.=) p_expected_round_id;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_STALE_ROUND';
  end if;

  insert into public.roomroast_round_players (
    room_id, round_id, question_index, player_id, eligible_at
  )
  select player.room_id, v_next_round_id, v_next_question, player.id, v_now
  from public.roomroast_players as player
  where player.room_id operator(pg_catalog.=) v_room.id
    and player.left_at is null
    and not player.is_bot;

  return public.roomroast_build_game_state(v_room.id);
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

-- Expand the existing invalidation trigger rather than publishing protected
-- gameplay tables. Clients still receive only room_code/revision/timestamp and
-- must refetch the safe projection.
create or replace function public.roomroast_invalidate_lobby_from_room()
returns pg_catalog.trigger
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
begin
  if tg_op operator(pg_catalog.=) 'UPDATE'
    and old.status is not distinct from new.status
    and old.phase is not distinct from new.phase
    and old.settings is not distinct from new.settings
    and old.current_question is not distinct from new.current_question
    and old.round_id is not distinct from new.round_id
    and old.question_started_at is not distinct from new.question_started_at
    and old.answer_deadline is not distinct from new.answer_deadline
    and old.round_resolved_at is not distinct from new.round_resolved_at
    and old.answer_count is not distinct from new.answer_count
    and old.eligible_player_count is not distinct from new.eligible_player_count
    and old.last_finalized_question is not distinct from new.last_finalized_question
    and old.result_saved is not distinct from new.result_saved
    and old.version is not distinct from new.version
  then
    return null;
  end if;

  insert into public.roomroast_lobby_invalidations (room_code, revision, invalidated_at)
  values (new.code, 1, pg_catalog.now())
  on conflict (room_code) do update
  set revision = public.roomroast_lobby_invalidations.revision operator(pg_catalog.+) 1,
      invalidated_at = excluded.invalidated_at;
  return null;
end;
$$;

drop trigger roomroast_rooms_lobby_invalidation on public.roomroast_rooms;
create trigger roomroast_rooms_lobby_invalidation
after insert or update of
  status,
  phase,
  settings,
  current_question,
  round_id,
  question_started_at,
  answer_deadline,
  round_resolved_at,
  answer_count,
  eligible_player_count,
  last_finalized_question,
  result_saved,
  version
on public.roomroast_rooms
for each row
execute function public.roomroast_invalidate_lobby_from_room();

create or replace function public.roomroast_invalidate_lobby_from_player()
returns pg_catalog.trigger
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_room_id pg_catalog.uuid;
  v_room_code pg_catalog.text;
begin
  if tg_op operator(pg_catalog.=) 'UPDATE'
    and old.display_name is not distinct from new.display_name
    and old.avatar_id is not distinct from new.avatar_id
    and old.connection_state is not distinct from new.connection_state
    and old.last_seen_at is not distinct from new.last_seen_at
    and old.left_at is not distinct from new.left_at
    and old.joined_at is not distinct from new.joined_at
    and old.score is not distinct from new.score
    and old.streak is not distinct from new.streak
    and old.best_streak is not distinct from new.best_streak
    and old.correct_count is not distinct from new.correct_count
    and old.total_response_ms is not distinct from new.total_response_ms
    and old.last_gain is not distinct from new.last_gain
    and old.last_message is not distinct from new.last_message
  then
    return null;
  end if;

  v_room_id := case when tg_op operator(pg_catalog.=) 'DELETE' then old.room_id else new.room_id end;
  select room.code into v_room_code
  from public.roomroast_rooms as room
  where room.id operator(pg_catalog.=) v_room_id;
  if not found then return null; end if;

  insert into public.roomroast_lobby_invalidations (room_code, revision, invalidated_at)
  values (v_room_code, 1, pg_catalog.now())
  on conflict (room_code) do update
  set revision = public.roomroast_lobby_invalidations.revision operator(pg_catalog.+) 1,
      invalidated_at = excluded.invalidated_at;
  return null;
end;
$$;

drop trigger roomroast_players_lobby_invalidation on public.roomroast_players;
create trigger roomroast_players_lobby_invalidation
after insert or delete or update of
  display_name,
  avatar_id,
  connection_state,
  last_seen_at,
  left_at,
  joined_at,
  score,
  streak,
  best_streak,
  correct_count,
  total_response_ms,
  last_gain,
  last_message
on public.roomroast_players
for each row
execute function public.roomroast_invalidate_lobby_from_player();

revoke all on function public.roomroast_resolve_round_if_ready(pg_catalog.uuid) from public;
revoke all on function public.roomroast_resolve_round_if_ready(pg_catalog.uuid) from anon;
revoke all on function public.roomroast_resolve_round_if_ready(pg_catalog.uuid) from authenticated;
revoke all on function public.roomroast_build_game_state(pg_catalog.uuid) from public;
revoke all on function public.roomroast_build_game_state(pg_catalog.uuid) from anon;
revoke all on function public.roomroast_build_game_state(pg_catalog.uuid) from authenticated;
revoke all on function public.roomroast_get_game_state(pg_catalog.text) from public;
revoke all on function public.roomroast_get_game_state(pg_catalog.text) from anon;
revoke all on function public.roomroast_submit_answer(pg_catalog.text, pg_catalog.uuid, pg_catalog.integer, pg_catalog.integer) from public;
revoke all on function public.roomroast_submit_answer(pg_catalog.text, pg_catalog.uuid, pg_catalog.integer, pg_catalog.integer) from anon;
revoke all on function public.roomroast_advance_game(pg_catalog.text, pg_catalog.uuid, pg_catalog.integer) from public;
revoke all on function public.roomroast_advance_game(pg_catalog.text, pg_catalog.uuid, pg_catalog.integer) from anon;
revoke all on function public.roomroast_start_game(pg_catalog.text, pg_catalog.text) from public;
revoke all on function public.roomroast_start_game(pg_catalog.text, pg_catalog.text) from anon;

grant execute on function public.roomroast_get_game_state(pg_catalog.text) to authenticated;
grant execute on function public.roomroast_submit_answer(pg_catalog.text, pg_catalog.uuid, pg_catalog.integer, pg_catalog.integer) to authenticated;
grant execute on function public.roomroast_advance_game(pg_catalog.text, pg_catalog.uuid, pg_catalog.integer) to authenticated;
grant execute on function public.roomroast_start_game(pg_catalog.text, pg_catalog.text) to authenticated;

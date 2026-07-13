-- RoomRoast room lifecycle RPCs (review draft only).
-- Requires 20260712160000_roomroast_multiplayer_foundations.sql.
-- This migration does not reference or modify any legacy table.

create function public.roomroast_normalize_room_code(p_code text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select upper(pg_catalog.regexp_replace(coalesce(p_code, ''), '[[:space:]-]', '', 'g'));
$$;

create function public.roomroast_generate_room_code()
returns text
language plpgsql
volatile
set search_path = pg_catalog
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := pg_catalog.uuid_send(pg_catalog.gen_random_uuid());
  v_code text := '';
  v_index integer;
begin
  for v_index in 0..5 loop
    v_code := v_code || pg_catalog.substr(
      v_alphabet,
      (pg_catalog.get_byte(v_bytes, v_index) % 32) + 1,
      1
    );
  end loop;
  return v_code;
end;
$$;

create function public.roomroast_validate_room_settings(p_settings jsonb)
returns boolean
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  v_time_limit integer;
  v_max_players integer;
  v_bot_count integer;
begin
  if p_settings is null or pg_catalog.jsonb_typeof(p_settings) <> 'object' then
    return false;
  end if;

  if not (p_settings ?& array[
    'quizId', 'theme', 'timePerQuestion', 'maxPlayers', 'mode',
    'roastIntensity', 'roastGuard', 'showCorrectAnswer', 'allowLateJoin', 'botOption'
  ]) then
    return false;
  end if;

  if (p_settings - array[
    'quizId', 'theme', 'timePerQuestion', 'maxPlayers', 'mode',
    'roastIntensity', 'roastGuard', 'showCorrectAnswer', 'allowLateJoin', 'botOption'
  ]) <> '{}'::jsonb then
    return false;
  end if;

  if pg_catalog.jsonb_typeof(p_settings->'quizId') <> 'string'
    or pg_catalog.jsonb_typeof(p_settings->'theme') <> 'string'
    or pg_catalog.jsonb_typeof(p_settings->'mode') <> 'string'
    or pg_catalog.jsonb_typeof(p_settings->'roastIntensity') <> 'string'
    or pg_catalog.jsonb_typeof(p_settings->'showCorrectAnswer') <> 'string'
    or pg_catalog.char_length(pg_catalog.btrim(p_settings->>'quizId')) not between 1 and 120
    or p_settings->>'theme' not in ('inferno', 'void-pulse', 'frost-byte', 'acid-lab', 'royal-chaos')
    or p_settings->>'mode' not in ('classic', 'speed', 'comeback', 'friendly', 'wild', 'teams', 'survival', 'guard', 'chaos')
    or p_settings->>'roastIntensity' not in ('mild', 'medium', 'spicy')
    or p_settings->>'showCorrectAnswer' not in ('immediate', 'after-all')
    or pg_catalog.jsonb_typeof(p_settings->'roastGuard') <> 'boolean'
    or pg_catalog.jsonb_typeof(p_settings->'allowLateJoin') <> 'boolean'
    or pg_catalog.jsonb_typeof(p_settings->'timePerQuestion') <> 'number'
    or pg_catalog.jsonb_typeof(p_settings->'maxPlayers') <> 'number'
    or p_settings->>'timePerQuestion' !~ '^[0-9]+$'
    or p_settings->>'maxPlayers' !~ '^[0-9]+$'
  then
    return false;
  end if;

  begin
    v_time_limit := (p_settings->>'timePerQuestion')::integer;
    v_max_players := (p_settings->>'maxPlayers')::integer;
  exception when others then
    return false;
  end;

  if v_time_limit not between 1 and 300 or v_max_players not between 2 and 20 then
    return false;
  end if;

  if pg_catalog.jsonb_typeof(p_settings->'botOption') = 'string' then
    return p_settings->>'botOption' = 'auto';
  end if;

  if pg_catalog.jsonb_typeof(p_settings->'botOption') <> 'number' then
    return false;
  end if;

  if p_settings->>'botOption' !~ '^[0-9]+$' then
    return false;
  end if;

  begin
    v_bot_count := (p_settings->>'botOption')::integer;
  exception when others then
    return false;
  end;

  return v_bot_count between 0 and 3;
end;
$$;

create function public.roomroast_validate_question_snapshots(
  p_public_questions jsonb,
  p_private_questions jsonb
)
returns boolean
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  v_count integer;
  v_index integer;
  v_public jsonb;
  v_private jsonb;
  v_time_limit integer;
  v_correct_index integer;
begin
  if p_public_questions is null
    or p_private_questions is null
    or pg_catalog.jsonb_typeof(p_public_questions) <> 'array'
    or pg_catalog.jsonb_typeof(p_private_questions) <> 'array'
  then
    return false;
  end if;

  v_count := pg_catalog.jsonb_array_length(p_public_questions);
  if v_count not between 1 and 100
    or pg_catalog.jsonb_array_length(p_private_questions) <> v_count
  then
    return false;
  end if;

  for v_index in 0..(v_count - 1) loop
    v_public := p_public_questions->v_index;
    v_private := p_private_questions->v_index;

    if pg_catalog.jsonb_typeof(v_public) <> 'object'
      or pg_catalog.jsonb_typeof(v_private) <> 'object'
      or not (v_public ?& array['questionIndex', 'prompt', 'choices', 'timeLimit', 'media'])
      or not (v_private ?& array['questionIndex', 'correctAnswerIndex', 'explanation', 'scoringMetadata'])
      or (v_public - array['questionIndex', 'prompt', 'choices', 'timeLimit', 'media']) <> '{}'::jsonb
      or (v_private - array['questionIndex', 'correctAnswerIndex', 'explanation', 'scoringMetadata']) <> '{}'::jsonb
    then
      return false;
    end if;

    begin
      if v_public->>'questionIndex' !~ '^[0-9]+$'
        or v_private->>'questionIndex' !~ '^[0-9]+$'
        or v_public->>'timeLimit' !~ '^[0-9]+$'
        or v_private->>'correctAnswerIndex' !~ '^[0-9]+$'
      then
        return false;
      end if;
      if (v_public->>'questionIndex')::integer <> v_index
        or (v_private->>'questionIndex')::integer <> v_index
      then
        return false;
      end if;
      v_time_limit := (v_public->>'timeLimit')::integer;
      v_correct_index := (v_private->>'correctAnswerIndex')::integer;
    exception when others then
      return false;
    end;

    if pg_catalog.jsonb_typeof(v_public->'questionIndex') <> 'number'
      or pg_catalog.jsonb_typeof(v_private->'questionIndex') <> 'number'
      or pg_catalog.jsonb_typeof(v_public->'prompt') <> 'string'
      or pg_catalog.char_length(pg_catalog.btrim(v_public->>'prompt')) not between 1 and 500
      or pg_catalog.jsonb_typeof(v_public->'choices') <> 'array'
      or pg_catalog.jsonb_array_length(v_public->'choices') <> 4
      or pg_catalog.jsonb_typeof(v_public->'timeLimit') <> 'number'
      or v_time_limit not between 1 and 300
      or pg_catalog.jsonb_typeof(v_private->'correctAnswerIndex') <> 'number'
      or v_correct_index not between 0 and 3
      or pg_catalog.jsonb_typeof(v_private->'scoringMetadata') <> 'object'
      or pg_catalog.pg_column_size(v_private->'scoringMetadata') > 8192
      or (
        pg_catalog.jsonb_typeof(v_public->'media') not in ('object', 'null')
      )
      or (
        pg_catalog.jsonb_typeof(v_private->'explanation') not in ('string', 'null')
      )
      or (
        pg_catalog.jsonb_typeof(v_private->'explanation') = 'string'
        and pg_catalog.char_length(v_private->>'explanation') > 2000
      )
      or exists (
        select 1
        from pg_catalog.jsonb_array_elements(v_public->'choices') as choice(value)
        where pg_catalog.jsonb_typeof(choice.value) <> 'string'
          or pg_catalog.char_length(pg_catalog.btrim(choice.value #>> '{}')) not between 1 and 200
      )
    then
      return false;
    end if;

    if pg_catalog.jsonb_typeof(v_public->'media') = 'object' then
      if not ((v_public->'media') ?& array['kind', 'url'])
        or ((v_public->'media') - array['kind', 'url', 'alt']) <> '{}'::jsonb
        or (v_public->'media'->>'kind') not in ('image', 'audio', 'video')
        or pg_catalog.jsonb_typeof(v_public->'media'->'url') <> 'string'
        or pg_catalog.char_length(v_public->'media'->>'url') not between 1 and 2048
        or v_public->'media'->>'url' !~ '^(https://|/)'
        or (
          (v_public->'media') ? 'alt'
          and pg_catalog.jsonb_typeof(v_public->'media'->'alt') <> 'string'
        )
        or pg_catalog.char_length(coalesce(v_public->'media'->>'alt', '')) > 500
      then
        return false;
      end if;
    end if;
  end loop;

  return true;
end;
$$;

create function public.roomroast_build_participant_session(p_room_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  v_room public.roomroast_rooms%rowtype;
  v_actor public.roomroast_players%rowtype;
  v_actor_identity public.roomroast_player_identities%rowtype;
  v_players jsonb;
  v_public_question jsonb;
  v_my_answer jsonb;
  v_is_host boolean;
begin
  if auth.uid() is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.id = p_room_id;

  if not found then
    return null;
  end if;

  select exists (
    select 1
    from public.roomroast_room_identities as identity
    where identity.room_id = v_room.id
      and identity.host_auth_user_id = auth.uid()
  ) into v_is_host;

  select player.* into v_actor
  from public.roomroast_players as player
  join public.roomroast_player_identities as identity
    on identity.room_id = player.room_id
   and identity.player_id = player.id
  where player.room_id = v_room.id
    and identity.auth_user_id = auth.uid()
    and player.left_at is null
    and not player.is_bot;

  if v_actor.id is not null then
    select identity.* into v_actor_identity
    from public.roomroast_player_identities as identity
    where identity.room_id = v_room.id
      and identity.player_id = v_actor.id;
  end if;

  if not v_is_host and v_actor.id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_MEMBER';
  end if;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', player.id,
        'nickname', player.display_name,
        'avatarId', player.avatar_id,
        'bot', player.is_bot,
        'ready', player.ready,
        'score', player.score,
        'streak', player.streak,
        'bestStreak', player.best_streak,
        'correctCount', player.correct_count,
        'totalResponseMs', player.total_response_ms,
        'lastGain', player.last_gain,
        'lastMessage', player.last_message,
        'joinedAt', (extract(epoch from player.joined_at) * 1000)::bigint
      ) order by player.joined_at, player.id
    ),
    '[]'::jsonb
  ) into v_players
  from public.roomroast_players as player
  where player.room_id = v_room.id
    and player.left_at is null;

  if v_room.phase in ('question', 'paused', 'reveal', 'leaderboard', 'final') then
    select pg_catalog.jsonb_build_object(
      'roomId', question.room_id,
      'questionIndex', question.question_index,
      'prompt', question.prompt,
      'choices', question.choices,
      'timeLimit', question.time_limit_seconds,
      'media', question.public_media
    ) into v_public_question
    from public.roomroast_public_questions as question
    where question.room_id = v_room.id
      and question.question_index = v_room.current_question;
  end if;

  if v_actor.id is not null then
    select pg_catalog.jsonb_build_object(
      'choiceIndex', answer.choice_index,
      'answeredAt', (extract(epoch from answer.answered_at) * 1000)::bigint,
      'responseMs', answer.response_ms
    ) into v_my_answer
    from public.roomroast_answers as answer
    where answer.room_id = v_room.id
      and answer.question_index = v_room.current_question
      and answer.player_id = v_actor.id;
  end if;

  return pg_catalog.jsonb_build_object(
    'transport', 'supabase',
    'actor', pg_catalog.jsonb_build_object(
      'authUserId', auth.uid(),
      'clientSessionId', v_actor_identity.client_session_id,
      'playerId', v_actor.id,
      'isHost', v_is_host
    ),
    'room', pg_catalog.jsonb_build_object(
      'code', v_room.code,
      'createdAt', (extract(epoch from v_room.created_at) * 1000)::bigint,
      'updatedAt', (extract(epoch from v_room.updated_at) * 1000)::bigint,
      'quizId', v_room.quiz_id,
      'quizTitle', v_room.quiz_title,
      'phase', v_room.phase,
      'settings', v_room.settings,
      'players', v_players,
      'currentQuestion', v_room.current_question,
      'questionStartedAt', case
        when v_room.question_started_at is null then null
        else (extract(epoch from v_room.question_started_at) * 1000)::bigint
      end,
      'pausedRemainingMs', v_room.paused_remaining_ms,
      'resultSaved', v_room.result_saved,
      'answerCount', v_room.answer_count,
      'myAnswer', v_my_answer,
      'currentQuestionData', v_public_question,
      'revealedAnswer', null
    )
  );
end;
$$;

create function public.roomroast_create_room(
  p_request_id uuid,
  p_settings jsonb,
  p_quiz_id text,
  p_quiz_title text,
  p_public_questions jsonb,
  p_private_questions jsonb,
  p_host_client_session_id text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_auth_user_id uuid := auth.uid();
  v_existing_room_id uuid;
  v_room_id uuid;
  v_host_player_id uuid;
  v_room_code text;
  v_attempt integer := 0;
  v_question_count integer;
  v_index integer;
  v_public jsonb;
  v_private jsonb;
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if p_request_id is null
    or pg_catalog.char_length(coalesce(p_host_client_session_id, '')) not between 8 and 200
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_CREATE_REQUEST';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_auth_user_id::text || ':' || p_request_id::text, 0)
  );

  select identity.room_id into v_existing_room_id
  from public.roomroast_room_identities as identity
  where identity.host_auth_user_id = v_auth_user_id
    and identity.create_request_id = p_request_id;

  if found then
    return public.roomroast_build_participant_session(v_existing_room_id);
  end if;

  if not public.roomroast_validate_room_settings(p_settings)
    or p_settings->>'quizId' <> pg_catalog.btrim(coalesce(p_quiz_id, ''))
    or pg_catalog.char_length(pg_catalog.btrim(coalesce(p_quiz_id, ''))) not between 1 and 120
    or pg_catalog.char_length(pg_catalog.btrim(coalesce(p_quiz_title, ''))) not between 1 and 160
    or not public.roomroast_validate_question_snapshots(p_public_questions, p_private_questions)
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_QUIZ';
  end if;

  loop
    v_attempt := v_attempt + 1;
    if v_attempt > 32 then
      raise exception using errcode = 'P0001', message = 'ROOMROAST_CODE_GENERATION_FAILED';
    end if;
    v_room_code := public.roomroast_generate_room_code();

    begin
      insert into public.roomroast_rooms (
        code,
        quiz_id,
        quiz_title,
        settings
      ) values (
        v_room_code,
        pg_catalog.btrim(p_quiz_id),
        pg_catalog.btrim(p_quiz_title),
        p_settings
      ) returning id into v_room_id;
      exit;
    exception when unique_violation then
      -- A room-code collision is retried; request idempotency is serialized by
      -- the transaction advisory lock above.
    end;
  end loop;

  insert into public.roomroast_room_identities (
    room_id,
    host_auth_user_id,
    create_request_id,
    host_client_session_id
  ) values (
    v_room_id,
    v_auth_user_id,
    p_request_id,
    p_host_client_session_id
  );

  v_question_count := pg_catalog.jsonb_array_length(p_public_questions);
  for v_index in 0..(v_question_count - 1) loop
    v_public := p_public_questions->v_index;
    v_private := p_private_questions->v_index;

    insert into public.roomroast_public_questions (
      room_id,
      question_index,
      prompt,
      choices,
      time_limit_seconds,
      public_media
    ) values (
      v_room_id,
      v_index,
      pg_catalog.btrim(v_public->>'prompt'),
      v_public->'choices',
      (v_public->>'timeLimit')::integer,
      v_public->'media'
    );

    insert into public.roomroast_private_questions (
      room_id,
      question_index,
      correct_answer_index,
      private_explanation,
      scoring_metadata
    ) values (
      v_room_id,
      v_index,
      (v_private->>'correctAnswerIndex')::integer,
      v_private->>'explanation',
      v_private->'scoringMetadata'
    );
  end loop;

  insert into public.roomroast_players (
    room_id,
    display_name,
    avatar_id,
    is_bot,
    ready
  ) values (
    v_room_id,
    -- The existing host flow has no display-name/avatar controls. These
    -- server-owned defaults preserve that contract without accepting identity,
    -- score, phase, or timestamp authority from the caller.
    'Host',
    'blaze',
    false,
    true
  ) returning id into v_host_player_id;

  insert into public.roomroast_player_identities (
    player_id,
    room_id,
    auth_user_id,
    client_session_id
  ) values (
    v_host_player_id,
    v_room_id,
    v_auth_user_id,
    p_host_client_session_id
  );

  return public.roomroast_build_participant_session(v_room_id);
end;
$$;

create function public.roomroast_lookup_room(p_room_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  v_code text := public.roomroast_normalize_room_code(p_room_code);
  v_room public.roomroast_rooms%rowtype;
  v_player_count integer;
  v_max_players integer;
  v_allow_late_join boolean;
  v_joinable boolean;
  v_join_status text;
begin
  if auth.uid() is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_CODE';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code = v_code;

  if not found then
    return null;
  end if;

  select pg_catalog.count(*)::integer into v_player_count
  from public.roomroast_players as player
  where player.room_id = v_room.id
    and player.left_at is null;

  v_max_players := (v_room.settings->>'maxPlayers')::integer;
  v_allow_late_join := (v_room.settings->>'allowLateJoin')::boolean;
  v_join_status := case
    when v_room.status in ('completed', 'closed') or v_room.phase = 'final' then 'closed'
    when v_player_count >= v_max_players then 'full'
    when v_room.phase <> 'lobby' and not v_allow_late_join then 'started'
    else 'joinable'
  end;
  v_joinable := v_join_status = 'joinable';

  return pg_catalog.jsonb_build_object(
    'code', v_room.code,
    'status', v_room.status,
    'phase', v_room.phase,
    'joinable', v_joinable,
    'joinStatus', v_join_status,
    'playerCount', v_player_count,
    'maxPlayers', v_max_players
  );
end;
$$;

create function public.roomroast_join_room(
  p_room_code text,
  p_client_session_id text,
  p_display_name text,
  p_avatar_id text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_auth_user_id uuid := auth.uid();
  v_code text := public.roomroast_normalize_room_code(p_room_code);
  v_name text := pg_catalog.btrim(coalesce(p_display_name, ''));
  v_room public.roomroast_rooms%rowtype;
  v_existing_player public.roomroast_players%rowtype;
  v_new_player_id uuid;
  v_player_count integer;
  v_max_players integer;
  v_allow_late_join boolean;
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$'
    or pg_catalog.char_length(coalesce(p_client_session_id, '')) not between 8 and 200
    or pg_catalog.char_length(v_name) not between 2 and 18
    or v_name ~ '[[:cntrl:]]'
    or p_avatar_id is null
    or p_avatar_id not in ('blaze', 'brain', 'bot', 'frog', 'ghost', 'rocket', 'tiger', 'alien')
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_JOIN_REQUEST';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code = v_code
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_UNAVAILABLE';
  end if;

  select player.* into v_existing_player
  from public.roomroast_players as player
  join public.roomroast_player_identities as identity
    on identity.room_id = player.room_id
   and identity.player_id = player.id
  where player.room_id = v_room.id
    and identity.auth_user_id = v_auth_user_id
    and not player.is_bot;

  if v_existing_player.id is not null and v_existing_player.left_at is null then
    if exists (
      select 1
      from public.roomroast_player_identities as identity
      where identity.room_id = v_room.id
        and identity.client_session_id = p_client_session_id
        and identity.player_id <> v_existing_player.id
    ) then
      raise exception using errcode = 'P0001', message = 'ROOMROAST_SESSION_CONFLICT';
    end if;

    update public.roomroast_player_identities
    set client_session_id = p_client_session_id
    where room_id = v_room.id
      and player_id = v_existing_player.id;

    update public.roomroast_players
    set connection_state = 'connected',
        last_seen_at = pg_catalog.now(),
        left_at = v_existing_player.left_at
    where room_id = v_room.id
      and id = v_existing_player.id;

    update public.roomroast_room_identities
    set host_client_session_id = p_client_session_id
    where room_id = v_room.id
      and host_auth_user_id = v_auth_user_id;

    return public.roomroast_build_participant_session(v_room.id);
  end if;

  if v_room.status in ('completed', 'closed') or v_room.phase = 'final' then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_CLOSED';
  end if;

  v_allow_late_join := (v_room.settings->>'allowLateJoin')::boolean;
  if v_room.phase <> 'lobby' and not v_allow_late_join then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_STARTED';
  end if;

  select pg_catalog.count(*)::integer into v_player_count
  from public.roomroast_players as player
  where player.room_id = v_room.id
    and player.left_at is null;
  v_max_players := (v_room.settings->>'maxPlayers')::integer;

  if v_player_count >= v_max_players then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_FULL';
  end if;

  if exists (
    select 1
    from public.roomroast_players as player
    where player.room_id = v_room.id
      and player.left_at is null
      and (v_existing_player.id is null or player.id <> v_existing_player.id)
      and pg_catalog.lower(pg_catalog.btrim(player.display_name)) = pg_catalog.lower(v_name)
  ) then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NICKNAME_TAKEN';
  end if;

  if exists (
    select 1
    from public.roomroast_player_identities as identity
    where identity.room_id = v_room.id
      and identity.client_session_id = p_client_session_id
      and (v_existing_player.id is null or identity.player_id <> v_existing_player.id)
  ) then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_SESSION_CONFLICT';
  end if;

  if v_existing_player.id is not null then
    update public.roomroast_players
    set display_name = v_name,
        avatar_id = p_avatar_id,
        connection_state = 'connected',
        last_seen_at = pg_catalog.now(),
        left_at = null
    where room_id = v_room.id
      and id = v_existing_player.id;

    update public.roomroast_player_identities
    set client_session_id = p_client_session_id
    where room_id = v_room.id
      and player_id = v_existing_player.id;

    return public.roomroast_build_participant_session(v_room.id);
  end if;

  insert into public.roomroast_players (
    room_id,
    display_name,
    avatar_id,
    is_bot,
    ready
  ) values (
    v_room.id,
    v_name,
    p_avatar_id,
    false,
    true
  ) returning id into v_new_player_id;

  insert into public.roomroast_player_identities (
    player_id,
    room_id,
    auth_user_id,
    client_session_id
  ) values (
    v_new_player_id,
    v_room.id,
    v_auth_user_id,
    p_client_session_id
  );

  return public.roomroast_build_participant_session(v_room.id);
end;
$$;

create function public.roomroast_reconnect_player(
  p_room_code text,
  p_client_session_id text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_auth_user_id uuid := auth.uid();
  v_code text := public.roomroast_normalize_room_code(p_room_code);
  v_room public.roomroast_rooms%rowtype;
  v_player public.roomroast_players%rowtype;
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$'
    or pg_catalog.char_length(coalesce(p_client_session_id, '')) not between 8 and 200
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_RECONNECT_REQUEST';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code = v_code
  for update;

  if not found then
    return null;
  end if;

  select player.* into v_player
  from public.roomroast_players as player
  join public.roomroast_player_identities as identity
    on identity.room_id = player.room_id
   and identity.player_id = player.id
  where player.room_id = v_room.id
    and identity.auth_user_id = v_auth_user_id
    and player.left_at is null
    and not player.is_bot
  for update;

  if not found then
    return null;
  end if;

  if exists (
    select 1
    from public.roomroast_player_identities as identity
    where identity.room_id = v_room.id
      and identity.client_session_id = p_client_session_id
      and identity.player_id <> v_player.id
  ) then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_SESSION_CONFLICT';
  end if;

  update public.roomroast_player_identities
  set client_session_id = p_client_session_id
  where room_id = v_room.id
    and player_id = v_player.id;

  update public.roomroast_players
  set connection_state = 'connected',
      last_seen_at = pg_catalog.now()
  where room_id = v_room.id
    and id = v_player.id;

  if exists (
    select 1
    from public.roomroast_room_identities as identity
    where identity.room_id = v_room.id
      and identity.host_auth_user_id = v_auth_user_id
  ) then
    update public.roomroast_room_identities
    set host_client_session_id = p_client_session_id
    where room_id = v_room.id;

    update public.roomroast_rooms
    set host_connection_state = 'connected',
        host_last_seen_at = pg_catalog.now(),
        updated_at = pg_catalog.now(),
        version = version + 1
    where id = v_room.id;
  end if;

  return public.roomroast_build_participant_session(v_room.id);
end;
$$;

revoke all on function public.roomroast_normalize_room_code(text) from public;
revoke all on function public.roomroast_generate_room_code() from public;
revoke all on function public.roomroast_validate_room_settings(jsonb) from public;
revoke all on function public.roomroast_validate_question_snapshots(jsonb, jsonb) from public;
revoke all on function public.roomroast_build_participant_session(uuid) from public;
revoke all on function public.roomroast_create_room(uuid, jsonb, text, text, jsonb, jsonb, text) from public;
revoke all on function public.roomroast_lookup_room(text) from public;
revoke all on function public.roomroast_join_room(text, text, text, text) from public;
revoke all on function public.roomroast_reconnect_player(text, text) from public;

grant execute on function public.roomroast_create_room(uuid, jsonb, text, text, jsonb, jsonb, text) to authenticated;
grant execute on function public.roomroast_lookup_room(text) to authenticated;
grant execute on function public.roomroast_join_room(text, text, text, text) to authenticated;
grant execute on function public.roomroast_reconnect_player(text, text) to authenticated;

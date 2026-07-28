-- Authenticated, read-only spectators. Spectators have a separate identity
-- mapping and never become room players, answer submitters, hosts, or voice
-- participants.

create table public.roomroast_spectators (
  id pg_catalog.uuid primary key default pg_catalog.gen_random_uuid(),
  room_id pg_catalog.uuid not null references public.roomroast_rooms(id) on delete restrict,
  auth_user_id pg_catalog.uuid not null,
  client_session_id pg_catalog.uuid not null,
  display_name pg_catalog.text not null
    check (pg_catalog.char_length(display_name) between 2 and 18)
    check (display_name !~ '[[:cntrl:]]'),
  connection_state pg_catalog.text not null default 'connected'
    check (connection_state in ('connected', 'disconnected')),
  joined_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  last_seen_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  left_at pg_catalog.timestamptz,
  constraint roomroast_spectators_room_auth_key unique (room_id, auth_user_id),
  constraint roomroast_spectators_room_client_key unique (room_id, client_session_id),
  constraint roomroast_spectators_room_id_id_key unique (room_id, id),
  constraint roomroast_spectators_left_after_join
    check (left_at is null or left_at operator(pg_catalog.>=) joined_at)
);

create unique index roomroast_spectators_active_name_idx
  on public.roomroast_spectators(room_id, pg_catalog.lower(display_name))
  where left_at is null;

create index roomroast_spectators_room_active_idx
  on public.roomroast_spectators(room_id, joined_at, id)
  where left_at is null;

alter table public.roomroast_spectators enable row level security;
revoke all privileges on table public.roomroast_spectators from public;
revoke all privileges on table public.roomroast_spectators from anon;
revoke all privileges on table public.roomroast_spectators from authenticated;

create function public.roomroast_is_active_spectator(
  p_room_id pg_catalog.uuid,
  p_auth_user_id pg_catalog.uuid
)
returns pg_catalog.boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select p_auth_user_id is not null and exists (
    select 1
    from public.roomroast_spectators as spectator
    where spectator.room_id operator(pg_catalog.=) p_room_id
      and spectator.auth_user_id operator(pg_catalog.=) p_auth_user_id
      and spectator.left_at is null
  );
$$;

create function public.roomroast_build_spectator_state(
  p_room_id pg_catalog.uuid,
  p_auth_user_id pg_catalog.uuid
)
returns pg_catalog.jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  v_room public.roomroast_rooms%rowtype;
  v_spectator public.roomroast_spectators%rowtype;
  v_host_player_id pg_catalog.uuid;
  v_total_questions pg_catalog.integer;
  v_spectator_count pg_catalog.integer;
  v_players pg_catalog.jsonb;
  v_question pg_catalog.jsonb;
  v_revealed_answer pg_catalog.jsonb;
  v_activity pg_catalog.jsonb;
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
begin
  select room.* into v_room
  from public.roomroast_rooms as room
  where room.id operator(pg_catalog.=) p_room_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_UNAVAILABLE';
  end if;

  select spectator.* into v_spectator
  from public.roomroast_spectators as spectator
  where spectator.room_id operator(pg_catalog.=) v_room.id
    and spectator.auth_user_id operator(pg_catalog.=) p_auth_user_id
    and spectator.left_at is null;
  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_SPECTATOR';
  end if;

  select player.id into v_host_player_id
  from public.roomroast_room_identities as room_identity
  join public.roomroast_player_identities as player_identity
    on player_identity.room_id operator(pg_catalog.=) room_identity.room_id
   and player_identity.auth_user_id operator(pg_catalog.=) room_identity.host_auth_user_id
  join public.roomroast_players as player
    on player.room_id operator(pg_catalog.=) player_identity.room_id
   and player.id operator(pg_catalog.=) player_identity.player_id
  where room_identity.room_id operator(pg_catalog.=) v_room.id;

  select pg_catalog.count(*)::pg_catalog.integer into v_total_questions
  from public.roomroast_public_questions as question
  where question.room_id operator(pg_catalog.=) v_room.id;

  select pg_catalog.count(*)::pg_catalog.integer into v_spectator_count
  from public.roomroast_spectators as spectator
  where spectator.room_id operator(pg_catalog.=) v_room.id
    and spectator.left_at is null;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', player.id,
        'nickname', player.display_name,
        'avatarId', player.avatar_id,
        'connectionState', player.connection_state,
        'score', player.score,
        'correctCount', player.correct_count,
        'joinedAt', (
          extract(epoch from player.joined_at) operator(pg_catalog.*) 1000
        )::pg_catalog.bigint
      )
      order by
        player.score desc,
        player.correct_count desc,
        player.total_response_ms,
        player.joined_at,
        player.id
    ),
    '[]'::pg_catalog.jsonb
  ) into v_players
  from public.roomroast_players as player
  where player.room_id operator(pg_catalog.=) v_room.id
    and player.left_at is null
    and not player.is_bot;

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

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'eventId', activity.event_id,
        'eventType', activity.event_type,
        'displayName', activity.display_name,
        'serverTimestamp', activity.server_timestamp
      )
      order by activity.server_sequence
    ),
    '[]'::pg_catalog.jsonb
  ) into v_activity
  from (
    select
      event.event_id,
      event.event_type,
      coalesce(player.display_name, event.metadata->>'displayName') as display_name,
      event.server_timestamp,
      event.server_sequence
    from public.roomroast_domain_events as event
    left join public.roomroast_players as player
      on player.room_id operator(pg_catalog.=) event.room_id
     and player.id operator(pg_catalog.=) event.actor_id
    where event.room_id operator(pg_catalog.=) v_room.id
      and event.event_type in (
        'player.joined',
        'player.reconnected',
        'player.disconnected',
        'player.left',
        'game.started',
        'round.started',
        'round.completed',
        'game.completed',
        'reaction.added',
        'spectator.joined',
        'spectator.left'
      )
    order by event.server_sequence desc
    limit 20
  ) as activity;

  return pg_catalog.jsonb_build_object(
    'spectator', pg_catalog.jsonb_build_object(
      'id', v_spectator.id,
      'displayName', v_spectator.display_name,
      'connectionState', v_spectator.connection_state
    ),
    'room', pg_catalog.jsonb_build_object(
      'code', v_room.code,
      'status', v_room.status,
      'phase', v_room.phase,
      'quizTitle', v_room.quiz_title,
      'currentQuestion', v_room.current_question,
      'totalQuestions', v_total_questions,
      'questionStartedAt', case when v_room.question_started_at is null then null
        else (
          extract(epoch from v_room.question_started_at) operator(pg_catalog.*) 1000
        )::pg_catalog.bigint end,
      'answerDeadline', case when v_room.answer_deadline is null then null
        else (
          extract(epoch from v_room.answer_deadline) operator(pg_catalog.*) 1000
        )::pg_catalog.bigint end,
      'roundResolvedAt', case when v_room.round_resolved_at is null then null
        else (
          extract(epoch from v_room.round_resolved_at) operator(pg_catalog.*) 1000
        )::pg_catalog.bigint end,
      'serverNow', (
        extract(epoch from v_now) operator(pg_catalog.*) 1000
      )::pg_catalog.bigint,
      'answerCount', v_room.answer_count,
      'eligiblePlayerCount', v_room.eligible_player_count,
      'hostPlayerId', v_host_player_id,
      'spectatorCount', v_spectator_count,
      'players', v_players,
      'currentQuestionData', v_question,
      'revealedAnswer', v_revealed_answer,
      'activity', v_activity
    )
  );
end;
$$;

create function public.roomroast_join_spectator(
  p_room_code pg_catalog.text,
  p_client_session_id pg_catalog.uuid,
  p_display_name pg_catalog.text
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
  v_display_name pg_catalog.text := pg_catalog.btrim(p_display_name);
  v_room public.roomroast_rooms%rowtype;
  v_spectator public.roomroast_spectators%rowtype;
  v_count pg_catalog.integer;
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_code operator(pg_catalog.!~) '^[A-HJ-NP-Z2-9]{6}$'
    or p_client_session_id is null
    or pg_catalog.char_length(v_display_name) not between 2 and 18
    or v_display_name ~ '[[:cntrl:]]'
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_SPECTATOR_REQUEST';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code operator(pg_catalog.=) v_code
  for update;
  if not found
    or v_room.status operator(pg_catalog.<>) 'in_progress'
    or v_room.phase operator(pg_catalog.=) 'final'
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_SPECTATOR_UNAVAILABLE';
  end if;

  if exists (
    select 1
    from public.roomroast_player_identities as identity
    where identity.room_id operator(pg_catalog.=) v_room.id
      and identity.auth_user_id operator(pg_catalog.=) v_auth_user_id
  ) then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_SPECTATOR_ROLE_CONFLICT';
  end if;

  if exists (
    select 1
    from public.roomroast_players as player
    where player.room_id operator(pg_catalog.=) v_room.id
      and player.left_at is null
      and pg_catalog.lower(player.display_name)
        operator(pg_catalog.=) pg_catalog.lower(v_display_name)
  ) then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_SPECTATOR_NAME_TAKEN';
  end if;

  select spectator.* into v_spectator
  from public.roomroast_spectators as spectator
  where spectator.room_id operator(pg_catalog.=) v_room.id
    and spectator.auth_user_id operator(pg_catalog.=) v_auth_user_id
  for update;

  if found then
    update public.roomroast_spectators
    set client_session_id = p_client_session_id,
        display_name = v_display_name,
        connection_state = 'connected',
        last_seen_at = v_now,
        left_at = null
    where id operator(pg_catalog.=) v_spectator.id;
    return public.roomroast_build_spectator_state(v_room.id, v_auth_user_id);
  end if;

  select pg_catalog.count(*)::pg_catalog.integer into v_count
  from public.roomroast_spectators as spectator
  where spectator.room_id operator(pg_catalog.=) v_room.id
    and spectator.left_at is null;
  if v_count operator(pg_catalog.>=) 100 then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_SPECTATOR_FULL';
  end if;

  insert into public.roomroast_spectators (
    room_id,
    auth_user_id,
    client_session_id,
    display_name,
    connection_state,
    joined_at,
    last_seen_at
  ) values (
    v_room.id,
    v_auth_user_id,
    p_client_session_id,
    v_display_name,
    'connected',
    v_now,
    v_now
  );

  return public.roomroast_build_spectator_state(v_room.id, v_auth_user_id);
exception
  when unique_violation then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_SPECTATOR_NAME_TAKEN';
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_get_spectator_state(p_room_code pg_catalog.text)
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
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_code operator(pg_catalog.!~) '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_CODE';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code operator(pg_catalog.=) v_code;
  if not found or v_room.status not in ('in_progress', 'completed') then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_SPECTATOR_UNAVAILABLE';
  end if;
  if not public.roomroast_is_active_spectator(v_room.id, v_auth_user_id) then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_SPECTATOR';
  end if;

  if v_room.status operator(pg_catalog.=) 'in_progress' then
    perform public.roomroast_resolve_round_if_ready(v_room.id);
  end if;
  return public.roomroast_build_spectator_state(v_room.id, v_auth_user_id);
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_leave_spectator(p_room_code pg_catalog.text)
returns pg_catalog.jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_auth_user_id pg_catalog.uuid := auth.uid();
  v_code pg_catalog.text := public.roomroast_normalize_room_code(p_room_code);
  v_room_id pg_catalog.uuid;
  v_spectator_id pg_catalog.uuid;
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  select room.id into v_room_id
  from public.roomroast_rooms as room
  where room.code operator(pg_catalog.=) v_code;
  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_SPECTATOR_UNAVAILABLE';
  end if;

  update public.roomroast_spectators
  set connection_state = 'disconnected',
      last_seen_at = v_now,
      left_at = v_now
  where room_id operator(pg_catalog.=) v_room_id
    and auth_user_id operator(pg_catalog.=) v_auth_user_id
    and left_at is null
  returning id into v_spectator_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_SPECTATOR';
  end if;

  return pg_catalog.jsonb_build_object(
    'roomCode', v_code,
    'spectatorId', v_spectator_id,
    'leftAt', (
      extract(epoch from v_now) operator(pg_catalog.*) 1000
    )::pg_catalog.bigint
  );
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_update_spectator_connection(
  p_room_code pg_catalog.text,
  p_connection_state pg_catalog.text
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
  v_room_id pg_catalog.uuid;
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if p_connection_state not in ('connected', 'disconnected') then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_SPECTATOR_REQUEST';
  end if;
  select room.id into v_room_id
  from public.roomroast_rooms as room
  where room.code operator(pg_catalog.=) v_code;
  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_SPECTATOR_UNAVAILABLE';
  end if;

  update public.roomroast_spectators
  set connection_state = p_connection_state,
      last_seen_at = v_now
  where room_id operator(pg_catalog.=) v_room_id
    and auth_user_id operator(pg_catalog.=) v_auth_user_id
    and left_at is null;
  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_SPECTATOR';
  end if;

  return public.roomroast_build_spectator_state(v_room_id, v_auth_user_id);
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_record_spectator_event()
returns pg_catalog.trigger
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_round_id pg_catalog.uuid;
begin
  select room.round_id into v_round_id
  from public.roomroast_rooms as room
  where room.id operator(pg_catalog.=) new.room_id;

  if tg_op operator(pg_catalog.=) 'INSERT'
    or (old.left_at is not null and new.left_at is null)
  then
    perform public.roomroast_append_domain_event(
      new.room_id,
      'spectator.joined',
      v_round_id,
      null,
      pg_catalog.gen_random_uuid(),
      null,
      pg_catalog.jsonb_build_object(
        'spectatorId', new.id,
        'displayName', new.display_name,
        'joinedAt', case
          when tg_op operator(pg_catalog.=) 'INSERT' then new.joined_at
          else new.last_seen_at
        end
      )
    );
  elsif old.left_at is null and new.left_at is not null then
    perform public.roomroast_append_domain_event(
      new.room_id,
      'spectator.left',
      v_round_id,
      null,
      pg_catalog.gen_random_uuid(),
      null,
      pg_catalog.jsonb_build_object(
        'spectatorId', new.id,
        'displayName', new.display_name,
        'leftAt', new.left_at
      )
    );
  end if;

  perform public.roomroast_invalidate_voice_room(new.room_id);
  return null;
end;
$$;

create trigger roomroast_spectators_events
after insert or update of left_at, connection_state, display_name
on public.roomroast_spectators
for each row
execute function public.roomroast_record_spectator_event();

create function public.roomroast_can_read_spectator_invalidation(
  p_room_code pg_catalog.text
)
returns pg_catalog.boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.roomroast_rooms as room
    join public.roomroast_spectators as spectator
      on spectator.room_id operator(pg_catalog.=) room.id
    where room.code operator(pg_catalog.=) p_room_code
      and spectator.auth_user_id operator(pg_catalog.=) auth.uid()
      and spectator.left_at is null
  );
$$;

create policy roomroast_lobby_invalidations_spectator_read
  on public.roomroast_lobby_invalidations
  for select
  to authenticated
  using (public.roomroast_can_read_spectator_invalidation(room_code));

revoke all on function public.roomroast_is_active_spectator(
  pg_catalog.uuid,
  pg_catalog.uuid
) from public;
revoke all on function public.roomroast_is_active_spectator(
  pg_catalog.uuid,
  pg_catalog.uuid
) from anon;
revoke all on function public.roomroast_is_active_spectator(
  pg_catalog.uuid,
  pg_catalog.uuid
) from authenticated;
revoke all on function public.roomroast_build_spectator_state(
  pg_catalog.uuid,
  pg_catalog.uuid
) from public;
revoke all on function public.roomroast_build_spectator_state(
  pg_catalog.uuid,
  pg_catalog.uuid
) from anon;
revoke all on function public.roomroast_build_spectator_state(
  pg_catalog.uuid,
  pg_catalog.uuid
) from authenticated;
revoke all on function public.roomroast_record_spectator_event() from public;
revoke all on function public.roomroast_record_spectator_event() from anon;
revoke all on function public.roomroast_record_spectator_event() from authenticated;
revoke all on function public.roomroast_can_read_spectator_invalidation(
  pg_catalog.text
) from public;
revoke all on function public.roomroast_can_read_spectator_invalidation(
  pg_catalog.text
) from anon;
revoke all on function public.roomroast_can_read_spectator_invalidation(
  pg_catalog.text
) from authenticated;

revoke all on function public.roomroast_join_spectator(
  pg_catalog.text,
  pg_catalog.uuid,
  pg_catalog.text
) from public;
revoke all on function public.roomroast_join_spectator(
  pg_catalog.text,
  pg_catalog.uuid,
  pg_catalog.text
) from anon;
revoke all on function public.roomroast_get_spectator_state(pg_catalog.text) from public;
revoke all on function public.roomroast_get_spectator_state(pg_catalog.text) from anon;
revoke all on function public.roomroast_leave_spectator(pg_catalog.text) from public;
revoke all on function public.roomroast_leave_spectator(pg_catalog.text) from anon;
revoke all on function public.roomroast_update_spectator_connection(
  pg_catalog.text,
  pg_catalog.text
) from public;
revoke all on function public.roomroast_update_spectator_connection(
  pg_catalog.text,
  pg_catalog.text
) from anon;

grant execute on function public.roomroast_join_spectator(
  pg_catalog.text,
  pg_catalog.uuid,
  pg_catalog.text
) to authenticated;
grant execute on function public.roomroast_get_spectator_state(pg_catalog.text) to authenticated;
grant execute on function public.roomroast_leave_spectator(pg_catalog.text) to authenticated;
grant execute on function public.roomroast_update_spectator_connection(
  pg_catalog.text,
  pg_catalog.text
) to authenticated;

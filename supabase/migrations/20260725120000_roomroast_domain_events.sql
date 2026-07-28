-- Versioned, server-authored event stream for replay and downstream consumers.
-- Authoritative tables remain the source of truth. Events are written by
-- database triggers in the same transaction as their originating state change.

alter table public.roomroast_rooms
  add column match_id pg_catalog.uuid not null default pg_catalog.gen_random_uuid(),
  add column event_recording_started_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  add constraint roomroast_rooms_match_id_key unique (match_id),
  add constraint roomroast_rooms_id_match_id_key unique (id, match_id);

create table public.roomroast_event_streams (
  room_id pg_catalog.uuid primary key references public.roomroast_rooms(id) on delete restrict,
  match_id pg_catalog.uuid not null,
  last_sequence pg_catalog.bigint not null default 0
    check (last_sequence operator(pg_catalog.>=) 0),
  completed_sequence pg_catalog.bigint
    check (
      completed_sequence is null
      or (
        completed_sequence operator(pg_catalog.>) 0
        and completed_sequence operator(pg_catalog.<=) last_sequence
      )
    ),
  updated_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  constraint roomroast_event_streams_room_match_fk
    foreign key (room_id, match_id)
    references public.roomroast_rooms(id, match_id)
    on delete restrict,
  constraint roomroast_event_streams_match_id_key unique (match_id),
  constraint roomroast_event_streams_room_match_key unique (room_id, match_id)
);

create table public.roomroast_domain_events (
  event_id pg_catalog.uuid primary key default pg_catalog.gen_random_uuid(),
  schema_version pg_catalog.smallint not null default 1
    check (schema_version operator(pg_catalog.=) 1),
  event_type pg_catalog.text not null check (
    event_type in (
      'room.created',
      'player.joined',
      'player.reconnected',
      'player.disconnected',
      'player.left',
      'player.removed',
      'game.started',
      'round.started',
      'question.presented',
      'answer.accepted',
      'answer.rejected',
      'reaction.added',
      'score.changed',
      'round.completed',
      'game.completed',
      'voice.join.requested',
      'voice.joined',
      'voice.left',
      'voice.muted',
      'voice.reconnect.started',
      'voice.reconnect.succeeded',
      'voice.connection.degraded',
      'voice.participant.removed',
      'spectator.joined',
      'spectator.left',
      'achievement.unlocked',
      'experience.awarded',
      'ai.commentary.requested',
      'ai.commentary.produced',
      'ai.commentary.rejected'
    )
  ),
  room_id pg_catalog.uuid not null,
  match_id pg_catalog.uuid not null,
  round_id pg_catalog.uuid,
  server_timestamp pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  server_sequence pg_catalog.bigint not null
    check (server_sequence operator(pg_catalog.>) 0),
  actor_id pg_catalog.uuid,
  correlation_id pg_catalog.uuid not null,
  causation_id pg_catalog.uuid,
  metadata pg_catalog.jsonb not null default '{}'::pg_catalog.jsonb
    check (pg_catalog.jsonb_typeof(metadata) operator(pg_catalog.=) 'object')
    check (pg_catalog.octet_length(metadata::pg_catalog.text) operator(pg_catalog.<=) 65536)
    check (
      not (metadata ?| array[
        'accessToken',
        'access_token',
        'authorization',
        'email',
        'password',
        'refreshToken',
        'refresh_token',
        'sdp',
        'serviceRoleKey',
        'service_role_key',
        'token',
        'turnCredential',
        'turn_credential'
      ])
    ),
  retention_until pg_catalog.timestamptz not null
    default (pg_catalog.clock_timestamp() operator(pg_catalog.+) interval '180 days'),
  constraint roomroast_domain_events_room_match_fk
    foreign key (room_id, match_id)
    references public.roomroast_event_streams(room_id, match_id)
    on delete restrict,
  constraint roomroast_domain_events_actor_fk
    foreign key (room_id, actor_id)
    references public.roomroast_players(room_id, id)
    on delete restrict,
  constraint roomroast_domain_events_room_sequence_key
    unique (room_id, server_sequence),
  constraint roomroast_domain_events_match_sequence_key
    unique (match_id, server_sequence)
);

create index roomroast_domain_events_match_time_idx
  on public.roomroast_domain_events(match_id, server_timestamp, server_sequence);

create index roomroast_domain_events_type_time_idx
  on public.roomroast_domain_events(event_type, server_timestamp desc);

create index roomroast_domain_events_retention_idx
  on public.roomroast_domain_events(retention_until);

alter table public.roomroast_event_streams enable row level security;
alter table public.roomroast_domain_events enable row level security;

revoke all privileges on table public.roomroast_event_streams from public;
revoke all privileges on table public.roomroast_event_streams from anon;
revoke all privileges on table public.roomroast_event_streams from authenticated;
revoke all privileges on table public.roomroast_domain_events from public;
revoke all privileges on table public.roomroast_domain_events from anon;
revoke all privileges on table public.roomroast_domain_events from authenticated;

insert into public.roomroast_event_streams (room_id, match_id, last_sequence, updated_at)
select room.id, room.match_id, 0, pg_catalog.clock_timestamp()
from public.roomroast_rooms as room
on conflict (room_id) do nothing;

create function public.roomroast_append_domain_event(
  p_room_id pg_catalog.uuid,
  p_event_type pg_catalog.text,
  p_round_id pg_catalog.uuid,
  p_actor_id pg_catalog.uuid,
  p_correlation_id pg_catalog.uuid,
  p_causation_id pg_catalog.uuid,
  p_metadata pg_catalog.jsonb
)
returns pg_catalog.uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_match_id pg_catalog.uuid;
  v_event_id pg_catalog.uuid := pg_catalog.gen_random_uuid();
  v_sequence pg_catalog.bigint;
  v_metadata pg_catalog.jsonb := coalesce(p_metadata, '{}'::pg_catalog.jsonb);
begin
  select room.match_id into v_match_id
  from public.roomroast_rooms as room
  where room.id operator(pg_catalog.=) p_room_id;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_EVENT_ROOM_UNAVAILABLE';
  end if;
  if p_event_type is null or p_event_type not in (
    'room.created',
    'player.joined',
    'player.reconnected',
    'player.disconnected',
    'player.left',
    'player.removed',
    'game.started',
    'round.started',
    'question.presented',
    'answer.accepted',
    'answer.rejected',
    'reaction.added',
    'score.changed',
    'round.completed',
    'game.completed',
    'voice.join.requested',
    'voice.joined',
    'voice.left',
    'voice.muted',
    'voice.reconnect.started',
    'voice.reconnect.succeeded',
    'voice.connection.degraded',
    'voice.participant.removed',
    'spectator.joined',
    'spectator.left',
    'achievement.unlocked',
    'experience.awarded',
    'ai.commentary.requested',
    'ai.commentary.produced',
    'ai.commentary.rejected'
  ) then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_EVENT_TYPE';
  end if;
  if pg_catalog.jsonb_typeof(v_metadata) operator(pg_catalog.<>) 'object'
    or pg_catalog.octet_length(v_metadata::pg_catalog.text) operator(pg_catalog.>) 65536
    or v_metadata ?| array[
      'accessToken',
      'access_token',
      'authorization',
      'email',
      'password',
      'refreshToken',
      'refresh_token',
      'sdp',
      'serviceRoleKey',
      'service_role_key',
      'token',
      'turnCredential',
      'turn_credential'
    ]
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_EVENT_METADATA';
  end if;
  if p_actor_id is not null and not exists (
    select 1
    from public.roomroast_players as player
    where player.room_id operator(pg_catalog.=) p_room_id
      and player.id operator(pg_catalog.=) p_actor_id
  ) then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_EVENT_ACTOR';
  end if;

  insert into public.roomroast_event_streams as stream (
    room_id,
    match_id,
    last_sequence,
    updated_at
  ) values (
    p_room_id,
    v_match_id,
    1,
    pg_catalog.clock_timestamp()
  )
  on conflict (room_id) do update
  set last_sequence = stream.last_sequence operator(pg_catalog.+) 1,
      updated_at = excluded.updated_at
  returning last_sequence into v_sequence;

  insert into public.roomroast_domain_events (
    event_id,
    schema_version,
    event_type,
    room_id,
    match_id,
    round_id,
    server_timestamp,
    server_sequence,
    actor_id,
    correlation_id,
    causation_id,
    metadata,
    retention_until
  ) values (
    v_event_id,
    1,
    p_event_type,
    p_room_id,
    v_match_id,
    p_round_id,
    pg_catalog.clock_timestamp(),
    v_sequence,
    p_actor_id,
    coalesce(p_correlation_id, v_event_id),
    p_causation_id,
    v_metadata,
    pg_catalog.clock_timestamp() operator(pg_catalog.+) interval '180 days'
  );

  if p_event_type operator(pg_catalog.=) 'game.completed' then
    update public.roomroast_event_streams
    set completed_sequence = v_sequence,
        updated_at = pg_catalog.clock_timestamp()
    where room_id operator(pg_catalog.=) p_room_id
      and match_id operator(pg_catalog.=) v_match_id;
  end if;

  return v_event_id;
end;
$$;

create function public.roomroast_record_room_event()
returns pg_catalog.trigger
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_total_questions pg_catalog.integer;
  v_question_metadata pg_catalog.jsonb;
  v_round_metadata pg_catalog.jsonb;
  v_leaderboard pg_catalog.jsonb;
begin
  if tg_op operator(pg_catalog.=) 'INSERT' then
    perform public.roomroast_append_domain_event(
      new.id,
      'room.created',
      null,
      null,
      new.match_id,
      null,
      pg_catalog.jsonb_build_object(
        'code', new.code,
        'quizId', new.quiz_id,
        'quizTitle', new.quiz_title,
        'settings', new.settings,
        'createdAt', new.created_at
      )
    );
    return null;
  end if;

  if old.phase operator(pg_catalog.=) 'lobby'
    and new.phase operator(pg_catalog.=) 'question'
    and new.round_id is not null
  then
    select pg_catalog.count(*)::pg_catalog.integer into v_total_questions
    from public.roomroast_public_questions as question
    where question.room_id operator(pg_catalog.=) new.id;

    perform public.roomroast_append_domain_event(
      new.id,
      'game.started',
      new.round_id,
      null,
      new.round_id,
      null,
      pg_catalog.jsonb_build_object(
        'questionIndex', new.current_question,
        'totalQuestions', v_total_questions,
        'startedAt', new.question_started_at
      )
    );
  end if;

  if (
      old.phase operator(pg_catalog.<>) 'question'
      or old.round_id is distinct from new.round_id
      or old.current_question operator(pg_catalog.<>) new.current_question
    )
    and new.phase operator(pg_catalog.=) 'question'
    and new.round_id is not null
  then
    select pg_catalog.jsonb_build_object(
      'questionIndex', question.question_index,
      'prompt', question.prompt,
      'choices', question.choices,
      'timeLimitSeconds', question.time_limit_seconds,
      'publicMedia', question.public_media
    ) into v_question_metadata
    from public.roomroast_public_questions as question
    where question.room_id operator(pg_catalog.=) new.id
      and question.question_index operator(pg_catalog.=) new.current_question;

    perform public.roomroast_append_domain_event(
      new.id,
      'round.started',
      new.round_id,
      null,
      new.round_id,
      null,
      pg_catalog.jsonb_build_object(
        'questionIndex', new.current_question,
        'questionStartedAt', new.question_started_at,
        'answerDeadline', new.answer_deadline,
        'eligiblePlayerCount', new.eligible_player_count
      )
    );
    perform public.roomroast_append_domain_event(
      new.id,
      'question.presented',
      new.round_id,
      null,
      new.round_id,
      null,
      coalesce(v_question_metadata, '{}'::pg_catalog.jsonb)
    );
  end if;

  if old.phase operator(pg_catalog.=) 'question'
    and new.phase operator(pg_catalog.=) 'reveal'
    and new.round_id is not null
  then
    select pg_catalog.jsonb_build_object(
      'questionIndex', new.current_question,
      'resolvedAt', new.round_resolved_at,
      'correctAnswerIndex', private_question.correct_answer_index,
      'results', coalesce(
        (
          select pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'playerId', eligible.player_id,
              'choiceIndex', answer.choice_index,
              'isCorrect', coalesce(answer.is_correct, false),
              'pointsAwarded', coalesce(answer.points_awarded, 0),
              'responseMs', coalesce(
                answer.response_ms,
                (
                  extract(
                    epoch from (
                      new.answer_deadline operator(pg_catalog.-) new.question_started_at
                    )
                  ) operator(pg_catalog.*) 1000
                )::pg_catalog.bigint
              ),
              'scoreAfter', player.score
            )
            order by eligible.eligible_at, eligible.player_id
          )
          from public.roomroast_round_players as eligible
          join public.roomroast_players as player
            on player.room_id operator(pg_catalog.=) eligible.room_id
           and player.id operator(pg_catalog.=) eligible.player_id
          left join public.roomroast_answers as answer
            on answer.room_id operator(pg_catalog.=) eligible.room_id
           and answer.round_id operator(pg_catalog.=) eligible.round_id
           and answer.player_id operator(pg_catalog.=) eligible.player_id
          where eligible.room_id operator(pg_catalog.=) new.id
            and eligible.round_id operator(pg_catalog.=) new.round_id
        ),
        '[]'::pg_catalog.jsonb
      )
    ) into v_round_metadata
    from public.roomroast_private_questions as private_question
    where private_question.room_id operator(pg_catalog.=) new.id
      and private_question.question_index operator(pg_catalog.=) new.current_question;

    perform public.roomroast_append_domain_event(
      new.id,
      'round.completed',
      new.round_id,
      null,
      new.round_id,
      null,
      coalesce(v_round_metadata, '{}'::pg_catalog.jsonb)
    );
  end if;

  if old.status operator(pg_catalog.<>) 'completed'
    and new.status operator(pg_catalog.=) 'completed'
  then
    select coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'playerId', player.id,
          'displayName', player.display_name,
          'avatarId', player.avatar_id,
          'score', player.score,
          'correctCount', player.correct_count,
          'totalResponseMs', player.total_response_ms
        )
        order by
          player.score desc,
          player.correct_count desc,
          player.total_response_ms,
          player.joined_at,
          player.id
      ),
      '[]'::pg_catalog.jsonb
    ) into v_leaderboard
    from public.roomroast_players as player
    where player.room_id operator(pg_catalog.=) new.id
      and not player.is_bot;

    perform public.roomroast_append_domain_event(
      new.id,
      'game.completed',
      new.round_id,
      null,
      coalesce(new.round_id, new.match_id),
      null,
      pg_catalog.jsonb_build_object(
        'completedAt', new.updated_at,
        'leaderboard', v_leaderboard
      )
    );
  end if;

  return null;
end;
$$;

create function public.roomroast_record_player_event()
returns pg_catalog.trigger
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_room public.roomroast_rooms%rowtype;
begin
  select room.* into v_room
  from public.roomroast_rooms as room
  where room.id operator(pg_catalog.=) new.room_id;

  if not found then
    return null;
  end if;

  if tg_op operator(pg_catalog.=) 'INSERT' then
    perform public.roomroast_append_domain_event(
      new.room_id,
      'player.joined',
      v_room.round_id,
      new.id,
      pg_catalog.gen_random_uuid(),
      null,
      pg_catalog.jsonb_build_object(
        'playerId', new.id,
        'displayName', new.display_name,
        'avatarId', new.avatar_id,
        'joinedAt', new.joined_at,
        'isBot', new.is_bot
      )
    );
    return null;
  end if;

  if old.left_at is null and new.left_at is not null then
    perform public.roomroast_append_domain_event(
      new.room_id,
      'player.left',
      v_room.round_id,
      new.id,
      pg_catalog.gen_random_uuid(),
      null,
      pg_catalog.jsonb_build_object(
        'playerId', new.id,
        'leftAt', new.left_at
      )
    );
  end if;

  if old.connection_state is distinct from new.connection_state then
    perform public.roomroast_append_domain_event(
      new.room_id,
      case
        when new.connection_state operator(pg_catalog.=) 'connected'
          then 'player.reconnected'
        else 'player.disconnected'
      end,
      v_room.round_id,
      new.id,
      pg_catalog.gen_random_uuid(),
      null,
      pg_catalog.jsonb_build_object(
        'playerId', new.id,
        'connectionState', new.connection_state,
        'changedAt', new.last_seen_at
      )
    );
  end if;

  if old.score is distinct from new.score then
    perform public.roomroast_append_domain_event(
      new.room_id,
      'score.changed',
      v_room.round_id,
      new.id,
      coalesce(v_room.round_id, pg_catalog.gen_random_uuid()),
      null,
      pg_catalog.jsonb_build_object(
        'playerId', new.id,
        'previousScore', old.score,
        'score', new.score,
        'delta', new.score operator(pg_catalog.-) old.score,
        'correctCount', new.correct_count,
        'streak', new.streak
      )
    );
  end if;

  return null;
end;
$$;

create function public.roomroast_record_answer_event()
returns pg_catalog.trigger
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
begin
  perform public.roomroast_append_domain_event(
    new.room_id,
    'answer.accepted',
    new.round_id,
    new.player_id,
    coalesce(new.round_id, pg_catalog.gen_random_uuid()),
    null,
    pg_catalog.jsonb_build_object(
      'questionIndex', new.question_index,
      'choiceIndex', new.choice_index,
      'answeredAt', new.answered_at,
      'responseMs', new.response_ms
    )
  );
  return null;
end;
$$;

create function public.roomroast_record_reaction_event()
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

  perform public.roomroast_append_domain_event(
    new.room_id,
    'reaction.added',
    v_round_id,
    new.player_id,
    coalesce(v_round_id, pg_catalog.gen_random_uuid()),
    null,
    pg_catalog.jsonb_build_object(
      'questionIndex', new.question_index,
      'reactionId', new.reaction_id,
      'createdAt', new.created_at
    )
  );
  return null;
end;
$$;

create trigger roomroast_rooms_domain_events
after insert or update on public.roomroast_rooms
for each row
execute function public.roomroast_record_room_event();

create trigger roomroast_players_domain_events
after insert or update on public.roomroast_players
for each row
execute function public.roomroast_record_player_event();

create trigger roomroast_answers_domain_events
after insert on public.roomroast_answers
for each row
execute function public.roomroast_record_answer_event();

create trigger roomroast_reactions_domain_events
after insert on public.roomroast_reactions
for each row
execute function public.roomroast_record_reaction_event();

revoke all on function public.roomroast_append_domain_event(
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.jsonb
) from public;
revoke all on function public.roomroast_append_domain_event(
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.jsonb
) from anon;
revoke all on function public.roomroast_append_domain_event(
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.jsonb
) from authenticated;
revoke all on function public.roomroast_record_room_event() from public;
revoke all on function public.roomroast_record_room_event() from anon;
revoke all on function public.roomroast_record_room_event() from authenticated;
revoke all on function public.roomroast_record_player_event() from public;
revoke all on function public.roomroast_record_player_event() from anon;
revoke all on function public.roomroast_record_player_event() from authenticated;
revoke all on function public.roomroast_record_answer_event() from public;
revoke all on function public.roomroast_record_answer_event() from anon;
revoke all on function public.roomroast_record_answer_event() from authenticated;
revoke all on function public.roomroast_record_reaction_event() from public;
revoke all on function public.roomroast_record_reaction_event() from anon;
revoke all on function public.roomroast_record_reaction_event() from authenticated;

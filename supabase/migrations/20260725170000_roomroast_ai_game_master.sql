-- Asynchronous, non-authoritative AI Game Master queue and public commentary.
-- Jobs contain numeric game context only; no authentication data, answer keys,
-- voice media, raw SDP, or player-authored prompt text is sent to the provider.

alter table public.roomroast_rooms
  add column ai_commentary_enabled pg_catalog.boolean not null default false;

create table public.roomroast_ai_commentary_jobs (
  id pg_catalog.uuid primary key default pg_catalog.gen_random_uuid(),
  room_id pg_catalog.uuid not null,
  match_id pg_catalog.uuid not null,
  trigger_event_id pg_catalog.uuid not null
    references public.roomroast_domain_events(event_id) on delete restrict,
  event_kind pg_catalog.text not null check (
    event_kind in (
      'lobby.welcome',
      'game.started',
      'round.started',
      'round.completed',
      'game.completed'
    )
  ),
  prompt_version pg_catalog.smallint not null default 1
    check (prompt_version operator(pg_catalog.=) 1),
  safe_context pg_catalog.jsonb not null
    check (pg_catalog.jsonb_typeof(safe_context) operator(pg_catalog.=) 'object')
    check (pg_catalog.octet_length(safe_context::pg_catalog.text) operator(pg_catalog.<=) 4096)
    check (
      not (safe_context ?| array[
        'accessToken',
        'answer',
        'answers',
        'authUserId',
        'correctAnswer',
        'correctAnswerIndex',
        'email',
        'password',
        'playerName',
        'prompt',
        'refreshToken',
        'sdp',
        'serviceRoleKey',
        'token'
      ])
    ),
  status pg_catalog.text not null default 'queued' check (
    status in ('queued', 'processing', 'produced', 'rejected', 'failed', 'cancelled')
  ),
  attempt_count pg_catalog.smallint not null default 0
    check (attempt_count between 0 and 2),
  next_attempt_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  worker_id pg_catalog.uuid,
  lease_expires_at pg_catalog.timestamptz,
  last_failure_code pg_catalog.text
    check (
      last_failure_code is null
      or last_failure_code in (
        'moderation',
        'invalid_output',
        'provider',
        'timeout',
        'rate_limit',
        'disabled'
      )
    ),
  created_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  completed_at pg_catalog.timestamptz,
  retention_until pg_catalog.timestamptz not null
    default (pg_catalog.clock_timestamp() operator(pg_catalog.+) interval '90 days'),
  constraint roomroast_ai_jobs_room_match_fk
    foreign key (room_id, match_id)
    references public.roomroast_event_streams(room_id, match_id)
    on delete restrict,
  constraint roomroast_ai_jobs_trigger_key unique (trigger_event_id),
  constraint roomroast_ai_jobs_lease_state check (
    (
      status operator(pg_catalog.=) 'processing'
      and worker_id is not null
      and lease_expires_at is not null
    )
    or (
      status operator(pg_catalog.<>) 'processing'
      and worker_id is null
      and lease_expires_at is null
    )
  )
);

create index roomroast_ai_jobs_claim_idx
  on public.roomroast_ai_commentary_jobs(next_attempt_at, created_at, id)
  where status in ('queued', 'failed');

create index roomroast_ai_jobs_lease_idx
  on public.roomroast_ai_commentary_jobs(lease_expires_at)
  where status operator(pg_catalog.=) 'processing';

create index roomroast_ai_jobs_retention_idx
  on public.roomroast_ai_commentary_jobs(retention_until);

create table public.roomroast_ai_commentary (
  id pg_catalog.uuid primary key default pg_catalog.gen_random_uuid(),
  job_id pg_catalog.uuid not null unique
    references public.roomroast_ai_commentary_jobs(id) on delete restrict,
  room_id pg_catalog.uuid not null references public.roomroast_rooms(id) on delete restrict,
  match_id pg_catalog.uuid not null,
  trigger_event_id pg_catalog.uuid not null
    references public.roomroast_domain_events(event_id) on delete restrict,
  event_kind pg_catalog.text not null,
  text pg_catalog.text not null
    check (pg_catalog.char_length(text) between 1 and 280)
    check (text !~ '[[:cntrl:]]'),
  tone pg_catalog.text not null
    check (tone in ('warm', 'witty', 'celebratory', 'encouraging')),
  source pg_catalog.text not null check (source in ('provider', 'fallback')),
  prompt_version pg_catalog.smallint not null
    check (prompt_version operator(pg_catalog.=) 1),
  provider_latency_ms pg_catalog.integer
    check (
      provider_latency_ms is null
      or provider_latency_ms between 0 and 60000
    ),
  created_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  hidden_at pg_catalog.timestamptz,
  retention_until pg_catalog.timestamptz not null
    default (pg_catalog.clock_timestamp() operator(pg_catalog.+) interval '180 days'),
  constraint roomroast_ai_commentary_room_match_fk
    foreign key (room_id, match_id)
    references public.roomroast_event_streams(room_id, match_id)
    on delete restrict
);

create index roomroast_ai_commentary_room_time_idx
  on public.roomroast_ai_commentary(room_id, created_at desc, id desc)
  where hidden_at is null;

create index roomroast_ai_commentary_retention_idx
  on public.roomroast_ai_commentary(retention_until);

create table public.roomroast_ai_commentary_reports (
  commentary_id pg_catalog.uuid not null
    references public.roomroast_ai_commentary(id) on delete restrict,
  auth_user_id pg_catalog.uuid not null references auth.users(id) on delete restrict,
  reason pg_catalog.text not null
    check (reason in ('harmful', 'inaccurate', 'spam', 'other', 'hide')),
  reported_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (commentary_id, auth_user_id)
);

create index roomroast_ai_commentary_reports_time_idx
  on public.roomroast_ai_commentary_reports(reported_at desc);

alter table public.roomroast_ai_commentary_jobs enable row level security;
alter table public.roomroast_ai_commentary enable row level security;
alter table public.roomroast_ai_commentary_reports enable row level security;

revoke all privileges on table public.roomroast_ai_commentary_jobs from public;
revoke all privileges on table public.roomroast_ai_commentary_jobs from anon;
revoke all privileges on table public.roomroast_ai_commentary_jobs from authenticated;
revoke all privileges on table public.roomroast_ai_commentary from public;
revoke all privileges on table public.roomroast_ai_commentary from anon;
revoke all privileges on table public.roomroast_ai_commentary from authenticated;
revoke all privileges on table public.roomroast_ai_commentary_reports from public;
revoke all privileges on table public.roomroast_ai_commentary_reports from anon;
revoke all privileges on table public.roomroast_ai_commentary_reports from authenticated;

create function public.roomroast_ai_safe_context(
  p_room_id pg_catalog.uuid,
  p_event_type pg_catalog.text,
  p_event_metadata pg_catalog.jsonb
)
returns pg_catalog.jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  v_room public.roomroast_rooms%rowtype;
  v_player_count pg_catalog.integer;
  v_top_score pg_catalog.integer;
  v_low_score pg_catalog.integer;
  v_tied_leaders pg_catalog.integer;
begin
  select room.* into v_room
  from public.roomroast_rooms as room
  where room.id operator(pg_catalog.=) p_room_id;
  if not found then
    return '{}'::pg_catalog.jsonb;
  end if;

  select
    pg_catalog.count(*)::pg_catalog.integer,
    coalesce(pg_catalog.max(player.score), 0),
    coalesce(pg_catalog.min(player.score), 0)
  into v_player_count, v_top_score, v_low_score
  from public.roomroast_players as player
  where player.room_id operator(pg_catalog.=) p_room_id
    and player.left_at is null
    and not player.is_bot;

  select pg_catalog.count(*)::pg_catalog.integer into v_tied_leaders
  from public.roomroast_players as player
  where player.room_id operator(pg_catalog.=) p_room_id
    and player.left_at is null
    and not player.is_bot
    and player.score operator(pg_catalog.=) v_top_score;

  return pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'eventKind', p_event_type,
    'questionNumber', case
      when v_room.phase operator(pg_catalog.=) 'lobby' then null
      else v_room.current_question operator(pg_catalog.+) 1
    end,
    'totalQuestions', (
      select pg_catalog.count(*)::pg_catalog.integer
      from public.roomroast_public_questions as question
      where question.room_id operator(pg_catalog.=) p_room_id
    ),
    'playerCount', v_player_count,
    'topScore', v_top_score,
    'scoreGap', v_top_score operator(pg_catalog.-) v_low_score,
    'leadersTied', v_tied_leaders operator(pg_catalog.>) 1,
    'eligiblePlayerCount', case
      when p_event_metadata->>'eligiblePlayerCount' ~ '^[0-9]{1,3}$'
      then (p_event_metadata->>'eligiblePlayerCount')::pg_catalog.integer
      else null
    end
  ));
end;
$$;

create function public.roomroast_queue_ai_commentary()
returns pg_catalog.trigger
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_enabled pg_catalog.boolean;
  v_job_id pg_catalog.uuid;
  v_event_kind pg_catalog.text;
begin
  if new.event_type not in (
    'game.started',
    'round.started',
    'round.completed',
    'game.completed'
  ) then
    return null;
  end if;

  select room.ai_commentary_enabled into v_enabled
  from public.roomroast_rooms as room
  where room.id operator(pg_catalog.=) new.room_id;
  if not coalesce(v_enabled, false) then
    return null;
  end if;

  v_event_kind := new.event_type;
  insert into public.roomroast_ai_commentary_jobs (
    room_id,
    match_id,
    trigger_event_id,
    event_kind,
    safe_context
  ) values (
    new.room_id,
    new.match_id,
    new.event_id,
    v_event_kind,
    public.roomroast_ai_safe_context(
      new.room_id,
      v_event_kind,
      new.metadata
    )
  )
  on conflict (trigger_event_id) do nothing
  returning id into v_job_id;

  if v_job_id is not null then
    perform public.roomroast_append_domain_event(
      new.room_id,
      'ai.commentary.requested',
      new.round_id,
      null,
      v_job_id,
      new.event_id,
      pg_catalog.jsonb_build_object(
        'jobId', v_job_id,
        'eventKind', v_event_kind,
        'promptVersion', 1
      )
    );
  end if;
  return null;
end;
$$;

create trigger roomroast_domain_events_ai_commentary_queue
after insert on public.roomroast_domain_events
for each row
execute function public.roomroast_queue_ai_commentary();

create function public.roomroast_set_ai_commentary_enabled(
  p_room_code pg_catalog.text,
  p_enabled pg_catalog.boolean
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
  v_room_created_event public.roomroast_domain_events%rowtype;
  v_job_id pg_catalog.uuid;
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if p_enabled is null or v_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_AI_COMMENTARY_REQUEST';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  join public.roomroast_room_identities as identity
    on identity.room_id operator(pg_catalog.=) room.id
  where room.code operator(pg_catalog.=) v_code
    and identity.host_auth_user_id operator(pg_catalog.=) v_auth_user_id
  for update of room;
  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_HOST';
  end if;
  if v_room.status not in ('open', 'in_progress') then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_CLOSED';
  end if;

  update public.roomroast_rooms
  set ai_commentary_enabled = p_enabled,
      updated_at = pg_catalog.clock_timestamp()
  where id operator(pg_catalog.=) v_room.id;

  if not p_enabled then
    update public.roomroast_ai_commentary_jobs
    set status = 'cancelled',
        worker_id = null,
        lease_expires_at = null,
        last_failure_code = 'disabled',
        completed_at = pg_catalog.clock_timestamp()
    where room_id operator(pg_catalog.=) v_room.id
      and status in ('queued', 'failed');
  elsif not v_room.ai_commentary_enabled
    and v_room.phase operator(pg_catalog.=) 'lobby'
  then
    select event.* into v_room_created_event
    from public.roomroast_domain_events as event
    where event.room_id operator(pg_catalog.=) v_room.id
      and event.event_type operator(pg_catalog.=) 'room.created'
    order by event.server_sequence
    limit 1;

    if found then
      insert into public.roomroast_ai_commentary_jobs (
        room_id,
        match_id,
        trigger_event_id,
        event_kind,
        safe_context
      ) values (
        v_room.id,
        v_room.match_id,
        v_room_created_event.event_id,
        'lobby.welcome',
        public.roomroast_ai_safe_context(
          v_room.id,
          'lobby.welcome',
          '{}'::pg_catalog.jsonb
        )
      )
      on conflict (trigger_event_id) do nothing
      returning id into v_job_id;

      if v_job_id is not null then
        perform public.roomroast_append_domain_event(
          v_room.id,
          'ai.commentary.requested',
          null,
          null,
          v_job_id,
          v_room_created_event.event_id,
          pg_catalog.jsonb_build_object(
            'jobId', v_job_id,
            'eventKind', 'lobby.welcome',
            'promptVersion', 1
          )
        );
      end if;
    end if;
  end if;

  perform public.roomroast_invalidate_voice_room(v_room.id);
  return pg_catalog.jsonb_build_object(
    'roomCode', v_code,
    'enabled', p_enabled
  );
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_claim_ai_commentary_job(
  p_worker_id pg_catalog.uuid
)
returns pg_catalog.jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_job public.roomroast_ai_commentary_jobs%rowtype;
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
begin
  if p_worker_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_AI_WORKER_REQUEST';
  end if;

  update public.roomroast_ai_commentary_jobs
  set status = 'failed',
      worker_id = null,
      lease_expires_at = null,
      last_failure_code = 'timeout',
      next_attempt_at = v_now
  where status operator(pg_catalog.=) 'processing'
    and lease_expires_at operator(pg_catalog.<=) v_now
    and attempt_count operator(pg_catalog.<) 2;

  update public.roomroast_ai_commentary_jobs
  set status = 'rejected',
      worker_id = null,
      lease_expires_at = null,
      last_failure_code = 'timeout',
      completed_at = v_now
  where status operator(pg_catalog.=) 'processing'
    and lease_expires_at operator(pg_catalog.<=) v_now
    and attempt_count operator(pg_catalog.>=) 2;

  select job.* into v_job
  from public.roomroast_ai_commentary_jobs as job
  join public.roomroast_rooms as room
    on room.id operator(pg_catalog.=) job.room_id
  where job.status in ('queued', 'failed')
    and job.next_attempt_at operator(pg_catalog.<=) v_now
    and job.attempt_count operator(pg_catalog.<) 2
    and room.ai_commentary_enabled
    and room.status in ('open', 'in_progress', 'completed')
  order by job.next_attempt_at, job.created_at, job.id
  for update of job skip locked
  limit 1;

  if not found then
    return null;
  end if;

  update public.roomroast_ai_commentary_jobs
  set status = 'processing',
      attempt_count = attempt_count operator(pg_catalog.+) 1,
      worker_id = p_worker_id,
      lease_expires_at = v_now operator(pg_catalog.+) interval '45 seconds'
  where id operator(pg_catalog.=) v_job.id
  returning * into v_job;

  return pg_catalog.jsonb_build_object(
    'jobId', v_job.id,
    'matchId', v_job.match_id,
    'triggerEventId', v_job.trigger_event_id,
    'eventKind', v_job.event_kind,
    'promptVersion', v_job.prompt_version,
    'attempt', v_job.attempt_count,
    'safeContext', v_job.safe_context,
    'leaseExpiresAt', v_job.lease_expires_at
  );
exception
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_complete_ai_commentary_job(
  p_job_id pg_catalog.uuid,
  p_worker_id pg_catalog.uuid,
  p_text pg_catalog.text,
  p_tone pg_catalog.text,
  p_provider_latency_ms pg_catalog.integer
)
returns pg_catalog.jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_job public.roomroast_ai_commentary_jobs%rowtype;
  v_commentary_id pg_catalog.uuid;
  v_text pg_catalog.text := pg_catalog.btrim(p_text);
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
begin
  if p_job_id is null
    or p_worker_id is null
    or pg_catalog.char_length(v_text) not between 1 and 280
    or v_text ~ '[[:cntrl:]]'
    or p_tone not in ('warm', 'witty', 'celebratory', 'encouraging')
    or p_provider_latency_ms not between 0 and 60000
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_AI_WORKER_REQUEST';
  end if;

  select job.* into v_job
  from public.roomroast_ai_commentary_jobs as job
  where job.id operator(pg_catalog.=) p_job_id
  for update;
  if not found
    or v_job.status operator(pg_catalog.<>) 'processing'
    or v_job.worker_id operator(pg_catalog.<>) p_worker_id
    or v_job.lease_expires_at operator(pg_catalog.<=) v_now
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AI_JOB_LEASE_INVALID';
  end if;

  insert into public.roomroast_ai_commentary (
    job_id,
    room_id,
    match_id,
    trigger_event_id,
    event_kind,
    text,
    tone,
    source,
    prompt_version,
    provider_latency_ms
  ) values (
    v_job.id,
    v_job.room_id,
    v_job.match_id,
    v_job.trigger_event_id,
    v_job.event_kind,
    v_text,
    p_tone,
    'provider',
    v_job.prompt_version,
    p_provider_latency_ms
  )
  returning id into v_commentary_id;

  update public.roomroast_ai_commentary_jobs
  set status = 'produced',
      worker_id = null,
      lease_expires_at = null,
      completed_at = v_now
  where id operator(pg_catalog.=) v_job.id;

  perform public.roomroast_append_domain_event(
    v_job.room_id,
    'ai.commentary.produced',
    null,
    null,
    v_job.id,
    v_job.trigger_event_id,
    pg_catalog.jsonb_build_object(
      'commentaryId', v_commentary_id,
      'eventKind', v_job.event_kind,
      'text', v_text,
      'tone', p_tone,
      'source', 'provider',
      'latencyMs', p_provider_latency_ms,
      'promptVersion', v_job.prompt_version
    )
  );
  perform public.roomroast_invalidate_voice_room(v_job.room_id);

  return pg_catalog.jsonb_build_object(
    'completed', true,
    'commentaryId', v_commentary_id,
    'source', 'provider'
  );
exception
  when unique_violation then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AI_JOB_ALREADY_COMPLETED';
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_reject_ai_commentary_job(
  p_job_id pg_catalog.uuid,
  p_worker_id pg_catalog.uuid,
  p_failure_code pg_catalog.text,
  p_retryable pg_catalog.boolean,
  p_fallback_text pg_catalog.text
)
returns pg_catalog.jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_job public.roomroast_ai_commentary_jobs%rowtype;
  v_commentary_id pg_catalog.uuid;
  v_fallback_text pg_catalog.text := pg_catalog.btrim(p_fallback_text);
  v_will_retry pg_catalog.boolean;
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
begin
  if p_job_id is null
    or p_worker_id is null
    or p_failure_code not in (
      'moderation',
      'invalid_output',
      'provider',
      'timeout',
      'rate_limit',
      'disabled'
    )
    or p_retryable is null
    or pg_catalog.char_length(v_fallback_text) not between 1 and 160
    or v_fallback_text ~ '[[:cntrl:]]'
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_AI_WORKER_REQUEST';
  end if;

  select job.* into v_job
  from public.roomroast_ai_commentary_jobs as job
  where job.id operator(pg_catalog.=) p_job_id
  for update;
  if not found
    or v_job.status operator(pg_catalog.<>) 'processing'
    or v_job.worker_id operator(pg_catalog.<>) p_worker_id
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AI_JOB_LEASE_INVALID';
  end if;

  v_will_retry := p_retryable and v_job.attempt_count operator(pg_catalog.<) 2;
  if v_will_retry then
    update public.roomroast_ai_commentary_jobs
    set status = 'failed',
        worker_id = null,
        lease_expires_at = null,
        last_failure_code = p_failure_code,
        next_attempt_at = v_now operator(pg_catalog.+) (
          interval '15 seconds' operator(pg_catalog.*) v_job.attempt_count
        )
    where id operator(pg_catalog.=) v_job.id;
  else
    insert into public.roomroast_ai_commentary (
      job_id,
      room_id,
      match_id,
      trigger_event_id,
      event_kind,
      text,
      tone,
      source,
      prompt_version,
      provider_latency_ms
    ) values (
      v_job.id,
      v_job.room_id,
      v_job.match_id,
      v_job.trigger_event_id,
      v_job.event_kind,
      v_fallback_text,
      'encouraging',
      'fallback',
      v_job.prompt_version,
      null
    )
    returning id into v_commentary_id;

    update public.roomroast_ai_commentary_jobs
    set status = 'rejected',
        worker_id = null,
        lease_expires_at = null,
        last_failure_code = p_failure_code,
        completed_at = v_now
    where id operator(pg_catalog.=) v_job.id;

    perform public.roomroast_append_domain_event(
      v_job.room_id,
      'ai.commentary.rejected',
      null,
      null,
      v_job.id,
      v_job.trigger_event_id,
      pg_catalog.jsonb_build_object(
        'commentaryId', v_commentary_id,
        'eventKind', v_job.event_kind,
        'failureCode', p_failure_code,
        'fallbackText', v_fallback_text,
        'source', 'fallback',
        'promptVersion', v_job.prompt_version
      )
    );
    perform public.roomroast_invalidate_voice_room(v_job.room_id);
  end if;

  return pg_catalog.jsonb_build_object(
    'completed', not v_will_retry,
    'retryScheduled', v_will_retry,
    'source', case when v_will_retry then null else 'fallback' end
  );
exception
  when unique_violation then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AI_JOB_ALREADY_COMPLETED';
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_get_ai_commentary(
  p_room_code pg_catalog.text,
  p_after pg_catalog.timestamptz default null
)
returns pg_catalog.jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  v_auth_user_id pg_catalog.uuid := auth.uid();
  v_code pg_catalog.text := public.roomroast_normalize_room_code(p_room_code);
  v_room public.roomroast_rooms%rowtype;
  v_is_host pg_catalog.boolean;
  v_authorized pg_catalog.boolean;
  v_messages pg_catalog.jsonb;
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$'
    or p_after operator(pg_catalog.<) (
      pg_catalog.clock_timestamp() operator(pg_catalog.-) interval '180 days'
    )
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_AI_COMMENTARY_REQUEST';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code operator(pg_catalog.=) v_code;
  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_UNAVAILABLE';
  end if;

  select exists (
    select 1
    from public.roomroast_player_identities as identity
    join public.roomroast_players as player
      on player.room_id operator(pg_catalog.=) identity.room_id
     and player.id operator(pg_catalog.=) identity.player_id
    where identity.room_id operator(pg_catalog.=) v_room.id
      and identity.auth_user_id operator(pg_catalog.=) v_auth_user_id
      and player.left_at is null
  ) or public.roomroast_is_active_spectator(
    v_room.id,
    v_auth_user_id
  ) into v_authorized;
  if not v_authorized then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_MEMBER';
  end if;

  select exists (
    select 1
    from public.roomroast_room_identities as identity
    where identity.room_id operator(pg_catalog.=) v_room.id
      and identity.host_auth_user_id operator(pg_catalog.=) v_auth_user_id
  ) into v_is_host;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', message.id,
        'eventKind', message.event_kind,
        'text', message.text,
        'tone', message.tone,
        'source', message.source,
        'createdAt', message.created_at,
        'reportedByMe', exists (
          select 1
          from public.roomroast_ai_commentary_reports as report
          where report.commentary_id operator(pg_catalog.=) message.id
            and report.auth_user_id operator(pg_catalog.=) v_auth_user_id
        )
      )
      order by message.created_at, message.id
    ),
    '[]'::pg_catalog.jsonb
  ) into v_messages
  from (
    select commentary.*
    from public.roomroast_ai_commentary as commentary
    where commentary.room_id operator(pg_catalog.=) v_room.id
      and commentary.hidden_at is null
      and (p_after is null or commentary.created_at operator(pg_catalog.>) p_after)
    order by commentary.created_at desc, commentary.id desc
    limit 20
  ) as message;

  return pg_catalog.jsonb_build_object(
    'roomCode', v_code,
    'enabled', v_room.ai_commentary_enabled,
    'isHost', v_is_host,
    'messages', v_messages
  );
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_report_ai_commentary(
  p_room_code pg_catalog.text,
  p_commentary_id pg_catalog.uuid,
  p_reason pg_catalog.text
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
  v_authorized pg_catalog.boolean;
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if p_commentary_id is null
    or p_reason not in ('harmful', 'inaccurate', 'spam', 'other', 'hide')
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_AI_COMMENTARY_REQUEST';
  end if;

  select commentary.room_id into v_room_id
  from public.roomroast_ai_commentary as commentary
  join public.roomroast_rooms as room
    on room.id operator(pg_catalog.=) commentary.room_id
  where room.code operator(pg_catalog.=) v_code
    and commentary.id operator(pg_catalog.=) p_commentary_id
    and commentary.hidden_at is null;
  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AI_COMMENTARY_NOT_FOUND';
  end if;

  select exists (
    select 1
    from public.roomroast_player_identities as identity
    where identity.room_id operator(pg_catalog.=) v_room_id
      and identity.auth_user_id operator(pg_catalog.=) v_auth_user_id
  ) or public.roomroast_is_active_spectator(
    v_room_id,
    v_auth_user_id
  ) into v_authorized;
  if not v_authorized then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_MEMBER';
  end if;

  insert into public.roomroast_ai_commentary_reports (
    commentary_id,
    auth_user_id,
    reason
  ) values (
    p_commentary_id,
    v_auth_user_id,
    p_reason
  )
  on conflict (commentary_id, auth_user_id)
  do update set
    reason = excluded.reason,
    reported_at = pg_catalog.clock_timestamp();

  return pg_catalog.jsonb_build_object(
    'reported', true,
    'commentaryId', p_commentary_id
  );
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

revoke all on function public.roomroast_ai_safe_context(
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.jsonb
) from public;
revoke all on function public.roomroast_ai_safe_context(
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.jsonb
) from anon;
revoke all on function public.roomroast_ai_safe_context(
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.jsonb
) from authenticated;
revoke all on function public.roomroast_queue_ai_commentary() from public;
revoke all on function public.roomroast_queue_ai_commentary() from anon;
revoke all on function public.roomroast_queue_ai_commentary() from authenticated;

revoke all on function public.roomroast_set_ai_commentary_enabled(
  pg_catalog.text,
  pg_catalog.boolean
) from public;
revoke all on function public.roomroast_set_ai_commentary_enabled(
  pg_catalog.text,
  pg_catalog.boolean
) from anon;
grant execute on function public.roomroast_set_ai_commentary_enabled(
  pg_catalog.text,
  pg_catalog.boolean
) to authenticated;

revoke all on function public.roomroast_get_ai_commentary(
  pg_catalog.text,
  pg_catalog.timestamptz
) from public;
revoke all on function public.roomroast_get_ai_commentary(
  pg_catalog.text,
  pg_catalog.timestamptz
) from anon;
grant execute on function public.roomroast_get_ai_commentary(
  pg_catalog.text,
  pg_catalog.timestamptz
) to authenticated;

revoke all on function public.roomroast_report_ai_commentary(
  pg_catalog.text,
  pg_catalog.uuid,
  pg_catalog.text
) from public;
revoke all on function public.roomroast_report_ai_commentary(
  pg_catalog.text,
  pg_catalog.uuid,
  pg_catalog.text
) from anon;
grant execute on function public.roomroast_report_ai_commentary(
  pg_catalog.text,
  pg_catalog.uuid,
  pg_catalog.text
) to authenticated;

revoke all on function public.roomroast_claim_ai_commentary_job(pg_catalog.uuid) from public;
revoke all on function public.roomroast_claim_ai_commentary_job(pg_catalog.uuid) from anon;
revoke all on function public.roomroast_claim_ai_commentary_job(pg_catalog.uuid) from authenticated;
grant execute on function public.roomroast_claim_ai_commentary_job(pg_catalog.uuid) to service_role;

revoke all on function public.roomroast_complete_ai_commentary_job(
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.text,
  pg_catalog.integer
) from public;
revoke all on function public.roomroast_complete_ai_commentary_job(
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.text,
  pg_catalog.integer
) from anon;
revoke all on function public.roomroast_complete_ai_commentary_job(
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.text,
  pg_catalog.integer
) from authenticated;
grant execute on function public.roomroast_complete_ai_commentary_job(
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.text,
  pg_catalog.integer
) to service_role;

revoke all on function public.roomroast_reject_ai_commentary_job(
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.boolean,
  pg_catalog.text
) from public;
revoke all on function public.roomroast_reject_ai_commentary_job(
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.boolean,
  pg_catalog.text
) from anon;
revoke all on function public.roomroast_reject_ai_commentary_job(
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.boolean,
  pg_catalog.text
) from authenticated;
grant execute on function public.roomroast_reject_ai_commentary_job(
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.boolean,
  pg_catalog.text
) to service_role;

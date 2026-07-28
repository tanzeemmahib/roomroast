-- Privacy-bounded operational telemetry and server-side analytics aggregates.
-- Canonical match metrics come from authoritative domain events. Client
-- telemetry is stored separately and is never used for scores or game state.

create table public.roomroast_client_analytics_events (
  id pg_catalog.uuid primary key default pg_catalog.gen_random_uuid(),
  event_id pg_catalog.uuid not null,
  auth_user_id pg_catalog.uuid not null references auth.users(id) on delete restrict,
  room_id pg_catalog.uuid references public.roomroast_rooms(id) on delete restrict,
  event_type pg_catalog.text not null check (
    event_type in (
      'join.failed',
      'reconnect.failed',
      'voice.permission.denied',
      'voice.join.failed',
      'spectator.join.failed',
      'replay.opened'
    )
  ),
  category pg_catalog.text not null
    check (category ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
  duration_ms pg_catalog.integer
    check (duration_ms is null or duration_ms between 0 and 300000),
  occurred_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  retention_until pg_catalog.timestamptz not null
    default (pg_catalog.clock_timestamp() operator(pg_catalog.+) interval '90 days'),
  constraint roomroast_client_analytics_event_key
    unique (auth_user_id, event_id)
);

create index roomroast_client_analytics_type_time_idx
  on public.roomroast_client_analytics_events(event_type, occurred_at desc);

create index roomroast_client_analytics_auth_time_idx
  on public.roomroast_client_analytics_events(auth_user_id, occurred_at desc);

create index roomroast_client_analytics_retention_idx
  on public.roomroast_client_analytics_events(retention_until);

alter table public.roomroast_client_analytics_events enable row level security;
revoke all privileges on table public.roomroast_client_analytics_events from public;
revoke all privileges on table public.roomroast_client_analytics_events from anon;
revoke all privileges on table public.roomroast_client_analytics_events from authenticated;

create function public.roomroast_record_client_analytics(
  p_event_id pg_catalog.uuid,
  p_event_type pg_catalog.text,
  p_category pg_catalog.text,
  p_room_code pg_catalog.text default null,
  p_duration_ms pg_catalog.integer default null
)
returns pg_catalog.jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_auth_user_id pg_catalog.uuid := auth.uid();
  v_room_id pg_catalog.uuid;
  v_code pg_catalog.text;
  v_inserted pg_catalog.uuid;
  v_recent_count pg_catalog.integer;
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if p_event_id is null
    or p_event_type not in (
      'join.failed',
      'reconnect.failed',
      'voice.permission.denied',
      'voice.join.failed',
      'spectator.join.failed',
      'replay.opened'
    )
    or p_category is null
    or p_category !~ '^[a-z0-9][a-z0-9._-]{0,63}$'
    or p_duration_ms is not null
      and p_duration_ms not between 0 and 300000
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_ANALYTICS_EVENT';
  end if;

  if (
      p_event_type operator(pg_catalog.=) 'join.failed'
      and p_category not in (
        'not_found', 'closed', 'started', 'full', 'nickname_taken',
        'network', 'invalid', 'unauthorized', 'unknown'
      )
    )
    or (
      p_event_type operator(pg_catalog.=) 'reconnect.failed'
      and p_category not in (
        'not_member', 'session_conflict', 'network', 'unauthorized', 'unknown'
      )
    )
    or (
      p_event_type operator(pg_catalog.=) 'voice.permission.denied'
      and p_category not in ('denied', 'dismissed', 'device_missing', 'unknown')
    )
    or (
      p_event_type operator(pg_catalog.=) 'voice.join.failed'
      and p_category not in (
        'full', 'disabled', 'removed', 'unsupported', 'network',
        'turn_unavailable', 'unknown'
      )
    )
    or (
      p_event_type operator(pg_catalog.=) 'spectator.join.failed'
      and p_category not in (
        'unavailable', 'role_conflict', 'full', 'name_taken',
        'network', 'unauthorized', 'invalid', 'unknown'
      )
    )
    or (
      p_event_type operator(pg_catalog.=) 'replay.opened'
      and p_category not in ('participant', 'public')
    )
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_ANALYTICS_EVENT';
  end if;

  select pg_catalog.count(*)::pg_catalog.integer into v_recent_count
  from public.roomroast_client_analytics_events as analytics_event
  where analytics_event.auth_user_id operator(pg_catalog.=) v_auth_user_id
    and analytics_event.occurred_at operator(pg_catalog.>=)
      (pg_catalog.clock_timestamp() operator(pg_catalog.-) interval '10 minutes');
  if v_recent_count operator(pg_catalog.>=) 60 then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ANALYTICS_RATE_LIMITED';
  end if;

  if p_room_code is not null then
    v_code := public.roomroast_normalize_room_code(p_room_code);
    if v_code ~ '^[A-HJ-NP-Z2-9]{6}$' then
      select room.id into v_room_id
      from public.roomroast_rooms as room
      where room.code operator(pg_catalog.=) v_code
        and (
          exists (
            select 1
            from public.roomroast_player_identities as identity
            where identity.room_id operator(pg_catalog.=) room.id
              and identity.auth_user_id operator(pg_catalog.=) v_auth_user_id
          )
          or public.roomroast_is_active_spectator(room.id, v_auth_user_id)
        );
    end if;
  end if;

  insert into public.roomroast_client_analytics_events (
    event_id,
    auth_user_id,
    room_id,
    event_type,
    category,
    duration_ms
  ) values (
    p_event_id,
    v_auth_user_id,
    v_room_id,
    p_event_type,
    p_category,
    p_duration_ms
  )
  on conflict (auth_user_id, event_id) do nothing
  returning id into v_inserted;

  return pg_catalog.jsonb_build_object(
    'accepted', true,
    'duplicate', v_inserted is null
  );
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_get_analytics_dashboard(
  p_from pg_catalog.timestamptz,
  p_to pg_catalog.timestamptz
)
returns pg_catalog.jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  v_rooms_created pg_catalog.integer;
  v_games_started pg_catalog.integer;
  v_games_completed pg_catalog.integer;
  v_average_players pg_catalog.numeric;
  v_average_rounds pg_catalog.numeric;
  v_median_answer_time pg_catalog.integer;
  v_returning_users pg_catalog.integer;
  v_period_users pg_catalog.integer;
  v_reconnect_succeeded pg_catalog.integer;
  v_reconnect_failed pg_catalog.integer;
  v_voice_requested pg_catalog.integer;
  v_voice_joined pg_catalog.integer;
  v_voice_reconnect_started pg_catalog.integer;
  v_voice_reconnect_succeeded pg_catalog.integer;
  v_voice_degraded pg_catalog.integer;
  v_voice_permission_denied pg_catalog.integer;
  v_voice_join_failed pg_catalog.integer;
  v_spectator_joins pg_catalog.integer;
  v_replay_opens pg_catalog.integer;
  v_ai_requested pg_catalog.integer;
  v_ai_produced pg_catalog.integer;
  v_ai_rejected pg_catalog.integer;
  v_ai_fallbacks pg_catalog.integer;
  v_ai_median_latency pg_catalog.integer;
  v_daily pg_catalog.jsonb;
  v_modes pg_catalog.jsonb;
  v_errors pg_catalog.jsonb;
  v_canonical_last_day pg_catalog.integer;
  v_client_failures_last_day pg_catalog.integer;
  v_latest_event_at pg_catalog.timestamptz;
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
begin
  if p_from is null
    or p_to is null
    or p_to operator(pg_catalog.<=) p_from
    or p_to operator(pg_catalog.>) (
      v_now operator(pg_catalog.+) interval '5 minutes'
    )
    or p_to operator(pg_catalog.-) p_from operator(pg_catalog.>) interval '366 days'
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_ANALYTICS_RANGE';
  end if;

  select pg_catalog.count(*)::pg_catalog.integer into v_rooms_created
  from public.roomroast_rooms as room
  where room.created_at operator(pg_catalog.>=) p_from
    and room.created_at operator(pg_catalog.<) p_to;

  select
    pg_catalog.count(distinct event.match_id)
      filter (where event.event_type operator(pg_catalog.=) 'game.started')::pg_catalog.integer,
    pg_catalog.count(distinct event.match_id)
      filter (where event.event_type operator(pg_catalog.=) 'game.completed')::pg_catalog.integer
  into v_games_started, v_games_completed
  from public.roomroast_domain_events as event
  where event.server_timestamp operator(pg_catalog.>=) p_from
    and event.server_timestamp operator(pg_catalog.<) p_to
    and event.event_type in ('game.started', 'game.completed');

  select coalesce(
    pg_catalog.round(pg_catalog.avg(
      (event.metadata->>'eligiblePlayerCount')::pg_catalog.numeric
    ), 2),
    0
  ) into v_average_players
  from public.roomroast_domain_events as event
  where event.server_timestamp operator(pg_catalog.>=) p_from
    and event.server_timestamp operator(pg_catalog.<) p_to
    and event.event_type operator(pg_catalog.=) 'round.started'
    and event.metadata->>'questionIndex' operator(pg_catalog.=) '0'
    and event.metadata->>'eligiblePlayerCount' ~ '^[0-9]{1,3}$';

  select coalesce(pg_catalog.round(pg_catalog.avg(round_count), 2), 0)
    into v_average_rounds
  from (
    select completed.match_id, pg_catalog.count(round_event.event_id)::pg_catalog.numeric as round_count
    from public.roomroast_domain_events as completed
    left join public.roomroast_domain_events as round_event
      on round_event.match_id operator(pg_catalog.=) completed.match_id
     and round_event.event_type operator(pg_catalog.=) 'round.completed'
    where completed.event_type operator(pg_catalog.=) 'game.completed'
      and completed.server_timestamp operator(pg_catalog.>=) p_from
      and completed.server_timestamp operator(pg_catalog.<) p_to
    group by completed.match_id
  ) as completed_rounds;

  select coalesce(
    pg_catalog.percentile_disc(0.5) within group (
      order by (event.metadata->>'responseMs')::pg_catalog.integer
    ),
    0
  ) into v_median_answer_time
  from public.roomroast_domain_events as event
  where event.server_timestamp operator(pg_catalog.>=) p_from
    and event.server_timestamp operator(pg_catalog.<) p_to
    and event.event_type operator(pg_catalog.=) 'answer.accepted'
    and event.metadata->>'responseMs' ~ '^[0-9]{1,9}$';

  with period_players as (
    select
      identity.auth_user_id,
      pg_catalog.min(player.joined_at) as first_join
    from public.roomroast_player_identities as identity
    join public.roomroast_players as player
      on player.room_id operator(pg_catalog.=) identity.room_id
     and player.id operator(pg_catalog.=) identity.player_id
    where player.joined_at operator(pg_catalog.>=) p_from
      and player.joined_at operator(pg_catalog.<) p_to
      and not player.is_bot
    group by identity.auth_user_id
  )
  select
    pg_catalog.count(*)::pg_catalog.integer,
    pg_catalog.count(*) filter (
      where exists (
        select 1
        from public.roomroast_player_identities as prior_identity
        join public.roomroast_players as prior_player
          on prior_player.room_id operator(pg_catalog.=) prior_identity.room_id
         and prior_player.id operator(pg_catalog.=) prior_identity.player_id
        where prior_identity.auth_user_id operator(pg_catalog.=) period.auth_user_id
          and prior_player.joined_at operator(pg_catalog.<) period.first_join
          and prior_player.joined_at operator(pg_catalog.>=)
            (period.first_join operator(pg_catalog.-) interval '30 days')
      )
    )::pg_catalog.integer
  into v_period_users, v_returning_users
  from period_players as period;

  select
    pg_catalog.count(*) filter (
      where event.event_type operator(pg_catalog.=) 'player.reconnected'
    )::pg_catalog.integer
  into v_reconnect_succeeded
  from public.roomroast_domain_events as event
  where event.server_timestamp operator(pg_catalog.>=) p_from
    and event.server_timestamp operator(pg_catalog.<) p_to
    and event.event_type operator(pg_catalog.=) 'player.reconnected';

  select pg_catalog.count(*)::pg_catalog.integer into v_reconnect_failed
  from public.roomroast_client_analytics_events as event
  where event.occurred_at operator(pg_catalog.>=) p_from
    and event.occurred_at operator(pg_catalog.<) p_to
    and event.event_type operator(pg_catalog.=) 'reconnect.failed';

  select
    pg_catalog.count(*) filter (
      where event.event_type operator(pg_catalog.=) 'voice.join.requested'
    )::pg_catalog.integer,
    pg_catalog.count(*) filter (
      where event.event_type operator(pg_catalog.=) 'voice.joined'
    )::pg_catalog.integer,
    pg_catalog.count(*) filter (
      where event.event_type operator(pg_catalog.=) 'voice.reconnect.started'
    )::pg_catalog.integer,
    pg_catalog.count(*) filter (
      where event.event_type operator(pg_catalog.=) 'voice.reconnect.succeeded'
    )::pg_catalog.integer,
    pg_catalog.count(*) filter (
      where event.event_type operator(pg_catalog.=) 'voice.connection.degraded'
    )::pg_catalog.integer,
    pg_catalog.count(*) filter (
      where event.event_type operator(pg_catalog.=) 'spectator.joined'
    )::pg_catalog.integer
  into
    v_voice_requested,
    v_voice_joined,
    v_voice_reconnect_started,
    v_voice_reconnect_succeeded,
    v_voice_degraded,
    v_spectator_joins
  from public.roomroast_domain_events as event
  where event.server_timestamp operator(pg_catalog.>=) p_from
    and event.server_timestamp operator(pg_catalog.<) p_to
    and event.event_type in (
      'voice.join.requested',
      'voice.joined',
      'voice.reconnect.started',
      'voice.reconnect.succeeded',
      'voice.connection.degraded',
      'spectator.joined'
    );

  select
    pg_catalog.count(*) filter (
      where event.event_type operator(pg_catalog.=) 'voice.permission.denied'
    )::pg_catalog.integer,
    pg_catalog.count(*) filter (
      where event.event_type operator(pg_catalog.=) 'voice.join.failed'
    )::pg_catalog.integer,
    pg_catalog.count(*) filter (
      where event.event_type operator(pg_catalog.=) 'replay.opened'
    )::pg_catalog.integer
  into v_voice_permission_denied, v_voice_join_failed, v_replay_opens
  from public.roomroast_client_analytics_events as event
  where event.occurred_at operator(pg_catalog.>=) p_from
    and event.occurred_at operator(pg_catalog.<) p_to
    and event.event_type in (
      'voice.permission.denied',
      'voice.join.failed',
      'replay.opened'
    );

  select
    pg_catalog.count(*) filter (
      where event.event_type operator(pg_catalog.=) 'ai.commentary.requested'
    )::pg_catalog.integer,
    pg_catalog.count(*) filter (
      where event.event_type operator(pg_catalog.=) 'ai.commentary.produced'
    )::pg_catalog.integer,
    pg_catalog.count(*) filter (
      where event.event_type operator(pg_catalog.=) 'ai.commentary.rejected'
    )::pg_catalog.integer,
    pg_catalog.count(*) filter (
      where event.metadata->>'source' operator(pg_catalog.=) 'fallback'
    )::pg_catalog.integer
  into v_ai_requested, v_ai_produced, v_ai_rejected, v_ai_fallbacks
  from public.roomroast_domain_events as event
  where event.server_timestamp operator(pg_catalog.>=) p_from
    and event.server_timestamp operator(pg_catalog.<) p_to
    and event.event_type in (
      'ai.commentary.requested',
      'ai.commentary.produced',
      'ai.commentary.rejected'
    );

  select coalesce(
    pg_catalog.percentile_disc(0.5) within group (
      order by (event.metadata->>'latencyMs')::pg_catalog.integer
    ),
    0
  ) into v_ai_median_latency
  from public.roomroast_domain_events as event
  where event.server_timestamp operator(pg_catalog.>=) p_from
    and event.server_timestamp operator(pg_catalog.<) p_to
    and event.event_type operator(pg_catalog.=) 'ai.commentary.produced'
    and event.metadata->>'latencyMs' ~ '^[0-9]{1,5}$';

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'date', pg_catalog.to_char(day_bucket.day, 'YYYY-MM-DD'),
        'roomsCreated', day_bucket.rooms_created,
        'gamesStarted', day_bucket.games_started,
        'gamesCompleted', day_bucket.games_completed
      )
      order by day_bucket.day
    ),
    '[]'::pg_catalog.jsonb
  ) into v_daily
  from (
    select
      days.day,
      (
        select pg_catalog.count(*)::pg_catalog.integer
        from public.roomroast_rooms as room
        where room.created_at operator(pg_catalog.>=) days.day
          and room.created_at operator(pg_catalog.<)
            (days.day operator(pg_catalog.+) interval '1 day')
      ) as rooms_created,
      (
        select pg_catalog.count(distinct event.match_id)::pg_catalog.integer
        from public.roomroast_domain_events as event
        where event.event_type operator(pg_catalog.=) 'game.started'
          and event.server_timestamp operator(pg_catalog.>=) days.day
          and event.server_timestamp operator(pg_catalog.<)
            (days.day operator(pg_catalog.+) interval '1 day')
      ) as games_started,
      (
        select pg_catalog.count(distinct event.match_id)::pg_catalog.integer
        from public.roomroast_domain_events as event
        where event.event_type operator(pg_catalog.=) 'game.completed'
          and event.server_timestamp operator(pg_catalog.>=) days.day
          and event.server_timestamp operator(pg_catalog.<)
            (days.day operator(pg_catalog.+) interval '1 day')
      ) as games_completed
    from pg_catalog.generate_series(
      pg_catalog.date_trunc('day', p_from at time zone 'UTC'),
      pg_catalog.date_trunc(
        'day',
        (p_to operator(pg_catalog.-) interval '1 microsecond') at time zone 'UTC'
      ),
      interval '1 day'
    ) as days(day)
  ) as day_bucket;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'mode', mode_count.mode,
        'gamesCreated', mode_count.games_created
      )
      order by mode_count.games_created desc, mode_count.mode
    ),
    '[]'::pg_catalog.jsonb
  ) into v_modes
  from (
    select
      coalesce(room.settings->>'mode', 'unknown') as mode,
      pg_catalog.count(*)::pg_catalog.integer as games_created
    from public.roomroast_rooms as room
    where room.created_at operator(pg_catalog.>=) p_from
      and room.created_at operator(pg_catalog.<) p_to
    group by coalesce(room.settings->>'mode', 'unknown')
    order by games_created desc, mode
    limit 10
  ) as mode_count;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'eventType', error_count.event_type,
        'category', error_count.category,
        'count', error_count.event_count
      )
      order by error_count.event_count desc, error_count.event_type, error_count.category
    ),
    '[]'::pg_catalog.jsonb
  ) into v_errors
  from (
    select
      event.event_type,
      event.category,
      pg_catalog.count(*)::pg_catalog.integer as event_count
    from public.roomroast_client_analytics_events as event
    where event.occurred_at operator(pg_catalog.>=) p_from
      and event.occurred_at operator(pg_catalog.<) p_to
      and event.event_type like '%.failed'
    group by event.event_type, event.category
    order by event_count desc, event.event_type, event.category
    limit 20
  ) as error_count;

  select
    pg_catalog.count(*)::pg_catalog.integer,
    pg_catalog.max(event.server_timestamp)
  into v_canonical_last_day, v_latest_event_at
  from public.roomroast_domain_events as event
  where event.server_timestamp operator(pg_catalog.>=)
    (v_now operator(pg_catalog.-) interval '24 hours');

  select pg_catalog.count(*)::pg_catalog.integer into v_client_failures_last_day
  from public.roomroast_client_analytics_events as event
  where event.occurred_at operator(pg_catalog.>=)
      (v_now operator(pg_catalog.-) interval '24 hours')
    and (
      event.event_type like '%.failed'
      or event.event_type operator(pg_catalog.=) 'voice.permission.denied'
    );

  return pg_catalog.jsonb_build_object(
    'range', pg_catalog.jsonb_build_object(
      'from', p_from,
      'to', p_to
    ),
    'generatedAt', v_now,
    'metrics', pg_catalog.jsonb_build_object(
      'roomsCreated', v_rooms_created,
      'gamesStarted', v_games_started,
      'gamesCompleted', v_games_completed,
      'completionRate', case
        when v_games_started operator(pg_catalog.=) 0 then 0
        else pg_catalog.round(
          v_games_completed::pg_catalog.numeric
          operator(pg_catalog.*) 100
          operator(pg_catalog./) v_games_started,
          2
        )
      end,
      'averagePlayersPerStartedGame', v_average_players,
      'averageRoundsPerCompletedGame', v_average_rounds,
      'medianAnswerTimeMs', v_median_answer_time,
      'returningPlayerRate', case
        when v_period_users operator(pg_catalog.=) 0 then 0
        else pg_catalog.round(
          v_returning_users::pg_catalog.numeric
          operator(pg_catalog.*) 100
          operator(pg_catalog./) v_period_users,
          2
        )
      end
    ),
    'reconnect', pg_catalog.jsonb_build_object(
      'succeeded', v_reconnect_succeeded,
      'failed', v_reconnect_failed,
      'successRate', case
        when v_reconnect_succeeded operator(pg_catalog.+) v_reconnect_failed
          operator(pg_catalog.=) 0
        then 0
        else pg_catalog.round(
          v_reconnect_succeeded::pg_catalog.numeric
          operator(pg_catalog.*) 100
          operator(pg_catalog./) (
            v_reconnect_succeeded operator(pg_catalog.+) v_reconnect_failed
          ),
          2
        )
      end
    ),
    'voice', pg_catalog.jsonb_build_object(
      'joinRequested', v_voice_requested,
      'joined', v_voice_joined,
      'joinSuccessRate', case
        when v_voice_requested operator(pg_catalog.=) 0 then 0
        else pg_catalog.round(
          v_voice_joined::pg_catalog.numeric
          operator(pg_catalog.*) 100
          operator(pg_catalog./) v_voice_requested,
          2
        )
      end,
      'reconnectStarted', v_voice_reconnect_started,
      'reconnectSucceeded', v_voice_reconnect_succeeded,
      'degraded', v_voice_degraded,
      'permissionDenied', v_voice_permission_denied,
      'joinFailed', v_voice_join_failed
    ),
    'spectator', pg_catalog.jsonb_build_object(
      'joins', v_spectator_joins
    ),
    'replay', pg_catalog.jsonb_build_object(
      'opens', v_replay_opens
    ),
    'ai', pg_catalog.jsonb_build_object(
      'requested', v_ai_requested,
      'produced', v_ai_produced,
      'rejected', v_ai_rejected,
      'fallbacks', v_ai_fallbacks,
      'medianLatencyMs', v_ai_median_latency
    ),
    'dailyFunnel', v_daily,
    'popularModes', v_modes,
    'errors', v_errors,
    'health', pg_catalog.jsonb_build_object(
      'canonicalEventsLast24Hours', v_canonical_last_day,
      'clientFailuresLast24Hours', v_client_failures_last_day,
      'latestCanonicalEventAt', v_latest_event_at
    )
  );
end;
$$;

revoke all on function public.roomroast_record_client_analytics(
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.text,
  pg_catalog.text,
  pg_catalog.integer
) from public;
revoke all on function public.roomroast_record_client_analytics(
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.text,
  pg_catalog.text,
  pg_catalog.integer
) from anon;
grant execute on function public.roomroast_record_client_analytics(
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.text,
  pg_catalog.text,
  pg_catalog.integer
) to authenticated;

revoke all on function public.roomroast_get_analytics_dashboard(
  pg_catalog.timestamptz,
  pg_catalog.timestamptz
) from public;
revoke all on function public.roomroast_get_analytics_dashboard(
  pg_catalog.timestamptz,
  pg_catalog.timestamptz
) from anon;
revoke all on function public.roomroast_get_analytics_dashboard(
  pg_catalog.timestamptz,
  pg_catalog.timestamptz
) from authenticated;
grant execute on function public.roomroast_get_analytics_dashboard(
  pg_catalog.timestamptz,
  pg_catalog.timestamptz
) to service_role;

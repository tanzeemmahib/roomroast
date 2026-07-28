-- Completed-match replay access. Canonical events stay private; callers receive
-- a paginated projection without room identifiers or authentication mappings.

create table public.roomroast_replay_shares (
  id pg_catalog.uuid primary key default pg_catalog.gen_random_uuid(),
  room_id pg_catalog.uuid not null,
  match_id pg_catalog.uuid not null,
  created_by_player_id pg_catalog.uuid not null,
  created_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  expires_at pg_catalog.timestamptz not null,
  revoked_at pg_catalog.timestamptz,
  constraint roomroast_replay_shares_room_match_fk
    foreign key (room_id, match_id)
    references public.roomroast_event_streams(room_id, match_id)
    on delete restrict,
  constraint roomroast_replay_shares_creator_fk
    foreign key (room_id, created_by_player_id)
    references public.roomroast_players(room_id, id)
    on delete restrict,
  constraint roomroast_replay_shares_expiry_after_create
    check (expires_at operator(pg_catalog.>) created_at),
  constraint roomroast_replay_shares_revoke_after_create
    check (revoked_at is null or revoked_at operator(pg_catalog.>=) created_at)
);

create unique index roomroast_replay_shares_one_active_match_idx
  on public.roomroast_replay_shares(match_id)
  where revoked_at is null;

create index roomroast_replay_shares_expiry_idx
  on public.roomroast_replay_shares(expires_at)
  where revoked_at is null;

alter table public.roomroast_replay_shares enable row level security;
revoke all privileges on table public.roomroast_replay_shares from public;
revoke all privileges on table public.roomroast_replay_shares from anon;
revoke all privileges on table public.roomroast_replay_shares from authenticated;

create function public.roomroast_can_view_replay(
  p_room_id pg_catalog.uuid,
  p_match_id pg_catalog.uuid,
  p_share_id pg_catalog.uuid
)
returns pg_catalog.boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1
    from public.roomroast_rooms as room
    where room.id operator(pg_catalog.=) p_room_id
      and room.match_id operator(pg_catalog.=) p_match_id
      and room.status operator(pg_catalog.=) 'completed'
      and (
        (
          auth.uid() is not null
          and exists (
            select 1
            from public.roomroast_player_identities as identity
            where identity.room_id operator(pg_catalog.=) room.id
              and identity.auth_user_id operator(pg_catalog.=) auth.uid()
          )
        )
        or
        (
          p_share_id is not null
          and exists (
            select 1
            from public.roomroast_replay_shares as share
            where share.id operator(pg_catalog.=) p_share_id
              and share.room_id operator(pg_catalog.=) room.id
              and share.match_id operator(pg_catalog.=) room.match_id
              and share.revoked_at is null
              and share.expires_at operator(pg_catalog.>) pg_catalog.now()
          )
        )
      )
  );
$$;

create function public.roomroast_get_replay(
  p_match_id pg_catalog.uuid,
  p_share_id pg_catalog.uuid,
  p_after_sequence pg_catalog.bigint,
  p_limit pg_catalog.integer
)
returns pg_catalog.jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  v_room public.roomroast_rooms%rowtype;
  v_match_id pg_catalog.uuid;
  v_share public.roomroast_replay_shares%rowtype;
  v_after pg_catalog.bigint := coalesce(p_after_sequence, 0);
  v_limit pg_catalog.integer := coalesce(p_limit, 100);
  v_events pg_catalog.jsonb;
  v_next_sequence pg_catalog.bigint;
  v_last_sequence pg_catalog.bigint;
  v_started_at pg_catalog.timestamptz;
  v_is_host pg_catalog.boolean := false;
  v_access_mode pg_catalog.text;
begin
  if (p_match_id is null) operator(pg_catalog.=) (p_share_id is null)
    or v_after operator(pg_catalog.<) 0
    or v_limit operator(pg_catalog.<) 1
    or v_limit operator(pg_catalog.>) 200
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_REPLAY_REQUEST';
  end if;

  if p_share_id is not null then
    select share.* into v_share
    from public.roomroast_replay_shares as share
    where share.id operator(pg_catalog.=) p_share_id
      and share.revoked_at is null
      and share.expires_at operator(pg_catalog.>) pg_catalog.now();
    if not found then
      raise exception using errcode = 'P0001', message = 'ROOMROAST_REPLAY_UNAVAILABLE';
    end if;
    v_match_id := v_share.match_id;
    v_access_mode := 'public';
  else
    v_match_id := p_match_id;
    v_access_mode := 'participant';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.match_id operator(pg_catalog.=) v_match_id
    and room.status operator(pg_catalog.=) 'completed';
  if not found
    or not public.roomroast_can_view_replay(v_room.id, v_match_id, p_share_id)
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_REPLAY_UNAVAILABLE';
  end if;

  if auth.uid() is not null then
    select exists (
      select 1
      from public.roomroast_room_identities as identity
      where identity.room_id operator(pg_catalog.=) v_room.id
        and identity.host_auth_user_id operator(pg_catalog.=) auth.uid()
    ) into v_is_host;
  end if;

  select event.server_timestamp into v_started_at
  from public.roomroast_domain_events as event
  where event.match_id operator(pg_catalog.=) v_match_id
    and event.event_type operator(pg_catalog.=) 'game.started'
  order by event.server_sequence
  limit 1;

  select stream.completed_sequence into v_last_sequence
  from public.roomroast_event_streams as stream
  where stream.room_id operator(pg_catalog.=) v_room.id
    and stream.match_id operator(pg_catalog.=) v_match_id;
  if v_last_sequence is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_REPLAY_UNAVAILABLE';
  end if;

  select
    coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'eventId', page.event_id,
          'schemaVersion', page.schema_version,
          'eventType', page.event_type,
          'replayId', case
            when p_share_id is null then page.match_id
            else p_share_id
          end,
          'roundId', page.round_id,
          'serverTimestamp', page.server_timestamp,
          'serverSequence', page.server_sequence,
          'actorId', page.actor_id,
          'correlationId', page.correlation_id,
          'causationId', page.causation_id,
          'metadata', case
            when page.event_type operator(pg_catalog.=) 'room.created'
              then page.metadata operator(pg_catalog.-) array['code', 'quizId']
            when page.event_type in (
              'voice.join.requested',
              'voice.joined',
              'voice.left',
              'voice.muted',
              'voice.reconnect.started',
              'voice.reconnect.succeeded',
              'voice.connection.degraded',
              'voice.participant.removed'
            )
              then page.metadata operator(pg_catalog.-) 'voiceSessionId'
            else page.metadata
          end
        )
        order by page.server_sequence
      ),
      '[]'::pg_catalog.jsonb
    ),
    coalesce(pg_catalog.max(page.server_sequence), v_after)
  into v_events, v_next_sequence
  from (
    select event.*
    from public.roomroast_domain_events as event
    where event.match_id operator(pg_catalog.=) v_match_id
      and event.server_sequence operator(pg_catalog.>) v_after
      and event.server_sequence operator(pg_catalog.<=) v_last_sequence
      and event.retention_until operator(pg_catalog.>) pg_catalog.now()
    order by event.server_sequence
    limit v_limit
  ) as page;

  return pg_catalog.jsonb_build_object(
    'replayId', case when p_share_id is null then v_match_id else p_share_id end,
    'accessMode', v_access_mode,
    'quizTitle', v_room.quiz_title,
    'startedAt', coalesce(v_started_at, v_room.created_at),
    'completedAt', v_room.updated_at,
    'eventCount', coalesce(v_last_sequence, 0),
    'events', v_events,
    'nextSequence', v_next_sequence,
    'hasMore', v_next_sequence operator(pg_catalog.<) coalesce(v_last_sequence, 0),
    'canShare', v_is_host,
    'activeShareId', case
      when v_is_host then (
        select share.id
        from public.roomroast_replay_shares as share
        where share.match_id operator(pg_catalog.=) v_match_id
          and share.revoked_at is null
          and share.expires_at operator(pg_catalog.>) pg_catalog.now()
        order by share.created_at desc
        limit 1
      )
      else null
    end
  );
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_list_my_replays(
  p_before pg_catalog.timestamptz,
  p_limit pg_catalog.integer
)
returns pg_catalog.jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  v_auth_user_id pg_catalog.uuid := auth.uid();
  v_limit pg_catalog.integer := coalesce(p_limit, 20);
  v_items pg_catalog.jsonb;
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_limit operator(pg_catalog.<) 1 or v_limit operator(pg_catalog.>) 50 then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_REPLAY_REQUEST';
  end if;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'matchId', item.match_id,
        'quizTitle', item.quiz_title,
        'completedAt', item.completed_at,
        'displayName', item.display_name,
        'score', item.score,
        'isHost', item.is_host
      )
      order by item.completed_at desc, item.match_id
    ),
    '[]'::pg_catalog.jsonb
  ) into v_items
  from (
    select
      room.match_id,
      room.quiz_title,
      room.updated_at as completed_at,
      player.display_name,
      player.score,
      room_identity.host_auth_user_id operator(pg_catalog.=) v_auth_user_id as is_host
    from public.roomroast_rooms as room
    join public.roomroast_player_identities as identity
      on identity.room_id operator(pg_catalog.=) room.id
     and identity.auth_user_id operator(pg_catalog.=) v_auth_user_id
    join public.roomroast_players as player
      on player.room_id operator(pg_catalog.=) identity.room_id
     and player.id operator(pg_catalog.=) identity.player_id
    join public.roomroast_room_identities as room_identity
      on room_identity.room_id operator(pg_catalog.=) room.id
    where room.status operator(pg_catalog.=) 'completed'
      and (p_before is null or room.updated_at operator(pg_catalog.<) p_before)
    order by room.updated_at desc, room.match_id
    limit v_limit
  ) as item;

  return pg_catalog.jsonb_build_object(
    'items', v_items,
    'nextBefore', (
      select pg_catalog.min((entry->>'completedAt')::pg_catalog.timestamptz)
      from pg_catalog.jsonb_array_elements(v_items) as entry
    )
  );
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_set_replay_share(
  p_match_id pg_catalog.uuid,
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
  v_room public.roomroast_rooms%rowtype;
  v_host_player_id pg_catalog.uuid;
  v_share_id pg_catalog.uuid;
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if p_match_id is null or p_enabled is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_REPLAY_REQUEST';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.match_id operator(pg_catalog.=) p_match_id
    and room.status operator(pg_catalog.=) 'completed'
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_REPLAY_UNAVAILABLE';
  end if;

  select player.id into v_host_player_id
  from public.roomroast_room_identities as room_identity
  join public.roomroast_player_identities as player_identity
    on player_identity.room_id operator(pg_catalog.=) room_identity.room_id
   and player_identity.auth_user_id operator(pg_catalog.=) room_identity.host_auth_user_id
  join public.roomroast_players as player
    on player.room_id operator(pg_catalog.=) player_identity.room_id
   and player.id operator(pg_catalog.=) player_identity.player_id
  where room_identity.room_id operator(pg_catalog.=) v_room.id
    and room_identity.host_auth_user_id operator(pg_catalog.=) v_auth_user_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_HOST';
  end if;

  update public.roomroast_replay_shares
  set revoked_at = v_now
  where match_id operator(pg_catalog.=) v_room.match_id
    and revoked_at is null;

  if p_enabled then
    insert into public.roomroast_replay_shares (
      room_id,
      match_id,
      created_by_player_id,
      created_at,
      expires_at
    ) values (
      v_room.id,
      v_room.match_id,
      v_host_player_id,
      v_now,
      v_now operator(pg_catalog.+) interval '30 days'
    )
    returning id into v_share_id;
  end if;

  return pg_catalog.jsonb_build_object(
    'enabled', p_enabled,
    'shareId', v_share_id,
    'expiresAt', case
      when v_share_id is null then null
      else v_now operator(pg_catalog.+) interval '30 days'
    end
  );
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

revoke all on function public.roomroast_can_view_replay(
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.uuid
) from public;
revoke all on function public.roomroast_can_view_replay(
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.uuid
) from anon;
revoke all on function public.roomroast_can_view_replay(
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.uuid
) from authenticated;

revoke all on function public.roomroast_get_replay(
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.bigint,
  pg_catalog.integer
) from public;
revoke all on function public.roomroast_get_replay(
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.bigint,
  pg_catalog.integer
) from anon;
revoke all on function public.roomroast_list_my_replays(
  pg_catalog.timestamptz,
  pg_catalog.integer
) from public;
revoke all on function public.roomroast_list_my_replays(
  pg_catalog.timestamptz,
  pg_catalog.integer
) from anon;
revoke all on function public.roomroast_set_replay_share(
  pg_catalog.uuid,
  pg_catalog.boolean
) from public;
revoke all on function public.roomroast_set_replay_share(
  pg_catalog.uuid,
  pg_catalog.boolean
) from anon;

grant execute on function public.roomroast_get_replay(
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.bigint,
  pg_catalog.integer
) to anon;
grant execute on function public.roomroast_get_replay(
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.bigint,
  pg_catalog.integer
) to authenticated;
grant execute on function public.roomroast_list_my_replays(
  pg_catalog.timestamptz,
  pg_catalog.integer
) to authenticated;
grant execute on function public.roomroast_set_replay_share(
  pg_catalog.uuid,
  pg_catalog.boolean
) to authenticated;

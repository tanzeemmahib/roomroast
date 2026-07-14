-- RoomRoast authenticated room lifecycle controls.
-- Requires 20260712190000_roomroast_room_lifecycle_rpcs.sql.
-- This migration is additive, touches only RoomRoast-prefixed objects, and
-- intentionally does not begin question delivery or gameplay progression.

create function public.roomroast_start_game(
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
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$'
    or coalesce(p_expected_phase, '') <> 'lobby'
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_START_REQUEST';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code = v_code
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_UNAVAILABLE';
  end if;

  select player.* into v_actor
  from public.roomroast_players as player
  join public.roomroast_player_identities as identity
    on identity.room_id = player.room_id
   and identity.player_id = player.id
  where player.room_id = v_room.id
    and identity.auth_user_id = v_auth_user_id
    and player.left_at is null
    and not player.is_bot
  for update of player;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_MEMBER';
  end if;

  select exists (
    select 1
    from public.roomroast_room_identities as identity
    where identity.room_id = v_room.id
      and identity.host_auth_user_id = v_auth_user_id
  ) into v_is_host;

  if not v_is_host then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_HOST';
  end if;

  if v_room.status in ('completed', 'closed') or v_room.phase = 'final' then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_CLOSED';
  end if;
  if v_room.status <> 'open' or v_room.phase <> p_expected_phase then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_STARTED';
  end if;

  select
    pg_catalog.count(*)::pg_catalog.integer,
    (pg_catalog.count(*) filter (where player.ready))::pg_catalog.integer
  into v_active_player_count, v_ready_player_count
  from public.roomroast_players as player
  where player.room_id = v_room.id
    and player.left_at is null;

  if v_active_player_count < 2 or v_ready_player_count <> v_active_player_count then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_ENOUGH_PLAYERS';
  end if;

  -- Starting marks the room as in progress without publishing a question,
  -- creating a timer, or advancing gameplay. A later gameplay checkpoint owns
  -- the transition out of the lobby phase.
  update public.roomroast_rooms
  set status = 'in_progress',
      updated_at = pg_catalog.now(),
      version = version + 1
  where id = v_room.id
    and status = 'open'
    and phase = p_expected_phase
  returning * into v_room;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_STARTED';
  end if;

  return pg_catalog.jsonb_build_object(
    'room', pg_catalog.jsonb_build_object(
      'code', v_room.code,
      'status', v_room.status,
      'phase', v_room.phase,
      'updatedAt', (extract(epoch from v_room.updated_at) * 1000)::pg_catalog.bigint,
      'version', v_room.version,
      'activePlayerCount', v_active_player_count
    )
  );
end;
$$;

create function public.roomroast_leave_room(p_room_code pg_catalog.text)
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
  v_other_active_count pg_catalog.integer;
  v_active_player_count pg_catalog.integer;
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_LEAVE_REQUEST';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code = v_code
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_UNAVAILABLE';
  end if;

  select player.* into v_player
  from public.roomroast_players as player
  join public.roomroast_player_identities as identity
    on identity.room_id = player.room_id
   and identity.player_id = player.id
  where player.room_id = v_room.id
    and identity.auth_user_id = v_auth_user_id
    and not player.is_bot
  for update of player;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_MEMBER';
  end if;

  select exists (
    select 1
    from public.roomroast_room_identities as identity
    where identity.room_id = v_room.id
      and identity.host_auth_user_id = v_auth_user_id
  ) into v_is_host;

  -- A repeated leave returns the already-final state without reviving or
  -- rewriting the membership. Normalize presence-only metadata in case an
  -- older departed row predates this RPC's disconnected-state invariant.
  if v_player.left_at is not null then
    if v_player.connection_state <> 'disconnected' then
      update public.roomroast_players
      set connection_state = 'disconnected',
          last_seen_at = pg_catalog.now()
      where room_id = v_room.id
        and id = v_player.id
        and left_at is not null
      returning * into v_player;
    end if;

    select pg_catalog.count(*)::pg_catalog.integer into v_active_player_count
    from public.roomroast_players as player
    where player.room_id = v_room.id
      and player.left_at is null;

    return pg_catalog.jsonb_build_object(
      'roomCode', v_room.code,
      'playerId', v_player.id,
      'leftAt', (extract(epoch from v_player.left_at) * 1000)::pg_catalog.bigint,
      'connectionState', v_player.connection_state,
      'roomStatus', v_room.status,
      'host', v_is_host,
      'activePlayerCount', v_active_player_count
    );
  end if;

  if v_is_host then
    -- The host can close an empty waiting room, but cannot orphan a room that
    -- has other active members or has already entered/finished gameplay.
    if v_room.status <> 'open' or v_room.phase <> 'lobby' then
      raise exception using errcode = 'P0001', message = 'ROOMROAST_HOST_CANNOT_LEAVE';
    end if;

    select pg_catalog.count(*)::pg_catalog.integer into v_other_active_count
    from public.roomroast_players as player
    where player.room_id = v_room.id
      and player.left_at is null
      and player.id <> v_player.id;

    if v_other_active_count > 0 then
      raise exception using errcode = 'P0001', message = 'ROOMROAST_HOST_CANNOT_LEAVE';
    end if;
  end if;

  update public.roomroast_players
  set connection_state = 'disconnected',
      last_seen_at = pg_catalog.now(),
      left_at = pg_catalog.now()
  where room_id = v_room.id
    and id = v_player.id
    and left_at is null
  returning * into v_player;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_MEMBER';
  end if;

  if v_is_host then
    update public.roomroast_rooms
    set status = 'closed',
        host_connection_state = 'disconnected',
        host_last_seen_at = pg_catalog.now(),
        updated_at = pg_catalog.now(),
        version = version + 1
    where id = v_room.id
    returning * into v_room;
  else
    update public.roomroast_rooms
    set updated_at = pg_catalog.now(),
        version = version + 1
    where id = v_room.id
    returning * into v_room;
  end if;

  select pg_catalog.count(*)::pg_catalog.integer into v_active_player_count
  from public.roomroast_players as player
  where player.room_id = v_room.id
    and player.left_at is null;

  return pg_catalog.jsonb_build_object(
    'roomCode', v_room.code,
    'playerId', v_player.id,
    'leftAt', (extract(epoch from v_player.left_at) * 1000)::pg_catalog.bigint,
    'connectionState', v_player.connection_state,
    'roomStatus', v_room.status,
    'host', v_is_host,
    'activePlayerCount', v_active_player_count
  );
end;
$$;

create function public.roomroast_update_connection(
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
  v_room public.roomroast_rooms%rowtype;
  v_player public.roomroast_players%rowtype;
  v_is_host pg_catalog.boolean;
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$'
    or p_connection_state is null
    or p_connection_state not in ('connected', 'disconnected')
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_CONNECTION_REQUEST';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code = v_code
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_UNAVAILABLE';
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
  for update of player;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_MEMBER';
  end if;

  select exists (
    select 1
    from public.roomroast_room_identities as identity
    where identity.room_id = v_room.id
      and identity.host_auth_user_id = v_auth_user_id
  ) into v_is_host;

  update public.roomroast_players
  set connection_state = p_connection_state,
      last_seen_at = pg_catalog.now()
  where room_id = v_room.id
    and id = v_player.id
    and left_at is null
  returning * into v_player;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_MEMBER';
  end if;

  if v_is_host then
    update public.roomroast_rooms
    set host_connection_state = p_connection_state,
        host_last_seen_at = pg_catalog.now(),
        updated_at = pg_catalog.now(),
        version = version + 1
    where id = v_room.id
    returning * into v_room;
  end if;

  return pg_catalog.jsonb_build_object(
    'roomCode', v_room.code,
    'roomStatus', v_room.status,
    'host', v_is_host,
    'player', pg_catalog.jsonb_build_object(
      'id', v_player.id,
      'nickname', v_player.display_name,
      'avatarId', v_player.avatar_id,
      'connectionState', v_player.connection_state,
      'lastSeenAt', (extract(epoch from v_player.last_seen_at) * 1000)::pg_catalog.bigint
    )
  );
end;
$$;

revoke all on function public.roomroast_start_game(pg_catalog.text, pg_catalog.text) from public;
revoke all on function public.roomroast_start_game(pg_catalog.text, pg_catalog.text) from anon;
revoke all on function public.roomroast_leave_room(pg_catalog.text) from public;
revoke all on function public.roomroast_leave_room(pg_catalog.text) from anon;
revoke all on function public.roomroast_update_connection(pg_catalog.text, pg_catalog.text) from public;
revoke all on function public.roomroast_update_connection(pg_catalog.text, pg_catalog.text) from anon;

grant execute on function public.roomroast_start_game(pg_catalog.text, pg_catalog.text) to authenticated;
grant execute on function public.roomroast_leave_room(pg_catalog.text) to authenticated;
grant execute on function public.roomroast_update_connection(pg_catalog.text, pg_catalog.text) to authenticated;

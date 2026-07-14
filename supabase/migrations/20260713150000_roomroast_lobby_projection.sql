-- RoomRoast participant-safe authoritative lobby projection.
-- Requires 20260713120000_roomroast_room_lifecycle_controls.sql.
-- This migration is additive and exposes no private identity mapping.

create function public.roomroast_get_lobby_state(p_room_code pg_catalog.text)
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
  v_host_player_id pg_catalog.uuid;
  v_players pg_catalog.jsonb;
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_CODE';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code = v_code;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_NOT_FOUND';
  end if;

  if not public.roomroast_is_room_member(v_room.id) then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_MEMBER';
  end if;

  -- Ownership remains private. Resolve it to the host's public player ID only
  -- after proving that the caller is an active participant in this room.
  select player.id into v_host_player_id
  from public.roomroast_room_identities as room_identity
  join public.roomroast_player_identities as player_identity
    on player_identity.room_id = room_identity.room_id
   and player_identity.auth_user_id = room_identity.host_auth_user_id
  join public.roomroast_players as player
    on player.room_id = player_identity.room_id
   and player.id = player_identity.player_id
  where room_identity.room_id = v_room.id
    and player.left_at is null
    and not player.is_bot;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_HOST_PLAYER_UNAVAILABLE';
  end if;

  select pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'id', player.id,
      'nickname', player.display_name,
      'avatarId', player.avatar_id,
      'connectionState', player.connection_state,
      'lastSeenAt', player.last_seen_at
    ) order by player.joined_at, player.id
  ) into v_players
  from public.roomroast_players as player
  where player.room_id = v_room.id
    and player.left_at is null;

  if v_players is null then
    v_players := pg_catalog.jsonb_build_array();
  end if;

  return pg_catalog.jsonb_build_object(
    'room', pg_catalog.jsonb_build_object(
      'code', v_room.code,
      'status', v_room.status,
      'phase', v_room.phase,
      'settings', v_room.settings,
      'hostPlayerId', v_host_player_id,
      'players', v_players
    )
  );
exception
  when sqlstate 'P0001' then
    raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

revoke all on function public.roomroast_get_lobby_state(pg_catalog.text) from public;
revoke all on function public.roomroast_get_lobby_state(pg_catalog.text) from anon;
grant execute on function public.roomroast_get_lobby_state(pg_catalog.text) to authenticated;

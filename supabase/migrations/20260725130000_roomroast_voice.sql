-- Secure, room-scoped WebRTC signalling and voice-session metadata.
-- Audio never enters PostgreSQL. The signal table is a short-lived transport
-- for directed SDP/ICE coordination and is not an authoritative media plane.

alter table public.roomroast_rooms
  add column voice_enabled pg_catalog.boolean not null default false,
  add column voice_channel_id pg_catalog.uuid not null default pg_catalog.gen_random_uuid(),
  add constraint roomroast_rooms_voice_channel_id_key unique (voice_channel_id);

create table public.roomroast_voice_sessions (
  id pg_catalog.uuid primary key default pg_catalog.gen_random_uuid(),
  room_id pg_catalog.uuid not null,
  player_id pg_catalog.uuid not null,
  client_instance_id pg_catalog.uuid not null,
  status pg_catalog.text not null default 'joining'
    check (status in (
      'joining',
      'active',
      'reconnecting',
      'degraded',
      'left',
      'replaced',
      'removed',
      'expired'
    )),
  joined_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  activated_at pg_catalog.timestamptz,
  last_heartbeat_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  expires_at pg_catalog.timestamptz not null,
  ended_at pg_catalog.timestamptz,
  end_reason pg_catalog.text
    check (end_reason is null or end_reason in (
      'left',
      'replaced',
      'removed',
      'expired',
      'room-disabled',
      'room-ended'
    )),
  last_signal_sequence pg_catalog.bigint not null default 0
    check (last_signal_sequence operator(pg_catalog.>=) 0),
  signal_window_started_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  signal_window_count pg_catalog.integer not null default 0
    check (signal_window_count between 0 and 80),
  description_window_count pg_catalog.integer not null default 0
    check (description_window_count between 0 and 12),
  constraint roomroast_voice_sessions_room_player_fk
    foreign key (room_id, player_id)
    references public.roomroast_players(room_id, id)
    on delete restrict,
  constraint roomroast_voice_sessions_room_id_id_key unique (room_id, id),
  constraint roomroast_voice_sessions_client_instance_key
    unique (room_id, player_id, client_instance_id),
  constraint roomroast_voice_sessions_expiry_after_join
    check (expires_at operator(pg_catalog.>) joined_at),
  constraint roomroast_voice_sessions_end_consistency
    check (
      (status in ('joining', 'active', 'reconnecting', 'degraded') and ended_at is null and end_reason is null)
      or
      (status in ('left', 'replaced', 'removed', 'expired') and ended_at is not null and end_reason is not null)
    )
);

create unique index roomroast_voice_sessions_one_live_player_idx
  on public.roomroast_voice_sessions(room_id, player_id)
  where status in ('joining', 'active', 'reconnecting', 'degraded');

create index roomroast_voice_sessions_room_status_idx
  on public.roomroast_voice_sessions(room_id, status, joined_at);

create index roomroast_voice_sessions_expiry_idx
  on public.roomroast_voice_sessions(expires_at)
  where status in ('joining', 'active', 'reconnecting', 'degraded');

create table public.roomroast_voice_restrictions (
  room_id pg_catalog.uuid not null,
  player_id pg_catalog.uuid not null,
  muted_by_host pg_catalog.boolean not null default false,
  removed_from_voice pg_catalog.boolean not null default false,
  updated_by_player_id pg_catalog.uuid not null,
  updated_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (room_id, player_id),
  constraint roomroast_voice_restrictions_player_fk
    foreign key (room_id, player_id)
    references public.roomroast_players(room_id, id)
    on delete restrict,
  constraint roomroast_voice_restrictions_actor_fk
    foreign key (room_id, updated_by_player_id)
    references public.roomroast_players(room_id, id)
    on delete restrict
);

create table public.roomroast_voice_signals (
  id pg_catalog.uuid primary key,
  schema_version pg_catalog.smallint not null default 1
    check (schema_version operator(pg_catalog.=) 1),
  room_id pg_catalog.uuid not null,
  sender_session_id pg_catalog.uuid not null,
  recipient_session_id pg_catalog.uuid not null,
  kind pg_catalog.text not null
    check (kind in ('offer', 'answer', 'ice-candidate', 'renegotiate', 'ice-restart', 'bye')),
  payload pg_catalog.jsonb not null
    check (pg_catalog.jsonb_typeof(payload) operator(pg_catalog.=) 'object')
    check (pg_catalog.octet_length(payload::pg_catalog.text) operator(pg_catalog.<=) 65536),
  server_sequence pg_catalog.bigint not null
    check (server_sequence operator(pg_catalog.>) 0),
  correlation_id pg_catalog.uuid not null,
  created_at pg_catalog.timestamptz not null default pg_catalog.clock_timestamp(),
  expires_at pg_catalog.timestamptz not null,
  constraint roomroast_voice_signals_sender_fk
    foreign key (room_id, sender_session_id)
    references public.roomroast_voice_sessions(room_id, id)
    on delete restrict,
  constraint roomroast_voice_signals_recipient_fk
    foreign key (room_id, recipient_session_id)
    references public.roomroast_voice_sessions(room_id, id)
    on delete restrict,
  constraint roomroast_voice_signals_no_self
    check (sender_session_id operator(pg_catalog.<>) recipient_session_id),
  constraint roomroast_voice_signals_sender_sequence_key
    unique (sender_session_id, server_sequence),
  constraint roomroast_voice_signals_expiry_after_create
    check (expires_at operator(pg_catalog.>) created_at)
);

create index roomroast_voice_signals_recipient_created_idx
  on public.roomroast_voice_signals(recipient_session_id, created_at, server_sequence);

create index roomroast_voice_signals_expiry_idx
  on public.roomroast_voice_signals(expires_at);

alter table public.roomroast_voice_sessions enable row level security;
alter table public.roomroast_voice_restrictions enable row level security;
alter table public.roomroast_voice_signals enable row level security;

revoke all privileges on table public.roomroast_voice_sessions from public;
revoke all privileges on table public.roomroast_voice_sessions from anon;
revoke all privileges on table public.roomroast_voice_sessions from authenticated;
revoke all privileges on table public.roomroast_voice_restrictions from public;
revoke all privileges on table public.roomroast_voice_restrictions from anon;
revoke all privileges on table public.roomroast_voice_restrictions from authenticated;
revoke all privileges on table public.roomroast_voice_signals from public;
revoke all privileges on table public.roomroast_voice_signals from anon;
revoke all privileges on table public.roomroast_voice_signals from authenticated;

create function public.roomroast_invalidate_voice_room(p_room_id pg_catalog.uuid)
returns pg_catalog.void
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_room_code pg_catalog.text;
begin
  select room.code into v_room_code
  from public.roomroast_rooms as room
  where room.id operator(pg_catalog.=) p_room_id;

  if not found then
    return;
  end if;

  insert into public.roomroast_lobby_invalidations (room_code, revision, invalidated_at)
  values (v_room_code, 1, pg_catalog.clock_timestamp())
  on conflict (room_code) do update
  set revision = public.roomroast_lobby_invalidations.revision operator(pg_catalog.+) 1,
      invalidated_at = excluded.invalidated_at;
end;
$$;

create function public.roomroast_record_voice_session_event()
returns pg_catalog.trigger
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_round_id pg_catalog.uuid;
  v_event_type pg_catalog.text;
begin
  select room.round_id into v_round_id
  from public.roomroast_rooms as room
  where room.id operator(pg_catalog.=) new.room_id;

  if tg_op operator(pg_catalog.=) 'INSERT' then
    perform public.roomroast_append_domain_event(
      new.room_id,
      'voice.joined',
      v_round_id,
      new.player_id,
      new.id,
      null,
      pg_catalog.jsonb_build_object(
        'voiceSessionId', new.id,
        'status', new.status,
        'joinedAt', new.joined_at
      )
    );
  elsif old.status is distinct from new.status then
    if new.status operator(pg_catalog.=) 'reconnecting' then
      v_event_type := 'voice.reconnect.started';
    elsif old.status operator(pg_catalog.=) 'reconnecting'
      and new.status operator(pg_catalog.=) 'active'
    then
      v_event_type := 'voice.reconnect.succeeded';
    elsif new.status operator(pg_catalog.=) 'degraded' then
      v_event_type := 'voice.connection.degraded';
    elsif new.status in ('left', 'replaced', 'removed', 'expired') then
      v_event_type := 'voice.left';
    end if;

    if v_event_type is not null then
      perform public.roomroast_append_domain_event(
        new.room_id,
        v_event_type,
        v_round_id,
        new.player_id,
        new.id,
        null,
        pg_catalog.jsonb_build_object(
          'voiceSessionId', new.id,
          'status', new.status,
          'reason', new.end_reason,
          'changedAt', coalesce(new.ended_at, new.last_heartbeat_at)
        )
      );
    end if;
  end if;

  perform public.roomroast_invalidate_voice_room(new.room_id);
  return null;
end;
$$;

create trigger roomroast_voice_sessions_domain_events
after insert or update of status on public.roomroast_voice_sessions
for each row
execute function public.roomroast_record_voice_session_event();

create function public.roomroast_expire_voice_state(p_room_id pg_catalog.uuid)
returns pg_catalog.void
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $$
declare
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
  v_room public.roomroast_rooms%rowtype;
begin
  select room.* into v_room
  from public.roomroast_rooms as room
  where room.id operator(pg_catalog.=) p_room_id;

  if not found then
    return;
  end if;

  update public.roomroast_voice_sessions
  set status = case
        when not v_room.voice_enabled then 'removed'
        when v_room.status in ('completed', 'closed') then 'removed'
        else 'expired'
      end,
      ended_at = v_now,
      end_reason = case
        when not v_room.voice_enabled then 'room-disabled'
        when v_room.status in ('completed', 'closed') then 'room-ended'
        else 'expired'
      end
  where room_id operator(pg_catalog.=) p_room_id
    and status in ('joining', 'active', 'reconnecting', 'degraded')
    and (
      expires_at operator(pg_catalog.<=) v_now
      or not v_room.voice_enabled
      or v_room.status in ('completed', 'closed')
    );

  delete from public.roomroast_voice_signals
  where room_id operator(pg_catalog.=) p_room_id
    and expires_at operator(pg_catalog.<=) v_now;
end;
$$;

create function public.roomroast_build_voice_state(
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
  v_player public.roomroast_players%rowtype;
  v_is_host pg_catalog.boolean;
  v_restricted pg_catalog.boolean;
  v_session public.roomroast_voice_sessions%rowtype;
  v_participants pg_catalog.jsonb;
begin
  select room.* into v_room
  from public.roomroast_rooms as room
  where room.id operator(pg_catalog.=) p_room_id;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_UNAVAILABLE';
  end if;

  select player.* into v_player
  from public.roomroast_players as player
  join public.roomroast_player_identities as identity
    on identity.room_id operator(pg_catalog.=) player.room_id
   and identity.player_id operator(pg_catalog.=) player.id
  where player.room_id operator(pg_catalog.=) v_room.id
    and identity.auth_user_id operator(pg_catalog.=) p_auth_user_id
    and player.left_at is null
    and not player.is_bot;

  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_A_MEMBER';
  end if;

  select exists (
    select 1
    from public.roomroast_room_identities as identity
    where identity.room_id operator(pg_catalog.=) v_room.id
      and identity.host_auth_user_id operator(pg_catalog.=) p_auth_user_id
  ) into v_is_host;

  select coalesce(restriction.removed_from_voice, false) into v_restricted
  from public.roomroast_voice_restrictions as restriction
  where restriction.room_id operator(pg_catalog.=) v_room.id
    and restriction.player_id operator(pg_catalog.=) v_player.id;
  v_restricted := coalesce(v_restricted, false);

  select session.* into v_session
  from public.roomroast_voice_sessions as session
  where session.room_id operator(pg_catalog.=) v_room.id
    and session.player_id operator(pg_catalog.=) v_player.id
    and session.status in ('joining', 'active', 'reconnecting', 'degraded')
    and session.expires_at operator(pg_catalog.>) pg_catalog.now()
  order by session.joined_at desc, session.id desc
  limit 1;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'playerId', player.id,
        'voiceSessionId', session.id,
        'nickname', player.display_name,
        'avatarId', player.avatar_id,
        'status', session.status,
        'hostMuted', coalesce(restriction.muted_by_host, false),
        'isHost', room_identity.host_auth_user_id operator(pg_catalog.=) player_identity.auth_user_id,
        'isSelf', player.id operator(pg_catalog.=) v_player.id
      )
      order by session.joined_at, session.id
    ),
    '[]'::pg_catalog.jsonb
  ) into v_participants
  from public.roomroast_voice_sessions as session
  join public.roomroast_players as player
    on player.room_id operator(pg_catalog.=) session.room_id
   and player.id operator(pg_catalog.=) session.player_id
  join public.roomroast_player_identities as player_identity
    on player_identity.room_id operator(pg_catalog.=) player.room_id
   and player_identity.player_id operator(pg_catalog.=) player.id
  join public.roomroast_room_identities as room_identity
    on room_identity.room_id operator(pg_catalog.=) session.room_id
  left join public.roomroast_voice_restrictions as restriction
    on restriction.room_id operator(pg_catalog.=) session.room_id
   and restriction.player_id operator(pg_catalog.=) session.player_id
  where session.room_id operator(pg_catalog.=) v_room.id
    and session.status in ('joining', 'active', 'reconnecting', 'degraded')
    and session.expires_at operator(pg_catalog.>) pg_catalog.now()
    and player.left_at is null
    and not player.is_bot
    and not coalesce(restriction.removed_from_voice, false);

  return pg_catalog.jsonb_build_object(
    'roomCode', v_room.code,
    'enabled', v_room.voice_enabled and v_room.status in ('open', 'in_progress'),
    'roomStatus', v_room.status,
    'currentPlayerId', v_player.id,
    'isHost', v_is_host,
    'restricted', v_restricted,
    'maxParticipants', 6,
    'serverNow', pg_catalog.now(),
    'session', case
      when v_session.id is null then null
      else pg_catalog.jsonb_build_object(
        'id', v_session.id,
        'status', v_session.status,
        'expiresAt', v_session.expires_at
      )
    end,
    'participants', v_participants
  );
end;
$$;

create function public.roomroast_get_voice_state(p_room_code pg_catalog.text)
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
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_code operator(pg_catalog.!~) '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INVALID_CODE';
  end if;

  select room.id into v_room_id
  from public.roomroast_rooms as room
  where room.code operator(pg_catalog.=) v_code;
  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_UNAVAILABLE';
  end if;

  perform public.roomroast_expire_voice_state(v_room_id);
  return public.roomroast_build_voice_state(v_room_id, v_auth_user_id);
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_set_voice_enabled(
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
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_code operator(pg_catalog.!~) '^[A-HJ-NP-Z2-9]{6}$' or p_enabled is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_UNAVAILABLE';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code operator(pg_catalog.=) v_code
  for update;
  if not found or v_room.status not in ('open', 'in_progress') then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_UNAVAILABLE';
  end if;
  if not exists (
    select 1
    from public.roomroast_room_identities as identity
    where identity.room_id operator(pg_catalog.=) v_room.id
      and identity.host_auth_user_id operator(pg_catalog.=) v_auth_user_id
  ) then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_HOST';
  end if;

  update public.roomroast_rooms
  set voice_enabled = p_enabled,
      updated_at = pg_catalog.clock_timestamp(),
      version = version operator(pg_catalog.+) 1
  where id operator(pg_catalog.=) v_room.id;

  if not p_enabled then
    perform public.roomroast_expire_voice_state(v_room.id);
  end if;
  perform public.roomroast_invalidate_voice_room(v_room.id);
  return public.roomroast_build_voice_state(v_room.id, v_auth_user_id);
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_join_voice(
  p_room_code pg_catalog.text,
  p_client_instance_id pg_catalog.uuid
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
  v_session public.roomroast_voice_sessions%rowtype;
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
  v_active_count pg_catalog.integer;
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_code operator(pg_catalog.!~) '^[A-HJ-NP-Z2-9]{6}$' or p_client_instance_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_UNAVAILABLE';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code operator(pg_catalog.=) v_code
  for update;
  if not found or v_room.status not in ('open', 'in_progress') then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_UNAVAILABLE';
  end if;
  if not v_room.voice_enabled then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_DISABLED';
  end if;

  perform public.roomroast_expire_voice_state(v_room.id);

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

  if exists (
    select 1
    from public.roomroast_voice_restrictions as restriction
    where restriction.room_id operator(pg_catalog.=) v_room.id
      and restriction.player_id operator(pg_catalog.=) v_player.id
      and restriction.removed_from_voice
  ) then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_RESTRICTED';
  end if;

  select session.* into v_session
  from public.roomroast_voice_sessions as session
  where session.room_id operator(pg_catalog.=) v_room.id
    and session.player_id operator(pg_catalog.=) v_player.id
    and session.client_instance_id operator(pg_catalog.=) p_client_instance_id
    and session.status in ('joining', 'active', 'reconnecting', 'degraded')
    and session.expires_at operator(pg_catalog.>) v_now
  for update;

  if found then
    update public.roomroast_voice_sessions
    set last_heartbeat_at = v_now,
        expires_at = v_now operator(pg_catalog.+) interval '45 seconds'
    where id operator(pg_catalog.=) v_session.id;
    return public.roomroast_build_voice_state(v_room.id, v_auth_user_id);
  end if;

  select pg_catalog.count(*)::pg_catalog.integer into v_active_count
  from public.roomroast_voice_sessions as session
  where session.room_id operator(pg_catalog.=) v_room.id
    and session.status in ('joining', 'active', 'reconnecting', 'degraded')
    and session.expires_at operator(pg_catalog.>) v_now
    and session.player_id operator(pg_catalog.<>) v_player.id;
  if v_active_count operator(pg_catalog.>=) 6 then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_FULL';
  end if;

  perform public.roomroast_append_domain_event(
    v_room.id,
    'voice.join.requested',
    v_room.round_id,
    v_player.id,
    p_client_instance_id,
    null,
    pg_catalog.jsonb_build_object('requestedAt', v_now)
  );

  update public.roomroast_voice_sessions
  set status = 'replaced',
      ended_at = v_now,
      end_reason = 'replaced'
  where room_id operator(pg_catalog.=) v_room.id
    and player_id operator(pg_catalog.=) v_player.id
    and status in ('joining', 'active', 'reconnecting', 'degraded');

  insert into public.roomroast_voice_sessions (
    room_id,
    player_id,
    client_instance_id,
    status,
    joined_at,
    last_heartbeat_at,
    expires_at,
    signal_window_started_at
  ) values (
    v_room.id,
    v_player.id,
    p_client_instance_id,
    'joining',
    v_now,
    v_now,
    v_now operator(pg_catalog.+) interval '45 seconds',
    v_now
  );

  return public.roomroast_build_voice_state(v_room.id, v_auth_user_id);
exception
  when sqlstate 'P0001' then raise;
  when unique_violation then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_SESSION_INVALID';
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_activate_voice(
  p_room_code pg_catalog.text,
  p_voice_session_id pg_catalog.uuid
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
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code operator(pg_catalog.=) v_code
  for update;
  if not found or not v_room.voice_enabled or v_room.status not in ('open', 'in_progress') then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_UNAVAILABLE';
  end if;

  update public.roomroast_voice_sessions as session
  set status = 'active',
      activated_at = coalesce(session.activated_at, v_now),
      last_heartbeat_at = v_now,
      expires_at = v_now operator(pg_catalog.+) interval '45 seconds'
  from public.roomroast_player_identities as identity,
       public.roomroast_players as player
  where session.id operator(pg_catalog.=) p_voice_session_id
    and session.room_id operator(pg_catalog.=) v_room.id
    and session.status operator(pg_catalog.=) 'joining'
    and session.expires_at operator(pg_catalog.>) v_now
    and player.room_id operator(pg_catalog.=) session.room_id
    and player.id operator(pg_catalog.=) session.player_id
    and player.left_at is null
    and identity.room_id operator(pg_catalog.=) player.room_id
    and identity.player_id operator(pg_catalog.=) player.id
    and identity.auth_user_id operator(pg_catalog.=) v_auth_user_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_SESSION_INVALID';
  end if;

  return public.roomroast_build_voice_state(v_room.id, v_auth_user_id);
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_voice_heartbeat(
  p_room_code pg_catalog.text,
  p_voice_session_id pg_catalog.uuid,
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
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if p_connection_state not in ('active', 'reconnecting', 'degraded') then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_SESSION_INVALID';
  end if;
  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code operator(pg_catalog.=) v_code
  for update;
  if not found or not v_room.voice_enabled or v_room.status not in ('open', 'in_progress') then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_UNAVAILABLE';
  end if;

  update public.roomroast_voice_sessions as session
  set status = p_connection_state,
      last_heartbeat_at = v_now,
      expires_at = v_now operator(pg_catalog.+) interval '45 seconds'
  from public.roomroast_player_identities as identity,
       public.roomroast_players as player
  where session.id operator(pg_catalog.=) p_voice_session_id
    and session.room_id operator(pg_catalog.=) v_room.id
    and session.status in ('active', 'reconnecting', 'degraded')
    and session.expires_at operator(pg_catalog.>) v_now
    and player.room_id operator(pg_catalog.=) session.room_id
    and player.id operator(pg_catalog.=) session.player_id
    and player.left_at is null
    and identity.room_id operator(pg_catalog.=) player.room_id
    and identity.player_id operator(pg_catalog.=) player.id
    and identity.auth_user_id operator(pg_catalog.=) v_auth_user_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_SESSION_EXPIRED';
  end if;

  return public.roomroast_build_voice_state(v_room.id, v_auth_user_id);
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_leave_voice(
  p_room_code pg_catalog.text,
  p_voice_session_id pg_catalog.uuid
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
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code operator(pg_catalog.=) v_code;
  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_UNAVAILABLE';
  end if;

  if not exists (
    select 1
    from public.roomroast_voice_sessions as session
    join public.roomroast_player_identities as identity
      on identity.room_id operator(pg_catalog.=) session.room_id
     and identity.player_id operator(pg_catalog.=) session.player_id
    where session.id operator(pg_catalog.=) p_voice_session_id
      and session.room_id operator(pg_catalog.=) v_room.id
      and identity.auth_user_id operator(pg_catalog.=) v_auth_user_id
  ) then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_SESSION_INVALID';
  end if;

  update public.roomroast_voice_sessions
  set status = 'left',
      ended_at = v_now,
      end_reason = 'left'
  where id operator(pg_catalog.=) p_voice_session_id
    and room_id operator(pg_catalog.=) v_room.id
    and status in ('joining', 'active', 'reconnecting', 'degraded');

  return public.roomroast_build_voice_state(v_room.id, v_auth_user_id);
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_validate_voice_signal(
  p_kind pg_catalog.text,
  p_payload pg_catalog.jsonb
)
returns pg_catalog.boolean
language sql
immutable
security definer
set search_path = pg_catalog
as $$
  select case
    when p_kind in ('offer', 'answer') then
      pg_catalog.jsonb_typeof(p_payload) = 'object'
      and p_payload ? 'sdp'
      and (p_payload - 'sdp') = '{}'::pg_catalog.jsonb
      and pg_catalog.jsonb_typeof(p_payload->'sdp') = 'string'
      and pg_catalog.char_length(p_payload->>'sdp') between 1 and 32768
    when p_kind = 'ice-candidate' then
      pg_catalog.jsonb_typeof(p_payload) = 'object'
      and p_payload ?& array['candidate', 'sdpMid', 'sdpMLineIndex', 'usernameFragment']
      and (p_payload - array['candidate', 'sdpMid', 'sdpMLineIndex', 'usernameFragment']) = '{}'::pg_catalog.jsonb
      and pg_catalog.jsonb_typeof(p_payload->'candidate') = 'string'
      and pg_catalog.char_length(p_payload->>'candidate') <= 4096
      and (
        p_payload->'sdpMid' = 'null'::pg_catalog.jsonb
        or (
          pg_catalog.jsonb_typeof(p_payload->'sdpMid') = 'string'
          and pg_catalog.char_length(p_payload->>'sdpMid') <= 128
        )
      )
      and (
        p_payload->'sdpMLineIndex' = 'null'::pg_catalog.jsonb
        or (
          pg_catalog.jsonb_typeof(p_payload->'sdpMLineIndex') = 'number'
          and p_payload->>'sdpMLineIndex' ~ '^[0-9]+$'
          and (p_payload->>'sdpMLineIndex')::pg_catalog.integer between 0 and 32
        )
      )
      and (
        p_payload->'usernameFragment' = 'null'::pg_catalog.jsonb
        or (
          pg_catalog.jsonb_typeof(p_payload->'usernameFragment') = 'string'
          and pg_catalog.char_length(p_payload->>'usernameFragment') <= 256
        )
      )
    when p_kind in ('renegotiate', 'ice-restart', 'bye') then
      p_payload = '{}'::pg_catalog.jsonb
    else false
  end;
$$;

create function public.roomroast_send_voice_signal(
  p_room_code pg_catalog.text,
  p_voice_session_id pg_catalog.uuid,
  p_recipient_session_id pg_catalog.uuid,
  p_message_id pg_catalog.uuid,
  p_correlation_id pg_catalog.uuid,
  p_kind pg_catalog.text,
  p_payload pg_catalog.jsonb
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
  v_sender public.roomroast_voice_sessions%rowtype;
  v_existing public.roomroast_voice_signals%rowtype;
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
  v_sequence pg_catalog.bigint;
  v_signal_count pg_catalog.integer;
  v_description_count pg_catalog.integer;
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if p_voice_session_id is null
    or p_recipient_session_id is null
    or p_message_id is null
    or p_correlation_id is null
    or p_kind is null
    or p_payload is null
    or p_voice_session_id operator(pg_catalog.=) p_recipient_session_id
    or not public.roomroast_validate_voice_signal(p_kind, p_payload)
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_SIGNAL_INVALID';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code operator(pg_catalog.=) v_code;
  if not found or not v_room.voice_enabled or v_room.status not in ('open', 'in_progress') then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_UNAVAILABLE';
  end if;

  select session.* into v_sender
  from public.roomroast_voice_sessions as session
  join public.roomroast_players as player
    on player.room_id operator(pg_catalog.=) session.room_id
   and player.id operator(pg_catalog.=) session.player_id
  join public.roomroast_player_identities as identity
    on identity.room_id operator(pg_catalog.=) player.room_id
   and identity.player_id operator(pg_catalog.=) player.id
  left join public.roomroast_voice_restrictions as restriction
    on restriction.room_id operator(pg_catalog.=) session.room_id
   and restriction.player_id operator(pg_catalog.=) session.player_id
  where session.id operator(pg_catalog.=) p_voice_session_id
    and session.room_id operator(pg_catalog.=) v_room.id
    and session.status in ('active', 'reconnecting', 'degraded')
    and session.expires_at operator(pg_catalog.>) v_now
    and identity.auth_user_id operator(pg_catalog.=) v_auth_user_id
    and player.left_at is null
    and not player.is_bot
    and not coalesce(restriction.removed_from_voice, false)
    and not coalesce(restriction.muted_by_host, false)
  for update of session;
  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_SESSION_INVALID';
  end if;

  -- Idempotency is intentionally checked only after the caller has proved
  -- ownership of the active sender session. This prevents a caller from
  -- probing message identifiers that belong to another voice participant.
  select signal.* into v_existing
  from public.roomroast_voice_signals as signal
  where signal.id operator(pg_catalog.=) p_message_id;
  if found then
    if v_existing.sender_session_id operator(pg_catalog.<>) v_sender.id then
      raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_SIGNAL_INVALID';
    end if;
    return pg_catalog.jsonb_build_object(
      'accepted', false,
      'duplicate', true,
      'messageId', v_existing.id,
      'serverSequence', v_existing.server_sequence
    );
  end if;

  if not exists (
    select 1
    from public.roomroast_voice_sessions as recipient
    join public.roomroast_players as player
      on player.room_id operator(pg_catalog.=) recipient.room_id
     and player.id operator(pg_catalog.=) recipient.player_id
    left join public.roomroast_voice_restrictions as restriction
      on restriction.room_id operator(pg_catalog.=) recipient.room_id
     and restriction.player_id operator(pg_catalog.=) recipient.player_id
    where recipient.id operator(pg_catalog.=) p_recipient_session_id
      and recipient.room_id operator(pg_catalog.=) v_room.id
      and recipient.status in ('active', 'reconnecting', 'degraded')
      and recipient.expires_at operator(pg_catalog.>) v_now
      and player.left_at is null
      and not player.is_bot
      and not coalesce(restriction.removed_from_voice, false)
  ) then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_RECIPIENT_INVALID';
  end if;

  if v_sender.signal_window_started_at operator(pg_catalog.<=) v_now operator(pg_catalog.-) interval '10 seconds' then
    v_signal_count := 0;
    v_description_count := 0;
  else
    v_signal_count := v_sender.signal_window_count;
    v_description_count := v_sender.description_window_count;
  end if;

  if v_signal_count operator(pg_catalog.>=) 80
    or (p_kind in ('offer', 'answer') and v_description_count operator(pg_catalog.>=) 12)
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_SIGNAL_RATE_LIMITED';
  end if;

  v_sequence := v_sender.last_signal_sequence operator(pg_catalog.+) 1;
  update public.roomroast_voice_sessions
  set last_signal_sequence = v_sequence,
      signal_window_started_at = case
        when signal_window_started_at operator(pg_catalog.<=) v_now operator(pg_catalog.-) interval '10 seconds'
          then v_now
        else signal_window_started_at
      end,
      signal_window_count = v_signal_count operator(pg_catalog.+) 1,
      description_window_count = v_description_count operator(pg_catalog.+)
        case when p_kind in ('offer', 'answer') then 1 else 0 end,
      last_heartbeat_at = v_now,
      expires_at = v_now operator(pg_catalog.+) interval '45 seconds'
  where id operator(pg_catalog.=) v_sender.id;

  insert into public.roomroast_voice_signals (
    id,
    schema_version,
    room_id,
    sender_session_id,
    recipient_session_id,
    kind,
    payload,
    server_sequence,
    correlation_id,
    created_at,
    expires_at
  ) values (
    p_message_id,
    1,
    v_room.id,
    v_sender.id,
    p_recipient_session_id,
    p_kind,
    p_payload,
    v_sequence,
    p_correlation_id,
    v_now,
    v_now operator(pg_catalog.+) interval '2 minutes'
  );

  return pg_catalog.jsonb_build_object(
    'accepted', true,
    'duplicate', false,
    'messageId', p_message_id,
    'serverSequence', v_sequence
  );
exception
  when sqlstate 'P0001' then raise;
  when unique_violation then
    select signal.* into v_existing
    from public.roomroast_voice_signals as signal
    where signal.id operator(pg_catalog.=) p_message_id
      and signal.sender_session_id operator(pg_catalog.=) p_voice_session_id;
    if found then
      return pg_catalog.jsonb_build_object(
        'accepted', false,
        'duplicate', true,
        'messageId', v_existing.id,
        'serverSequence', v_existing.server_sequence
      );
    end if;
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_SIGNAL_INVALID';
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_moderate_voice(
  p_room_code pg_catalog.text,
  p_target_player_id pg_catalog.uuid,
  p_action pg_catalog.text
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
  v_host_player_id pg_catalog.uuid;
  v_now pg_catalog.timestamptz := pg_catalog.clock_timestamp();
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if p_action not in ('mute', 'unmute', 'remove', 'restore') or p_target_player_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_MODERATION_INVALID';
  end if;

  select room.* into v_room
  from public.roomroast_rooms as room
  where room.code operator(pg_catalog.=) v_code
  for update;
  if not found or v_room.status not in ('open', 'in_progress') then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_ROOM_UNAVAILABLE';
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
    and room_identity.host_auth_user_id operator(pg_catalog.=) v_auth_user_id
    and player.left_at is null;
  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_NOT_HOST';
  end if;
  if p_target_player_id operator(pg_catalog.=) v_host_player_id or not exists (
    select 1
    from public.roomroast_players as player
    where player.room_id operator(pg_catalog.=) v_room.id
      and player.id operator(pg_catalog.=) p_target_player_id
      and player.left_at is null
      and not player.is_bot
  ) then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_MODERATION_INVALID';
  end if;

  insert into public.roomroast_voice_restrictions (
    room_id,
    player_id,
    muted_by_host,
    removed_from_voice,
    updated_by_player_id,
    updated_at
  ) values (
    v_room.id,
    p_target_player_id,
    p_action in ('mute', 'remove'),
    p_action operator(pg_catalog.=) 'remove',
    v_host_player_id,
    v_now
  )
  on conflict (room_id, player_id) do update
  set muted_by_host = case
        when p_action operator(pg_catalog.=) 'mute' then true
        when p_action in ('unmute', 'restore') then false
        else public.roomroast_voice_restrictions.muted_by_host
      end,
      removed_from_voice = case
        when p_action operator(pg_catalog.=) 'remove' then true
        when p_action operator(pg_catalog.=) 'restore' then false
        else public.roomroast_voice_restrictions.removed_from_voice
      end,
      updated_by_player_id = excluded.updated_by_player_id,
      updated_at = excluded.updated_at;

  if p_action operator(pg_catalog.=) 'remove' then
    update public.roomroast_voice_sessions
    set status = 'removed',
        ended_at = v_now,
        end_reason = 'removed'
    where room_id operator(pg_catalog.=) v_room.id
      and player_id operator(pg_catalog.=) p_target_player_id
      and status in ('joining', 'active', 'reconnecting', 'degraded');
  end if;

  if p_action in ('mute', 'unmute') then
    perform public.roomroast_append_domain_event(
      v_room.id,
      'voice.muted',
      v_room.round_id,
      v_host_player_id,
      pg_catalog.gen_random_uuid(),
      null,
      pg_catalog.jsonb_build_object(
        'targetPlayerId', p_target_player_id,
        'mutedByHost', p_action operator(pg_catalog.=) 'mute',
        'changedAt', v_now
      )
    );
  elsif p_action operator(pg_catalog.=) 'remove' then
    perform public.roomroast_append_domain_event(
      v_room.id,
      'voice.participant.removed',
      v_room.round_id,
      v_host_player_id,
      pg_catalog.gen_random_uuid(),
      null,
      pg_catalog.jsonb_build_object(
        'targetPlayerId', p_target_player_id,
        'removedAt', v_now
      )
    );
  end if;

  perform public.roomroast_invalidate_voice_room(v_room.id);
  return public.roomroast_build_voice_state(v_room.id, v_auth_user_id);
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_get_pending_voice_signals(
  p_room_code pg_catalog.text,
  p_voice_session_id pg_catalog.uuid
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
  v_signals pg_catalog.jsonb;
begin
  if v_auth_user_id is null then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_AUTH_REQUIRED';
  end if;
  if v_code operator(pg_catalog.!~) '^[A-HJ-NP-Z2-9]{6}$'
    or p_voice_session_id is null
  then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_SESSION_INVALID';
  end if;

  select room.id into v_room_id
  from public.roomroast_rooms as room
  where room.code operator(pg_catalog.=) v_code
    and room.voice_enabled
    and room.status in ('open', 'in_progress');
  if not found then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_UNAVAILABLE';
  end if;

  perform public.roomroast_expire_voice_state(v_room_id);
  if not exists (
    select 1
    from public.roomroast_voice_sessions as session
    join public.roomroast_players as player
      on player.room_id operator(pg_catalog.=) session.room_id
     and player.id operator(pg_catalog.=) session.player_id
    join public.roomroast_player_identities as identity
      on identity.room_id operator(pg_catalog.=) player.room_id
     and identity.player_id operator(pg_catalog.=) player.id
    left join public.roomroast_voice_restrictions as restriction
      on restriction.room_id operator(pg_catalog.=) session.room_id
     and restriction.player_id operator(pg_catalog.=) session.player_id
    where session.room_id operator(pg_catalog.=) v_room_id
      and session.id operator(pg_catalog.=) p_voice_session_id
      and session.status in ('active', 'reconnecting', 'degraded')
      and session.expires_at operator(pg_catalog.>) v_now
      and identity.auth_user_id operator(pg_catalog.=) v_auth_user_id
      and player.left_at is null
      and not player.is_bot
      and not coalesce(restriction.removed_from_voice, false)
  ) then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_VOICE_SESSION_INVALID';
  end if;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', pending.id,
        'schemaVersion', pending.schema_version,
        'roomId', pending.room_id,
        'senderSessionId', pending.sender_session_id,
        'recipientSessionId', pending.recipient_session_id,
        'kind', pending.kind,
        'payload', pending.payload,
        'serverSequence', pending.server_sequence,
        'correlationId', pending.correlation_id,
        'createdAt', pending.created_at,
        'expiresAt', pending.expires_at
      )
      order by pending.created_at, pending.sender_session_id, pending.server_sequence
    ),
    '[]'::pg_catalog.jsonb
  ) into v_signals
  from (
    select signal.*
    from public.roomroast_voice_signals as signal
    where signal.room_id operator(pg_catalog.=) v_room_id
      and signal.recipient_session_id operator(pg_catalog.=) p_voice_session_id
      and signal.expires_at operator(pg_catalog.>) v_now
    order by signal.created_at desc, signal.server_sequence desc
    limit 128
  ) as pending;

  return v_signals;
exception
  when sqlstate 'P0001' then raise;
  when others then
    raise exception using errcode = 'P0001', message = 'ROOMROAST_INTERNAL_ERROR';
end;
$$;

create function public.roomroast_can_receive_voice_signal(
  p_room_id pg_catalog.uuid,
  p_recipient_session_id pg_catalog.uuid
)
returns pg_catalog.boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.roomroast_voice_sessions as session
      join public.roomroast_players as player
        on player.room_id = session.room_id
       and player.id = session.player_id
      join public.roomroast_player_identities as identity
        on identity.room_id = player.room_id
       and identity.player_id = player.id
      left join public.roomroast_voice_restrictions as restriction
        on restriction.room_id = session.room_id
       and restriction.player_id = session.player_id
      join public.roomroast_rooms as room
        on room.id = session.room_id
      where session.room_id = p_room_id
        and session.id = p_recipient_session_id
        and session.status in ('active', 'reconnecting', 'degraded')
        and session.expires_at > pg_catalog.now()
        and identity.auth_user_id = auth.uid()
        and player.left_at is null
        and room.voice_enabled
        and room.status in ('open', 'in_progress')
        and not coalesce(restriction.removed_from_voice, false)
    );
$$;

create policy roomroast_voice_signals_recipient_read
  on public.roomroast_voice_signals
  for select
  to authenticated
  using (
    public.roomroast_can_receive_voice_signal(room_id, recipient_session_id)
    and expires_at operator(pg_catalog.>) pg_catalog.now()
  );

grant select on table public.roomroast_voice_signals to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'roomroast_voice_signals'
  ) then
    alter publication supabase_realtime add table public.roomroast_voice_signals;
  end if;
end;
$$;

revoke all on function public.roomroast_invalidate_voice_room(pg_catalog.uuid) from public;
revoke all on function public.roomroast_invalidate_voice_room(pg_catalog.uuid) from anon;
revoke all on function public.roomroast_invalidate_voice_room(pg_catalog.uuid) from authenticated;
revoke all on function public.roomroast_record_voice_session_event() from public;
revoke all on function public.roomroast_record_voice_session_event() from anon;
revoke all on function public.roomroast_record_voice_session_event() from authenticated;
revoke all on function public.roomroast_expire_voice_state(pg_catalog.uuid) from public;
revoke all on function public.roomroast_expire_voice_state(pg_catalog.uuid) from anon;
revoke all on function public.roomroast_expire_voice_state(pg_catalog.uuid) from authenticated;
revoke all on function public.roomroast_build_voice_state(pg_catalog.uuid, pg_catalog.uuid) from public;
revoke all on function public.roomroast_build_voice_state(pg_catalog.uuid, pg_catalog.uuid) from anon;
revoke all on function public.roomroast_build_voice_state(pg_catalog.uuid, pg_catalog.uuid) from authenticated;
revoke all on function public.roomroast_validate_voice_signal(pg_catalog.text, pg_catalog.jsonb) from public;
revoke all on function public.roomroast_validate_voice_signal(pg_catalog.text, pg_catalog.jsonb) from anon;
revoke all on function public.roomroast_validate_voice_signal(pg_catalog.text, pg_catalog.jsonb) from authenticated;
revoke all on function public.roomroast_can_receive_voice_signal(pg_catalog.uuid, pg_catalog.uuid) from public;
revoke all on function public.roomroast_can_receive_voice_signal(pg_catalog.uuid, pg_catalog.uuid) from anon;
revoke all on function public.roomroast_can_receive_voice_signal(pg_catalog.uuid, pg_catalog.uuid) from authenticated;

revoke all on function public.roomroast_get_voice_state(pg_catalog.text) from public;
revoke all on function public.roomroast_get_voice_state(pg_catalog.text) from anon;
revoke all on function public.roomroast_set_voice_enabled(pg_catalog.text, pg_catalog.boolean) from public;
revoke all on function public.roomroast_set_voice_enabled(pg_catalog.text, pg_catalog.boolean) from anon;
revoke all on function public.roomroast_join_voice(pg_catalog.text, pg_catalog.uuid) from public;
revoke all on function public.roomroast_join_voice(pg_catalog.text, pg_catalog.uuid) from anon;
revoke all on function public.roomroast_activate_voice(pg_catalog.text, pg_catalog.uuid) from public;
revoke all on function public.roomroast_activate_voice(pg_catalog.text, pg_catalog.uuid) from anon;
revoke all on function public.roomroast_voice_heartbeat(
  pg_catalog.text,
  pg_catalog.uuid,
  pg_catalog.text
) from public;
revoke all on function public.roomroast_voice_heartbeat(
  pg_catalog.text,
  pg_catalog.uuid,
  pg_catalog.text
) from anon;
revoke all on function public.roomroast_leave_voice(pg_catalog.text, pg_catalog.uuid) from public;
revoke all on function public.roomroast_leave_voice(pg_catalog.text, pg_catalog.uuid) from anon;
revoke all on function public.roomroast_send_voice_signal(
  pg_catalog.text,
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.jsonb
) from public;
revoke all on function public.roomroast_send_voice_signal(
  pg_catalog.text,
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.jsonb
) from anon;
revoke all on function public.roomroast_moderate_voice(
  pg_catalog.text,
  pg_catalog.uuid,
  pg_catalog.text
) from public;
revoke all on function public.roomroast_moderate_voice(
  pg_catalog.text,
  pg_catalog.uuid,
  pg_catalog.text
) from anon;
revoke all on function public.roomroast_get_pending_voice_signals(
  pg_catalog.text,
  pg_catalog.uuid
) from public;
revoke all on function public.roomroast_get_pending_voice_signals(
  pg_catalog.text,
  pg_catalog.uuid
) from anon;

grant execute on function public.roomroast_get_voice_state(pg_catalog.text) to authenticated;
grant execute on function public.roomroast_set_voice_enabled(pg_catalog.text, pg_catalog.boolean) to authenticated;
grant execute on function public.roomroast_join_voice(pg_catalog.text, pg_catalog.uuid) to authenticated;
grant execute on function public.roomroast_activate_voice(pg_catalog.text, pg_catalog.uuid) to authenticated;
grant execute on function public.roomroast_voice_heartbeat(
  pg_catalog.text,
  pg_catalog.uuid,
  pg_catalog.text
) to authenticated;
grant execute on function public.roomroast_leave_voice(pg_catalog.text, pg_catalog.uuid) to authenticated;
grant execute on function public.roomroast_send_voice_signal(
  pg_catalog.text,
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.uuid,
  pg_catalog.text,
  pg_catalog.jsonb
) to authenticated;
grant execute on function public.roomroast_moderate_voice(
  pg_catalog.text,
  pg_catalog.uuid,
  pg_catalog.text
) to authenticated;
grant execute on function public.roomroast_get_pending_voice_signals(
  pg_catalog.text,
  pg_catalog.uuid
) to authenticated;

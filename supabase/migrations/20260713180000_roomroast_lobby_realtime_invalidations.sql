-- Room-scoped, participant-safe Realtime invalidation hints.
-- Events from this surface are never authoritative lobby state. Clients must
-- refetch public.roomroast_get_lobby_state after receiving an event and after
-- reconnecting because delivery may be delayed, duplicated, or missed.

create table public.roomroast_lobby_invalidations (
  room_code pg_catalog.text primary key,
  revision pg_catalog.bigint not null default 1,
  invalidated_at pg_catalog.timestamptz not null default pg_catalog.now(),
  constraint roomroast_lobby_invalidations_room_code_format
    check (room_code operator(pg_catalog.~) '^[A-HJ-NP-Z2-9]{6}$'),
  constraint roomroast_lobby_invalidations_revision_positive
    check (revision operator(pg_catalog.>) 0),
  constraint roomroast_lobby_invalidations_room_code_fk
    foreign key (room_code)
    references public.roomroast_rooms(code)
    on update restrict
    on delete restrict
);

alter table public.roomroast_lobby_invalidations enable row level security;

revoke all privileges on table public.roomroast_lobby_invalidations from public;
revoke all privileges on table public.roomroast_lobby_invalidations from anon;
revoke all privileges on table public.roomroast_lobby_invalidations from authenticated;

create policy roomroast_lobby_invalidations_active_member_read
  on public.roomroast_lobby_invalidations
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.roomroast_rooms as room
      where room.code operator(pg_catalog.=) public.roomroast_lobby_invalidations.room_code
        and public.roomroast_is_room_member(room.id)
    )
  );

grant select on table public.roomroast_lobby_invalidations to authenticated;

create function public.roomroast_invalidate_lobby_from_room()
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
  then
    return null;
  end if;

  insert into public.roomroast_lobby_invalidations (
    room_code,
    revision,
    invalidated_at
  ) values (
    new.code,
    1,
    pg_catalog.now()
  )
  on conflict (room_code) do update
  set revision = public.roomroast_lobby_invalidations.revision operator(pg_catalog.+) 1,
      invalidated_at = excluded.invalidated_at;

  return null;
end;
$$;

create function public.roomroast_invalidate_lobby_from_player()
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
  then
    return null;
  end if;

  if tg_op operator(pg_catalog.=) 'DELETE' then
    v_room_id := old.room_id;
  else
    v_room_id := new.room_id;
  end if;

  select room.code into v_room_code
  from public.roomroast_rooms as room
  where room.id operator(pg_catalog.=) v_room_id;

  if not found then
    return null;
  end if;

  insert into public.roomroast_lobby_invalidations (
    room_code,
    revision,
    invalidated_at
  ) values (
    v_room_code,
    1,
    pg_catalog.now()
  )
  on conflict (room_code) do update
  set revision = public.roomroast_lobby_invalidations.revision operator(pg_catalog.+) 1,
      invalidated_at = excluded.invalidated_at;

  return null;
end;
$$;

revoke all on function public.roomroast_invalidate_lobby_from_room() from public;
revoke all on function public.roomroast_invalidate_lobby_from_room() from anon;
revoke all on function public.roomroast_invalidate_lobby_from_room() from authenticated;
revoke all on function public.roomroast_invalidate_lobby_from_player() from public;
revoke all on function public.roomroast_invalidate_lobby_from_player() from anon;
revoke all on function public.roomroast_invalidate_lobby_from_player() from authenticated;

create trigger roomroast_rooms_lobby_invalidation
after insert or update of status, phase, settings
on public.roomroast_rooms
for each row
execute function public.roomroast_invalidate_lobby_from_room();

create trigger roomroast_players_lobby_invalidation
after insert or delete or update of
  display_name,
  avatar_id,
  connection_state,
  last_seen_at,
  left_at,
  joined_at
on public.roomroast_players
for each row
execute function public.roomroast_invalidate_lobby_from_player();

-- Seed one bounded revision row for rooms created before this migration.
insert into public.roomroast_lobby_invalidations (
  room_code,
  revision,
  invalidated_at
)
select
  room.code,
  1,
  room.updated_at
from public.roomroast_rooms as room
on conflict (room_code) do nothing;

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'roomroast_lobby_invalidations'
  ) then
    alter publication supabase_realtime
      add table public.roomroast_lobby_invalidations;
  end if;
end;
$$;

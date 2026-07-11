-- RoomRoast Supabase schema draft
-- Run in the Supabase SQL editor after creating a project.
-- Policies below are intentionally explicit placeholders so production access
-- rules can be reviewed before real user data is stored.

create extension if not exists "pgcrypto";

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  display_name text,
  avatar_url text,
  xp integer not null default 0,
  level integer not null default 1,
  created_at timestamptz not null default now()
);

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  host_id uuid references auth.users(id) on delete set null,
  mode text not null,
  status text not null default 'lobby',
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.room_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  display_name text not null,
  score integer not null default 0,
  streak integer not null default 0,
  lives integer not null default 3,
  team text,
  joined_at timestamptz not null default now()
);

create table if not exists public.quiz_sets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete set null,
  title text not null,
  description text,
  visibility text not null default 'private',
  created_at timestamptz not null default now()
);

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  quiz_set_id uuid not null references public.quiz_sets(id) on delete cascade,
  prompt text not null,
  answers jsonb not null,
  correct_index integer not null,
  category text,
  difficulty text
);

create table if not exists public.game_events (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.reactions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  player_id uuid references public.room_players(id) on delete set null,
  emoji text not null,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.room_players enable row level security;
alter table public.quiz_sets enable row level security;
alter table public.questions enable row level security;
alter table public.game_events enable row level security;
alter table public.reactions enable row level security;

-- RLS policy placeholders:
-- profiles:
--   select: authenticated users can read public profile fields.
--   insert/update: users can create/update only their own profile row.
-- rooms:
--   select: room host and joined players can read; public join-by-code can read limited lobby metadata.
--   insert/update: authenticated host can create/update their rooms; realtime service role may update status.
-- room_players:
--   select: room participants can read players in their room.
--   insert: authenticated users or guest join flow can add themselves to an open room.
--   update/delete: host can moderate; players can update only their own ready/reaction-safe fields.
-- quiz_sets/questions:
--   select: owner can read private sets; anyone can read public sets.
--   insert/update/delete: owner only.
-- game_events/reactions:
--   select: room participants can read events for their room.
--   insert: room participants can append events/reactions; server validates event types.

create index if not exists rooms_code_idx on public.rooms(code);
create index if not exists room_players_room_id_idx on public.room_players(room_id);
create index if not exists quiz_sets_owner_id_idx on public.quiz_sets(owner_id);
create index if not exists questions_quiz_set_id_idx on public.questions(quiz_set_id);
create index if not exists game_events_room_id_created_at_idx on public.game_events(room_id, created_at);
create index if not exists reactions_room_id_created_at_idx on public.reactions(room_id, created_at);

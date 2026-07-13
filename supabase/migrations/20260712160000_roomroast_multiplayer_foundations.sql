-- RoomRoast realtime multiplayer foundations (review draft only).
-- This migration is additive and intentionally does not reference the legacy
-- rooms, players, answers, or votes tables.
-- Gameplay mutation RPCs are documented at the end and deferred until their
-- complete atomic behavior and scoring parity can be reviewed.

create table public.roomroast_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  quiz_id text not null,
  quiz_title text not null,
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'completed', 'closed')),
  phase text not null default 'lobby'
    check (phase in ('lobby', 'question', 'paused', 'reveal', 'leaderboard', 'final')),
  previous_phase text
    check (previous_phase is null or previous_phase in ('lobby', 'question', 'paused', 'reveal', 'leaderboard', 'final')),
  settings jsonb not null default '{}'::jsonb,
  current_question integer not null default 0 check (current_question >= 0),
  question_started_at timestamptz,
  paused_remaining_ms integer check (paused_remaining_ms is null or paused_remaining_ms >= 0),
  answer_count integer not null default 0 check (answer_count >= 0),
  last_finalized_question integer not null default -1 check (last_finalized_question >= -1),
  result_saved boolean not null default false,
  host_connection_state text not null default 'connected'
    check (host_connection_state in ('connected', 'disconnected')),
  host_last_seen_at timestamptz not null default now(),
  version bigint not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint roomroast_rooms_code_format check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  constraint roomroast_rooms_settings_no_answer_key check (
    not (settings ?| array['quiz', 'questions', 'answers', 'answerKey', 'answer_key', 'correctIndex', 'correct_index'])
  )
);

create table public.roomroast_room_identities (
  room_id uuid primary key references public.roomroast_rooms(id) on delete restrict,
  host_auth_user_id uuid not null references auth.users(id) on delete restrict,
  create_request_id uuid not null,
  host_client_session_id text not null,
  constraint roomroast_room_identities_create_request_key
    unique (host_auth_user_id, create_request_id)
);

create table public.roomroast_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.roomroast_rooms(id) on delete restrict,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 18),
  avatar_id text not null,
  is_bot boolean not null default false,
  ready boolean not null default true,
  score integer not null default 0 check (score >= 0),
  streak integer not null default 0 check (streak >= 0),
  best_streak integer not null default 0 check (best_streak >= 0),
  correct_count integer not null default 0 check (correct_count >= 0),
  total_response_ms bigint not null default 0 check (total_response_ms >= 0),
  last_gain integer not null default 0 check (last_gain >= 0),
  last_message text not null default 'Ready to cook.',
  connection_state text not null default 'connected'
    check (connection_state in ('connected', 'disconnected')),
  last_seen_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  constraint roomroast_players_room_id_id_key unique (room_id, id)
);

create table public.roomroast_player_identities (
  player_id uuid primary key,
  room_id uuid not null,
  auth_user_id uuid not null references auth.users(id) on delete restrict,
  client_session_id text not null,
  constraint roomroast_player_identities_player_fk
    foreign key (room_id, player_id)
    references public.roomroast_players(room_id, id)
    on delete restrict,
  constraint roomroast_player_identities_room_auth_key unique (room_id, auth_user_id),
  constraint roomroast_player_identities_room_session_key unique (room_id, client_session_id)
);

create table public.roomroast_public_questions (
  room_id uuid not null references public.roomroast_rooms(id) on delete restrict,
  question_index integer not null check (question_index >= 0),
  prompt text not null,
  choices jsonb not null,
  time_limit_seconds integer not null check (time_limit_seconds between 1 and 300),
  public_media jsonb,
  primary key (room_id, question_index),
  constraint roomroast_public_questions_choices_check check (
    jsonb_typeof(choices) = 'array' and jsonb_array_length(choices) = 4
  )
);

create table public.roomroast_private_questions (
  room_id uuid not null,
  question_index integer not null,
  correct_answer_index integer not null check (correct_answer_index between 0 and 3),
  private_explanation text,
  scoring_metadata jsonb not null default '{}'::jsonb,
  primary key (room_id, question_index),
  constraint roomroast_private_questions_public_question_fk
    foreign key (room_id, question_index)
    references public.roomroast_public_questions(room_id, question_index)
    on delete restrict
);

create table public.roomroast_answers (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.roomroast_rooms(id) on delete restrict,
  player_id uuid not null,
  question_index integer not null check (question_index >= 0),
  choice_index integer not null check (choice_index between 0 and 3),
  answered_at timestamptz not null default now(),
  response_ms integer not null check (response_ms >= 0),
  constraint roomroast_answers_once_per_question unique (room_id, question_index, player_id),
  constraint roomroast_answers_room_player_fk
    foreign key (room_id, player_id)
    references public.roomroast_players(room_id, id)
    on delete restrict,
  constraint roomroast_answers_public_question_fk
    foreign key (room_id, question_index)
    references public.roomroast_public_questions(room_id, question_index)
    on delete restrict
);

create table public.roomroast_reactions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.roomroast_rooms(id) on delete restrict,
  player_id uuid not null,
  question_index integer not null check (question_index >= 0),
  reaction_id text not null check (
    reaction_id in ('wow', 'angry', 'surprised', 'heart', 'blush', 'rage', 'grin', 'laugh', 'dying-laugh')
  ),
  created_at timestamptz not null default now(),
  constraint roomroast_reactions_room_player_fk
    foreign key (room_id, player_id)
    references public.roomroast_players(room_id, id)
    on delete restrict
);

create unique index roomroast_players_active_display_name_key
  on public.roomroast_players(room_id, lower(btrim(display_name)))
  where left_at is null;

create index roomroast_players_room_joined_at_idx
  on public.roomroast_players(room_id, joined_at);

create index roomroast_answers_room_question_idx
  on public.roomroast_answers(room_id, question_index);

create index roomroast_reactions_room_created_at_idx
  on public.roomroast_reactions(room_id, created_at desc);

create index roomroast_reactions_player_created_at_idx
  on public.roomroast_reactions(player_id, created_at desc);

alter table public.roomroast_rooms enable row level security;
alter table public.roomroast_room_identities enable row level security;
alter table public.roomroast_players enable row level security;
alter table public.roomroast_player_identities enable row level security;
alter table public.roomroast_public_questions enable row level security;
alter table public.roomroast_private_questions enable row level security;
alter table public.roomroast_answers enable row level security;
alter table public.roomroast_reactions enable row level security;

revoke all privileges on table public.roomroast_rooms from anon, authenticated;
revoke all privileges on table public.roomroast_room_identities from anon, authenticated;
revoke all privileges on table public.roomroast_players from anon, authenticated;
revoke all privileges on table public.roomroast_player_identities from anon, authenticated;
revoke all privileges on table public.roomroast_public_questions from anon, authenticated;
revoke all privileges on table public.roomroast_private_questions from anon, authenticated;
revoke all privileges on table public.roomroast_answers from anon, authenticated;
revoke all privileges on table public.roomroast_reactions from anon, authenticated;

create function public.roomroast_is_room_host(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.roomroast_room_identities as identity
      where identity.room_id = p_room_id
        and identity.host_auth_user_id = auth.uid()
    );
$$;

create function public.roomroast_is_room_member(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.roomroast_players as player
      join public.roomroast_player_identities as identity
        on identity.room_id = player.room_id
       and identity.player_id = player.id
      where player.room_id = p_room_id
        and identity.auth_user_id = auth.uid()
        and player.left_at is null
        and not player.is_bot
    );
$$;

create function public.roomroast_owns_player(p_player_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.roomroast_players as player
      join public.roomroast_player_identities as identity
        on identity.room_id = player.room_id
       and identity.player_id = player.id
      where player.id = p_player_id
        and identity.auth_user_id = auth.uid()
        and player.left_at is null
        and not player.is_bot
    );
$$;

create function public.roomroast_can_read_public_question(p_room_id uuid, p_question_index integer)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select auth.uid() is not null
    and (
      public.roomroast_is_room_host(p_room_id)
      or public.roomroast_is_room_member(p_room_id)
    )
    and exists (
      select 1
      from public.roomroast_rooms as room
      where room.id = p_room_id
        and room.current_question = p_question_index
        and room.phase in ('question', 'paused', 'reveal', 'leaderboard', 'final')
    );
$$;

create policy roomroast_rooms_participant_read
  on public.roomroast_rooms
  for select
  to authenticated
  using (
    public.roomroast_is_room_host(id)
    or public.roomroast_is_room_member(id)
  );

create policy roomroast_players_participant_read
  on public.roomroast_players
  for select
  to authenticated
  using (
    public.roomroast_is_room_host(room_id)
    or public.roomroast_is_room_member(room_id)
  );

create policy roomroast_public_questions_current_read
  on public.roomroast_public_questions
  for select
  to authenticated
  using (public.roomroast_can_read_public_question(room_id, question_index));

-- Deliberately no participant SELECT policy exists for private questions.

create policy roomroast_answers_owner_read
  on public.roomroast_answers
  for select
  to authenticated
  using (public.roomroast_owns_player(player_id));

create policy roomroast_reactions_participant_read
  on public.roomroast_reactions
  for select
  to authenticated
  using (
    public.roomroast_is_room_host(room_id)
    or public.roomroast_is_room_member(room_id)
  );

grant select on table public.roomroast_rooms to authenticated;
grant select on table public.roomroast_players to authenticated;
grant select on table public.roomroast_public_questions to authenticated;
grant select on table public.roomroast_answers to authenticated;
grant select on table public.roomroast_reactions to authenticated;

revoke all on function public.roomroast_is_room_host(uuid) from public;
revoke all on function public.roomroast_is_room_member(uuid) from public;
revoke all on function public.roomroast_owns_player(uuid) from public;
revoke all on function public.roomroast_can_read_public_question(uuid, integer) from public;

grant execute on function public.roomroast_is_room_host(uuid) to authenticated;
grant execute on function public.roomroast_is_room_member(uuid) to authenticated;
grant execute on function public.roomroast_owns_player(uuid) to authenticated;
grant execute on function public.roomroast_can_read_public_question(uuid, integer) to authenticated;

create function public.roomroast_get_revealed_question(p_room_code text, p_question_index integer)
returns table (
  room_id uuid,
  question_index integer,
  correct_answer_index integer,
  explanation text
)
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select
    private_question.room_id,
    private_question.question_index,
    private_question.correct_answer_index,
    private_question.private_explanation
  from public.roomroast_rooms as room
  join public.roomroast_private_questions as private_question
    on private_question.room_id = room.id
   and private_question.question_index = p_question_index
  where auth.uid() is not null
    and room.code = upper(pg_catalog.regexp_replace(coalesce(p_room_code, ''), '[[:space:]-]', '', 'g'))
    and room.phase = 'reveal'
    and room.current_question = p_question_index
    and (
      public.roomroast_is_room_host(room.id)
      or public.roomroast_is_room_member(room.id)
    );
$$;

revoke all on function public.roomroast_get_revealed_question(text, integer) from public;
grant execute on function public.roomroast_get_revealed_question(text, integer) to authenticated;

-- Only participant-safe, frequently changing tables are published. Private
-- questions, public answer choices, and submitted answers are intentionally
-- excluded from Realtime payloads.
do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'roomroast_rooms'
  ) then
    alter publication supabase_realtime add table public.roomroast_rooms;
  end if;
  if not exists (
    select 1 from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'roomroast_players'
  ) then
    alter publication supabase_realtime add table public.roomroast_players;
  end if;
  if not exists (
    select 1 from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'roomroast_reactions'
  ) then
    alter publication supabase_realtime add table public.roomroast_reactions;
  end if;
end;
$$;

-- Deferred gameplay RPC contracts (not created here):
-- roomroast_start_game(room_code text, expected_phase text)
-- roomroast_submit_answer(room_code text, player_id uuid, question_index integer, choice_index integer)
-- roomroast_finalize_round(room_code text, expected_question_index integer, reason text)
-- roomroast_advance_phase(room_code text, expected_phase text, target_phase text, next_question_index integer)
-- roomroast_send_reaction(room_code text, question_index integer, reaction_id text)
-- roomroast_leave_room(room_code text, player_id uuid)
-- roomroast_update_connection(room_code text, connection_state text)

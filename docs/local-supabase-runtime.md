# Local Supabase runtime validation

RoomRoast's multiplayer migrations require a real Supabase-compatible PostgreSQL, Auth, PostgREST, and Realtime stack. The ordinary `npm test` suite validates contracts and SQL structure, but it does not execute the migrations.

This setup is local-only. Do not run `supabase link`, `supabase db push`, `supabase db reset --linked`, or any command that names a remote database URL.

## Prerequisites

- Node.js 20 or newer.
- A running Docker-compatible container engine.
- Docker Desktop on Windows must have a working backend, not only the desktop UI.
- Enough free disk space for the local Supabase images.

The repository contains `supabase/config.toml` and ordered migrations under `supabase/migrations`. The config deliberately disables seeding because the repository has no `supabase/seed.sql`. It also does not pass the application's OpenAI key to Supabase Studio.

## Start and reset the local stack

From the repository root in PowerShell:

```powershell
docker version
npx.cmd --yes supabase@2.109.1 start
npx.cmd --yes supabase@2.109.1 db reset --local
```

`docker version` must show both Client and Server sections. If it reports a missing `docker_engine` pipe, repair or start Docker before continuing.

The reset must apply these migrations in order:

1. `20260712160000_roomroast_multiplayer_foundations.sql`
2. `20260712190000_roomroast_room_lifecycle_rpcs.sql`
3. `20260713120000_roomroast_room_lifecycle_controls.sql`
4. `20260713150000_roomroast_lobby_projection.sql`
5. `20260713180000_roomroast_lobby_realtime_invalidations.sql`
6. `20260722120000_roomroast_authoritative_game_loop.sql`

After any SQL fix, run `npx.cmd --yes supabase@2.109.1 db reset --local` again. A partial migration run is not evidence that the schema is valid. Version `2.109.1` is pinned here because it generated the checked-in config.

## Application configuration

Obtain the local URL and browser-safe key from `npx.cmd --yes supabase@2.109.1 status`. Store them only in the ignored `.env.local` file:

```text
NEXT_PUBLIC_SUPABASE_URL=<local API URL>
NEXT_PUBLIC_SUPABASE_ANON_KEY=<local anonymous key>
```

Do not put the local service-role key, database password, JWT secret, or access tokens in browser variables or committed files. Do not paste credential-bearing `supabase status` output into test logs or review reports.

Run the application with:

```powershell
npm.cmd run dev
```

## Database verification plan

Before browser testing, verify all of the following against the reset local database:

- Tables exist for rooms, room identities, players, player identities, public questions, private questions, answers, round players, reactions, and lobby invalidations.
- Every RoomRoast table has row-level security enabled.
- Browser roles cannot select room/player identity mappings, private questions, or round-player eligibility rows.
- Authenticated members can select only the active public question and their own answer row.
- `roomroast_start_game`, `roomroast_get_game_state`, `roomroast_submit_answer`, and `roomroast_advance_game` are executable only by `authenticated`.
- Internal helper functions are not executable by `anon` or `authenticated`.
- Security-definer functions have a fixed `pg_catalog` search path.
- Only `roomroast_lobby_invalidations`, rooms, players, and reactions are in the intended Realtime publication; answers and private questions are not.
- The room and player invalidation triggers exist and increment the sanitized room revision.

Record the exact SQL or Studio query used for each assertion. Do not use the service-role client to claim that browser RLS passed; repeat protected-table reads through an authenticated anonymous-key client.

## Automated lifecycle plan

Use isolated local Auth users and a deterministic two-question fixture. Keep all credentials in process memory and delete fixture users and room rows afterward when practical.

1. Confirm unauthenticated callers cannot create, join, read, start, answer, or advance.
2. Create a host and two player sessions; create and join one room.
3. Confirm an authenticated non-member cannot read the lobby or game projection.
4. Confirm a non-host cannot start or advance.
5. Start twice concurrently; require one round and no duplicate eligibility rows.
6. Confirm every member sees the same public question while private correctness remains unreadable.
7. Submit an invalid choice and an extra caller-controlled player identifier; require rejection and no answer row.
8. Submit valid answers concurrently; require one accepted answer per eligible player, one reveal transition, and single-application scoring.
9. Retry an accepted answer; require deterministic duplicate behavior and no additional points.
10. Join a late player; require spectator status in the active round and eligibility in the next round.
11. Advance twice concurrently; require one next round, a new round ID, and no skipped question.
12. Disconnect one eligible player, let the server deadline pass, and resolve through the supported fetch or host operation; require reveal without a worker.
13. Advance the final reveal; require `completed`/`final` and deterministic leaderboard ordering.
14. Reconnect the host and a submitted player; require restored host controls and submitted state.
15. Subscribe to lobby invalidations; require payloads to contain only room code, revision, and timestamp, followed by a canonical RPC refetch.

Do not mark this plan passed until it runs against a clean local reset.

## Multi-browser plan

Use three isolated browser profiles: one host and two players. Exercise create, join, start, answer, reveal, advance, refresh/reconnect, late join, deadline expiry, final leaderboard, unauthorized states, and a narrow mobile viewport. Inspect page source and network responses before reveal for correct-answer leakage. Duplicate or missed Realtime events must lead to a safe refetch, not local state mutation.

## Validation gates

After runtime work, run:

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
git diff --check
```

Also scan `.next/static` for service-role keys, provider keys, private question fields, correct-answer data, and server-only authentication helpers.

## Audited-host blocker (2026-07-22)

On the Windows host where this config was initialized, Docker Desktop 4.82.0 was present but its backend was not installed successfully. `docker version` reported that `//./pipe/docker_engine` did not exist, no Docker service or WSL distribution was available, and the Docker installer log recorded Windows-feature enablement failure `Error 193`. A read-only DISM query returned `Error 740` because a true Administrator terminal was required.

The smallest next action on that host is to repair Docker Desktop from an Administrator session, enable its required WSL 2/Virtual Machine Platform features, reboot if requested, and rerun `docker version`. No migration or multiplayer lifecycle runtime validation was completed on that host.

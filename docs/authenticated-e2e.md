# Authenticated multiplayer E2E

This suite drives two isolated Chromium contexts through the production
RoomRoast UI while the application talks to a dedicated Supabase test project.
Room creation, joining, reconnect, game progression, answer submission,
deadlines, ranking, and departure rules use the production RPCs and realtime
invalidation table.

The primary lifecycle tests do not mock Supabase. The 20-player layout test is
the one explicit exception: it replaces only the read projection after a real
room has been created, so full-capacity layout can be checked without creating
20 accounts. It is a presentation stress fixture, not lifecycle coverage.

## Required environment

Set these only in the test runner process:

| Variable | Purpose |
| --- | --- |
| `ROOMROAST_E2E_SUPABASE_URL` | Dedicated local, E2E, test, or staging Supabase API URL |
| `ROOMROAST_E2E_SUPABASE_PUBLISHABLE_KEY` | Browser-safe publishable/anon key for that project |
| `ROOMROAST_E2E_SUPABASE_SERVICE_ROLE_KEY` | Node-only user provisioning and cleanup |
| `ROOMROAST_E2E_BASE_URL` | Optional app URL; defaults to `http://127.0.0.1:3101` |
| `ROOMROAST_E2E_ALLOW_REMOTE` | Set to `1` only for a dedicated HTTPS remote test project whose generated hostname has no test marker |

The authenticated config refuses hosts that are not localhost or visibly named
`e2e`, `test`, or `staging`, unless the remote opt-in is explicit. It never
forwards the service-role key to Next.js, the browser, page scripts, traces, or
attachments.

## Local Supabase

1. Install Docker Desktop and make sure its Linux engine is healthy.
2. Run `npx supabase start` from the repository.
3. Map the local CLI status values to the three variables above:
   `API_URL` to the E2E URL, the local anon/publishable key to the E2E
   publishable key, and the local service-role key to the E2E service-role key.
4. Reset/apply the checked-in migrations when a clean database is required:
   `npx supabase db reset`.

Do not point the suite at a personal or production project.

## Build and run

Next.js embeds public environment values at build time. Build with the same URL
and publishable key that the test process will use:

```powershell
$env:NEXT_PUBLIC_SUPABASE_URL = $env:ROOMROAST_E2E_SUPABASE_URL
$env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = $env:ROOMROAST_E2E_SUPABASE_PUBLISHABLE_KEY
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY = ""
npm.cmd run build
npm.cmd run test:e2e:auth
```

Run the existing mocked/public smoke suite separately with `npm.cmd run
test:e2e`. Its config intentionally excludes `*.real.spec.ts`.

## Isolation and diagnostics

Every test provisions new confirmed auth users with a unique run ID. Teardown
finds rooms through server-owned identity rows, deletes dependent data in
foreign-key order, removes profiles and auth users, and verifies that rooms,
voice sessions, and voice signals are gone.

On failure, Playwright retains:

- trace
- screenshot
- video
- HTML report
- axe violation attachments
- a JSON attachment containing the non-secret run ID, room codes, and user IDs

Authenticated artifacts are written under `test-results/authenticated` and
`playwright-report/authenticated`.

## Host-departure contract

The checked-in RPC contract does not transfer host authority:

- a lone host may leave an open lobby; the room closes
- a host with another active lobby player receives
  `ROOMROAST_HOST_CANNOT_LEAVE`
- a host cannot leave after the game starts or completes
- non-host departure marks only that player left/disconnected
- reload is reconnect behavior, not a leave operation

The suite asserts these server outcomes and never promotes a client to host.

## CI sequence

A repeatable CI job should:

1. start a fresh local Supabase stack
2. apply all repository migrations
3. export the three E2E variables without printing their values
4. build the production Next.js bundle with the matching public values
5. run TypeScript, ESLint, unit/security tests, public E2E, and authenticated E2E
6. always run Supabase stop/cleanup in the job teardown
7. upload authenticated Playwright artifacts only on failure

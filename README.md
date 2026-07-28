# RoomRoast

RoomRoast is a real-time multiplayer party-game platform where players join private rooms, play synchronized matches across separate browsers, submit roasts to each other, vote anonymously, and trust the server to keep every score, phase, and timer honest.

This README documents the **actual state of the codebase**, not a roadmap. Every claim below links back to a file or migration that proves it.

---

## Project Status

RoomRoast is under active development. The shape of the current codebase is:

| System | State |
| --- | --- |
| **Browser-only multiplayer demo** (`local-demo` transport) | Complete. Runs with no backend, uses `BroadcastChannel` + `localStorage` for cross-tab sync. |
| **Supabase multiplayer** (rooms, lobby, game, Roast Battle) | Schema, migrations, RPC contracts, and TypeScript wrappers complete. **End-to-end PostgreSQL validation is still pending a Docker-equipped host**; until that pass, the production transport is best treated as *contract-verified, not runtime-verified*. |
| **Roast Battle mode** | Contracts, parsers, self-vote trigger, moderation blocklist, and UI scaffolding shipped. Final UI polish is in progress; security properties verified by `tests/roast-battle-mode.test.ts` and `tests/roast-battle-multi-user.test.ts`. |
| **AI quiz generation** | Production `/api/quiz-generator` route with authenticated rate-limiting and a deterministic mock fallback. Requires `OPENAI_API_KEY` for live generations. |
| **Authentication** | Supabase email/password auth with a self-contained demo fallback (`lib/demo-auth.ts`) when Supabase is not configured. Anonymous guest sign-ins are supported for multiplayer with a CAPTCHA token. |
| **Voice chat** | Voice-chat foundations ship under `lib/voice/` and `components/voice/`: **media-device handling**, **microphone and connection state management**, **preferences**, **retry logic**, **validation**, **quality tracking**, and **security boundaries**. Full real-time multi-device voice calling is still under development and has not been verified as production-ready. |
| **Public deployment** | Not yet published. The repository is configured for local Supabase development first. |
| **Tests** | 172 / 172 passing under Node's built-in test runner. Coverage is contract-focused (RPC signatures, parsers, schema assertions, multi-user simulations through a scripted adapter); the project does not yet run a Playwright multi-browser suite. |

The last full validation cycle on this host (Windows, 2026-07-27) reported:

```
npm run typecheck:    exit 0
npm run lint:         exit 0
npm test:             172 pass / 172 tests
npm run build:        exit 0
```

Live PostgreSQL validation (`npx supabase db reset --local`) was **not** executed — the host's Docker daemon is offline. See [`docs/local-supabase-runtime.md`](docs/local-supabase-runtime.md) for the steps that have not yet been verified on this machine.

---

## Why I Built It

I wanted a party game that worked across my friends' laptops the first time they tried it — without a setup call, a tutorial, or a script. Most "multiplayer" tutorials fall apart on the second device or the second refresh, and that is the part I wanted to learn how to build.

So RoomRoast became a structured way to practice every layer of a live system at once: a serious schema, authoritative server state, reconnect handling, real-time invalidations, phase-machine discipline, and the unglamorous but important work of validating input from the browser.

---

## Core Features

Features are listed only if the repository contains code that proves they exist.

### Rooms, codes, and identity

- Six-character public room codes from the Crockford-style alphabet in `lib/room-code.ts`, validated everywhere on both client and server with the same regex (`PRODUCTION_ROOM_CODE_PATTERN`).
- Server-derived host identity — the browser sends no host flag, the SQL RPC checks `roomroast_room_identities.host_auth_user_id operator(pg_catalog.=) auth.uid()`.
- Fixed landing-page demo room (`RR482`) acts as a one-click playable preview without any account.
- Session scoping via `sessionStorage` keys and `lib/multiplayer/reconnect-storage.ts`, which only stores room code + client session ID — never player IDs, scores, or phases.

### Server-authoritative multiplayer

- **PostgreSQL** is the single source of truth. Browser clients never write scores, phases, or deadlines directly.
- **Row Level Security** enabled on every RoomRoast table (`enable row level security` in every migration).
- **Security-definer** Postgres functions for every privileged action, with `set search_path = pg_catalog` baked into each body.
- Public REST-shaped read surfaces live in **`SECURITY INVOKER`** projections (`roomroast_build_game_state`, `roomroast_build_lobby_state`) that re-derive the caller's identity from `auth.uid()` on every call.
- A reusable `MultiplayerRpcAdapter` interface (`lib/multiplayer/room-client.ts`) injects a Supabase-compatible client into every wrapper; tests use scripted stub adapters so the contract can be exercised without a live backend.

### Reconnect and refresh handling

- Versioned, room-scoped reconnect hints in `localStorage`, *never* authoritative game state.
- A `restoreMultiplayerLobby` helper deduplicates concurrent reconnect attempts so a refresh-during-reconnect only fires one RPC roundtrip (`tests/multiplayer-room-ui-integration.test.ts`).
- A submission gate (`createSubmissionGate`) refuses to start a second concurrent RPC; a `latestRequestGuard` invalidates stale optimistic updates.
- A reconnect-player RPC (`roomroast_reconnect_player`) rehydrates identity, host status, and voted/submitted state.

### Roast Battle mode

- Seven-phase server-authoritative machine: `lobby → roast_prompt → roast_submitting → roast_revealing → roast_voting → roast_results → final` (see `ROAST_BATTLE_PHASES` in `lib/multiplayer/roast-battle-types.ts`).
- Anonymous reveal: author identity is hidden until the `roast_results` phase, enforced both in the SQL projection and the parser invariant.
- **Self-vote prevention** by `BEFORE INSERT` trigger on `roomroast_roast_votes` rather than a `CHECK` constraint — the SQL uses a trigger because cross-table `CHECK` constraints would be invalid.
- **One vote per player per round** enforced by a `UNIQUE (room_id, roast_round_id, player_id)` index.
- **One submission per player per round** enforced by a `UNIQUE (room_id, roast_round_id, player_id)` index on `roomroast_roast_submissions`.
- **Moderation baseline** in `lib/moderation/roast-moderation.ts`: trim, length clamp (2–280 chars), control-character rejection, and a configurable `DEFAULT_ROAST_BLOCKLIST` of targeted and slur terms applied both client-side and via PostgreSQL POSIX regex (`\y` word boundaries) in the migration.
- **Report action** via `roomroast_report_roast` for hostile submissions.
- Server-defined "rule of three" prompts per round; client picks them up from state and renders them.

### Reactions

- Nine reaction IDs (`wow`, `angry`, `surprised`, `heart`, `blush`, `rage`, `grin`, `laugh`, `dying-laugh`) allowlisted in `lib/reactions/reaction-config.ts`.
- 2-second per-player cooldown (`clearsReactionCooldown`), validated in `tests/reactions.test.ts`.
- Phase-bound: reactions are accepted only during `question`, `reveal`, and `leaderboard`, not in lobby/final.

### Quiz content + AI quiz generation

- A seeded quiz library in `lib/quiz-data.ts` for instant demos.
- A persisted user quiz library (`Quiz[]` in `localStorage` + AI-generated variants).
- An authenticated `/api/quiz-generator` route with server-side rate-limiting, schema validation, openAI provider, and a deterministic mock fallback when the API key is absent.

### Lobby + game UI

- Live lobby projection (`roomroast_build_lobby_state`) returns player nicknames, avatars, and connection state but never player IDs or session tokens.
- Real-time-lite channel: a `roomroast_lobby_invalidations` row is bumped on every relevant mutation, and a `Realtime` publication forwards only `{ room_code, revision, invalidated_at }` — clients refetch authoritative state, they never mutate from the payload.
- Host controls: start, advance, pause/resume, manual reveal, leaderboard, end game.
- Player controls: submit, retain answer lock, scroll reactions, see reveal/leaderboard/final.

### Persistence and accessibility

- Reduced-motion CSS tokens (`--motion-instant`, `--motion-micro`, `--motion-component`, `--motion-section`) respected across animations.
- Persistent quizzes, results (last 20), per-tab session IDs.
- Visible 3px focus rings, labelled controls, live regions for round/phase changes, 44px minimum tap targets.
- Color is never the only signal: every state has text, iconography, or shape.

---

## Screenshots and Demo

Screenshots are committed to `docs/screenshots/` once polished captures exist. Today, the placeholders below are intentional — do not treat the missing images as bugs.

<!-- TODO: place screenshots inside docs/screenshots/ before publishing.
     Suggested filenames:
       docs/screenshots/landing.png
       docs/screenshots/host-setup.png
       docs/screenshots/lobby.png
       docs/screenshots/active-round.png
       docs/screenshots/roast-battle.png
       docs/screenshots/leaderboard.png
       docs/screenshots/final-podium.png
-->

<!-- DEMO VIDEO: link a public demo once one is recorded. -->
<!-- LIVE URL: link a deployment once it ships. -->

The jester mascot and logo PNGs referenced by the UI live under `public/` (`roomroast-logo-v2.png`, `roomroast-jester-mascot.png`, `roomroast-jester-mascot-clean.png`). They are documented as **technical fallbacks** in [`docs/brand-assets.md`](docs/brand-assets.md), not final brand assets.

---

## How RoomRoast Works

Two transports live side by side, chosen per room by [`lib/multiplayer/contracts.ts`](lib/multiplayer/contracts.ts):

1. **`local-demo`** — the fixed `RR` room uses `BroadcastChannel` + `localStorage` for cross-tab sync. No backend required. Useful for the landing-page preview.
2. **`supabase`** — every other code path goes through `auth.uid()`-validated RPCs.

The lifecycle, end to end:

1. **Host signs in** (real Supabase auth or in-process demo fallback).
2. **Host creates a room** → `roomroast_create_room` binds quiz, settings, public questions, and private correctness data into a server record.
3. **Server returns a code** and the host's session ID; the browser stores only `{ roomCode, clientSessionId }` for reconnect.
4. **Players join** through `/join` with a code, nickname, and avatar → `roomroast_join_room` decides whether to join, reconnect, rejoin, or reject (full, started, closed, taken).
5. **Lobby sync** flows through `roomroast_lobby_invalidations` (Realtime channel emits only `{ room_code, revision, invalidated_at }`; clients refetch authoritative state).
6. **Host starts the game** → `roomroast_start_game` is host-only, locks eligibility, and inserts `roomroast_round_players` rows.
7. **Each round** is a strict phase machine on the server. Players call `roomroast_submit_answer` or `roomroast_submit_roast`; the server enforces deadlines, eligibility, and idempotency.
8. **Reveal, voting, and results** are phase-gated. Daylight between phases never lets a client mutate authoritative state from the realtime payload.
9. **Host advances** (`roomroast_advance_game`, `roomroast_close_roast_voting`, `roomroast_advance_roast_round`) — only after the server-side precondition holds.
10. **Reconnect** restores player identity, host status, and submitted/voted state. The browser keeps a versioned, room-scoped hint so a refresh-during-reconnect only fires one RPC roundtrip.

The shared base URL contract is documented in [`docs/route-matrix.md`](docs/route-matrix.md) and the deployment / runtime walkthrough in [`docs/local-supabase-runtime.md`](docs/local-supabase-runtime.md).

---

## Technical Highlights

### Server-authoritative multiplayer

The browser is treated as untrusted. Every important action — create room, join, start, submit answer, cast vote, close voting, resolve round, advance — is a Postgres function, not a REST on a single table. The schema separates **public** projection tables (joins, lobby, current question) from **private** correctness tables (correct index, explanation). Browser code never selects the private columns.

### Reconnect and connection handling

`lib/multiplayer/reconnect-storage.ts` retains only `{ roomCode, clientSessionId, version }` in `localStorage`. The server-side `roomroast_reconnect_player` rebuilds host status, eligibility, and the participant session from scratch — no player IDs, scores, or phases are ever trusted from the client hint. A `restoreMultiplayerLobby` helper deduplicates concurrent reconnects. A `createSubmissionGate` blocks duplicate in-flight RPCs; a `latestRequestGuard` invalidates stale optimistic UI after a successful refetch. See `tests/multiplayer-room-ui-integration.test.ts` for the contract tests.

### Roast Battle mode

Distinct from the quiz mode, Roast Battle adds a free-text rhythm:

1. Host starts the battle (`roomroast_start_roast_battle`).
2. Players submit roasts (`roomroast_submit_roast`) — no correctness, anonymized.
3. The server trims, length-clamps, control-rejects, and runs a moderation check.
4. Host opens reveal (`roomroast_open_roast_voting`), which copies submissions to an anonymous reveal table.
5. Players vote (`roomroast_cast_roast_vote`) — server refuses duplicates and self-votes.
6. Host closes voting (`roomroast_close_roast_voting`) — server resolves scoring idempotently.
7. Host advances (`roomroast_advance_roast_round`) — server stamps `round_resolved_at` once and clears deadlines.

A `ROOMROAST_INVALID_MODE` error code gives a typed, retryable message when a Roast Battle RPC is called on a quiz room.

### Supabase and database security

- **PostgreSQL 15+** with Row Level Security enabled on every RoomRoast table.
- **Security-definer** RPCs use `set search_path = pg_catalog` to prevent search-path injection.
- Every application table reference in RPC bodies is qualified: `public.roomroast_…`, never a bare identifier.
- Service-role credentials are never read by the browser — `NEXT_PUBLIC_SUPABASE_URL` + a publishable key are the only env vars exposed to the client.
- Authenticated role grants on server-only RPCs are explicit (`grant execute on function … to authenticated`).
- A self-vote trigger raises `ROOMROAST_SELF_VOTE_FORBIDDEN` instead of a CHECK constraint that PostgreSQL would refuse.

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["Next.js App Router (app/, components/)"]
    Client["Multiplayer client wrappers<br/>(lib/multiplayer/room-client.ts,<br/>roast-battle-client.ts)"]
    UI --> Client
  end

  subgraph Local["Browser-only demo (no backend)"]
    Broadcast["BroadcastChannel"]
    Storage["localStorage + sessionStorage"]
    Broadcast <--> Storage
    UI -. "local-demo transport" .-> Broadcast
  end

  subgraph Supabase["Supabase (validated config required)"]
    Auth["Supabase Auth<br/>email/password + anonymous"]
    PostgREST["PostgREST"]
    Realtime["Realtime channel<br/>roomroast_lobby_invalidations only"]
    RPCs["SECURITY DEFINER Postgres RPCs<br/>7 migrations in supabase/migrations/"]
    DB[("PostgreSQL<br/>RLS on every RoomRoast table")]
    Auth --> DB
    PostgREST --> RPCs
    RPCs --> DB
    DB -. invalidation rows .-> Realtime
  end

  subgraph AI["AI quiz generation (server-only)"]
    OpenAI["OpenAI API<br/>OPENAI_API_KEY"]
    Fallback["Deterministic mock fallback"]
    OpenAI --> Fallback
  end

  Client -- "auth.uid() + RPC calls" --> Supabase
  UI -- "/api/quiz-generator" --> AI
```

The diagram reflects today's reality: only the public questions, lobby invalidations, and reactions are streamed in realtime; correctness is locked away server-side.

---

## Tech Stack

Generated from `package.json` and observed configuration:

| Layer | Choice |
| --- | --- |
| Framework | Next.js `16.2.9` (App Router) |
| UI | React `19.2.4`, Tailwind CSS `^4`, `motion` `^12.42.2` |
| Language | TypeScript `^5` (strict) |
| Realtime backend | Supabase (`@supabase/supabase-js` `^2.108.2`) |
| Database | PostgreSQL (via Supabase migrations) |
| AI provider | `openai` `^6.46.0` (server-side only) |
| Auth | Supabase email/password + anonymous-with-CAPTCHA + demo fallback |
| Lint | ESLint `^9` (`eslint-config-next` `16.2.9`) |
| Tests | Node's built-in `node:test` runner (compiled through `tsconfig.test.json`) |
| Typecheck | `tsc --noEmit --incremental false` |
| Local DB | Supabase CLI `2.109.1` pinned via `supabase/config.toml` |

There is no Docker dependency for the **local-demo** transport — only `npm install && npm run dev` is required for that path.

---

## Repository Structure

```text
app/                     App Router pages
  host/                  Host setup UI
  join/                  Join code entry
  room/[code]/           Lobby + game shell, picks transport per code
  quizzes/, quiz-sets/   Library + AI-assisted editor
  auth/, login/, signup/ Auth flows (Supabase + demo fallback)
components/             Shared UI (lobby, game, theme, brand, layout)
  multiplayer-lobby.tsx  Host-controlled lobby UI
  multiplayer-game.tsx   Server-state game UI
  roast-battle-game.tsx  Roast Battle phase UI
hooks/                   useAuth, use-game-reactions
lib/
  multiplayer/           Transport contracts + SafeFetch wrappers
  supabase*/             Client creation (lazy, with config check)
  moderation/            Blocklist + length/clamp checks (JS parity with PG regex)
  ai-quiz/               Server-side generator with mock fallback
  reactions/             Reaction ids, validation, cooldowns
  game/, quiz-data.ts, roasts.ts  Local-demo scoring + content
  types.ts               Shared domain types
supabase/
  config.toml            Local-only config, no remote link
  migrations/            7 ordered SQL migrations
tests/                   node:test units + multi-user adapter scripts
docs/                    route-matrix, design-system, brand-assets, runtime
```

---

## Local Development

### 1. Clone and install

```bash
git clone https://github.com/tanzeemmahib/roomroast.git
cd roomroast
npm install
```

### 2. Try the browser-only demo (no backend)

```bash
npm run dev
```

Open `http://localhost:3000`, click into the landing preview, and use **Join code `RR482`** to test the in-tab multiplayer flow. Open a second tab on the same browser profile to see live cross-tab sync.

### 3. Set up local Supabase (optional, for internet multiplayer + Roast Battle end-to-end)

From [`docs/local-supabase-runtime.md`](docs/local-supabase-runtime.md):

```powershell
docker version
npx --yes supabase@2.109.1 start
npx --yes supabase@2.109.1 db reset --local
```

`docker version` must show both **Client** and **Server** sections — Docker Desktop's backend must be running. On a host where Docker is offline, this step is the documented blocker.

The reset must apply these migrations in order:

1. `20260712160000_roomroast_multiplayer_foundations.sql`
2. `20260712190000_roomroast_room_lifecycle_rpcs.sql`
3. `20260713120000_roomroast_room_lifecycle_controls.sql`
4. `20260713150000_roomroast_lobby_projection.sql`
5. `20260713180000_roomroast_lobby_realtime_invalidations.sql`
6. `20260722120000_roomroast_authoritative_game_loop.sql`
7. `20260801120000_roomroast_roast_battle.sql`

After reset, copy the URL and publishable key into `.env.local` (gitignored):

```text
NEXT_PUBLIC_SUPABASE_URL=<local API URL>
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<local anonymous key>
```

### 4. Optional AI quiz generation

Add `OPENAI_API_KEY` to `.env.local` **without** the `NEXT_PUBLIC_` prefix — it must never reach the browser. When absent, `/api/quiz-generator` falls back to a deterministic mock so the app still works end-to-end.

---

## Environment Variables

Documented by **name only**. Never commit real values.

| Variable | Where it's read | Required for |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `lib/supabase.ts`, `lib/supabase/multiplayer-client.ts` | Real multiplayer transport |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Same files. Newer surface. Preferred over the legacy key. | Real multiplayer transport |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Same files. Legacy alternative read as a fallback. | Real multiplayer transport (legacy) |
| `OPENAI_API_KEY` | `lib/ai-quiz/*`. **Server-only** — never put a `NEXT_PUBLIC_` prefix here. | Live AI quiz generation |

Never commit or commit history:

- A Supabase `service_role` key.
- A Supabase JWT secret.
- A Postgres connection string with a password.
- The OpenAI API key.
- Any `supabase status` output that includes an access token.

---

## Testing and Validation

All four gates pass on the current host today. Last run, 2026-07-27:

| Command | Exit | Notes |
| --- | ---: | --- |
| `npm run typecheck` | 0 | `tsc --noEmit --incremental false` |
| `npm run lint` | 0 | `eslint` over the whole repo |
| `npm test` | 0 | **172 / 172 tests pass** |
| `npm run build` | 0 | All routes generated; static and dynamic split captured |

Test categories implemented today (filenames under `tests/`):

- `logic.test.ts` — local scoring engine and rule of three.
- `reactions.test.ts` — reaction ids, allowlists, cooldown, phase binding.
- `ai-quiz-generator.test.ts` — request validation, rate limit, mock fallback.
- `multiplayer-foundations.test.ts` — schema invariants, RLS posture, search-path hardening.
- `multiplayer-lobby-controls-ui.test.ts` — UI does not touch authoritative state.
- `multiplayer-lobby-projection.test.ts` — server projection, membership check.
- `multiplayer-lobby-realtime-frontend.test.ts` — client wraps realtime as invalidation.
- `multiplayer-lobby-realtime-invalidation.test.ts` — invalidation trigger correctness.
- `multiplayer-room-controls.test.ts` — host-only controls.
- `multiplayer-room-ui-integration.test.ts` — full player UI under a scripted adapter.
- `multiplayer-game-loop.test.ts` — round resolution, scoring, advance semantics.
- `roast-battle-mode.test.ts` — migration contract, parser invariants, self-vote trigger, RLS grants per table.
- `roast-battle-multi-user.test.ts` — multi-user submit/vote/advance flow against a stub adapter.
- `roast-blocklist-contract.test.ts` — JS parity tests for the SQL `\y` word-boundary regex.

> Live PostgreSQL integration tests (against a real Supabase database) are **not** yet part of the suite. They run against a stub RPC adapter. The full runtime assertion is in `docs/local-supabase-runtime.md` and awaits Docker.

The full `npm test` run completes in a few seconds. If you want a faster compile-only smoke test that builds the same `.test-build/` artifacts without executing any test files, use `npm run typecheck`. To filter the test runner to a single file or pattern, see `node --help test` for the `--test-name-pattern` and positional-path options.

The `test` script compiles through `tsconfig.test.json` first, so all referenced modules must typecheck before the suite can run.

---

## Current Limitations

The list is honest, not a list of marketing unknowns:

- **Live PostgreSQL validation** is blocked on this host by the missing Docker backend. The schema is source-reviewed and migration-tested (every table, trigger, and grant is asserted), but a true reset-and-replay pass still needs a Docker-equipped machine.
- **No Playwright multi-browser suite** today. End-to-end multiplayer flow is exercised through a scripted adapter that stands in for Supabase. Adding Playwright is on the roadmap.
- **Voice chat is not yet production-ready.** Foundations listed under *Project Status* ship today (`lib/voice/` + `components/voice/`); full real-time multi-device voice calling is still under development and has not been verified as production-ready.
- **No production deployment yet.** Local Supabase is the only verified environment for now.
- **Mobile polish is partial.** The layouts are responsive and accessible, but a dedicated mobile QA pass has not been written up.
- **No analytics, no progression, no replay system.** The repository is honest about the gap rather than implying these are wired up.
- **Anonymous multiplayer guest sign-in** depends on CAPTCHA + Supabase anonymous auth — a deploy must keep both configured, and end-to-end verification still depends on a live database.

---

## Roadmap

Items traceable to repository state, not invented vision:

1. **End-to-end PostgreSQL validation** — run `npx supabase db reset --local` against a Docker-equipped host, then add an integration test that exercises every Roast Battle security property (`ROOMROAST_SELF_VOTE_FORBIDDEN`, duplicate-submission idempotency, host-only close voting, score idempotency, RLS direct-access rejection).
2. **Playwright multi-browser suite** — three browser profiles, deterministic quiz fixtures, network interruption simulation, host/player reconnect.
3. **Voice production-readiness** — the `lib/voice/` foundations and `components/voice/` surfaces already exist; the next milestone is cross-browser, multi-device runtime validation, a real end-to-end voice-session test in `tests/`, and a sign-off pass before the README can drop the "still under development, not verified as production-ready" caveat.
4. **Mobile QA** — extended viewport coverage, touch-target audit, reduced-motion replay on real devices.
5. **Anonymous-replay protection** — extend the moderation layer with rate-limit telemetry and a denylist surfacing UI for the host.

---

## What I Learned

The genuine lessons, not the cliché ones:

- **Server authority is the only way to stop frontend drift.** Even with strict parsers and React state discipline, the easiest way out of every multiplayer bug I hit was moving the rule into a Postgres function and asserting it from both sides.
- **The realtime channel is for "refetch me", not for "render me".** Streaming intent (room update, vote) instead of state (the row) is the difference between a multiplayer system that survives dropped messages and one that double-counts them.
- **Reconnects are the test that matters most.** Most "two-player" tests pass with both players clicking in lockstep. Real life is different. Building `restoreMultiplayerLobby` to dedupe concurrent reconnects taught me more than any happy-path test.
- **A `CHECK` constraint is not a foreign key.** PostgreSQL will refuse a cross-table `CHECK`. Realizing that, then reaching for a `BEFORE INSERT` trigger over a column-level `CHECK`, is the kind of lesson you only get by reading your own migration three times.
- **Type-only parsers pay for themselves.** The `parseRoastBattleStateRpcResponse` invariant system is verbose, but it is the reason no client has ever trusted a malformed server payload.
- **Validation beats paranoia.** Tests with stub adapters run instantly, cost nothing, and catch the contract regressions that actually hurt users. They are not a substitute for Playwright, but they are what kept this codebase green for weeks of fast iteration.

---

## Author

Built and maintained by **Tanzeem Mahib** — [github.com/tanzeemmahib](https://github.com/tanzeemmahib).

# RoomRoast

<p align="center">
  <strong>A server-authoritative multiplayer quiz game built for fast, competitive game nights.</strong>
</p>

<p align="center">
  RoomRoast combines private rooms, synchronized rounds, live reactions, peer-to-peer voice,
  reconnect support, and deterministic scoring in a responsive Next.js application.
</p>

<p align="center">
  <a href="#product-overview">Product</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#testing-and-verification">Verification</a> ·
  <a href="#local-development">Run locally</a> ·
  <a href="https://github.com/tanzeemmahib/roomroast/issues">Issues</a>
</p>

<p align="center">
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16.2.9-111111?logo=nextdotjs">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white">
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-PostgreSQL-3FCF8E?logo=supabase&logoColor=white">
  <img alt="WebRTC" src="https://img.shields.io/badge/voice-WebRTC-2B6CB0">
  <img alt="Playwright" src="https://img.shields.io/badge/E2E-Playwright-2EAD33?logo=playwright&logoColor=white">
  <img alt="218 of 218 automated tests passed" src="https://img.shields.io/badge/tests-218%2F218%20passed-2EA44F">
</p>

<p align="center">
  <img src="docs/screenshots/landing-desktop.jpg" alt="RoomRoast landing page with the Turn any room into a rivalry headline and live game preview" width="1200">
</p>

> **Current status:** the application, contract test suite, public browser tests, and production
> build are verified locally. The authenticated two-client Playwright suite is implemented and
> discovered, but its runtime status remains pending until an isolated Supabase test environment
> is available. It is not reported as passing.

## Product overview

RoomRoast turns a shared quiz into a synchronized social game:

1. Players authenticate, then create a room or join one with a six-character invite code.
2. The host chooses the quiz and room settings while everyone joins the live lobby.
3. Each browser receives the same server-controlled question, phase, and deadline.
4. Players lock answers, react, and optionally talk through audio-only WebRTC.
5. The backend resolves each round and returns the same ordered final ranking to every participant.

The repository also includes replays, read-only spectator views, profile progression, public
leaderboards, analytics surfaces, and an optional server-side AI quiz generator. These supporting
features build on the same authenticated data model; the multiplayer room remains the core product.

## Product showcase

The images below are captures of the application in this repository. Gameplay and results use the
clearly labelled browser-local demo transport so the documentation capture creates no users or
Supabase data.

| Host setup | Active answer reveal |
| --- | --- |
| <img src="docs/screenshots/host-setup-desktop.jpg" alt="RoomRoast host setup screen for selecting a quiz, game mode, timer, and room settings" width="700"> | <img src="docs/screenshots/gameplay-desktop.png" alt="RoomRoast active answer reveal showing the question, four choices, correct answer, explanation, and host action" width="700"> |
| A guided launch flow keeps quiz and room configuration in one place. | The active state makes the phase, result, explanation, and next host action explicit. |

<p align="center">
  <img src="docs/screenshots/results-desktop.png" alt="RoomRoast final results screen with podium, scores, and room awards" width="1100">
</p>
<p align="center"><em>Final rankings, podium treatment, and room awards.</em></p>

<p align="center">
  <img src="docs/screenshots/landing-mobile.jpg" alt="RoomRoast landing page at a 390 pixel mobile viewport" width="260">
  &nbsp;&nbsp;&nbsp;
  <img src="docs/screenshots/lobby-mobile.jpg" alt="RoomRoast demo lobby at a 390 pixel mobile viewport with room code and player lineup" width="260">
</p>
<p align="center"><em>Purpose-built mobile landing and lobby layouts at 390 px.</em></p>

## Engineering highlights

### Server authority instead of client consensus

The browser never decides who may host, whether a deadline is still open, whether an answer counts,
or how scores are ordered. Authenticated PostgreSQL RPCs lock and mutate the relevant room state;
private correctness data stays separate from the public question projection. Unique constraints and
RPC checks prevent a player from submitting more than once for the same round.

Why it matters: two browsers can refresh, lag, or receive events in different orders without
becoming competing sources of truth.

### Realtime as invalidation, not authority

Supabase Realtime publishes a small room invalidation record containing a room code, revision, and
timestamp. Clients validate that payload, coalesce bursts of notifications, and refetch the full
authoritative lobby or game projection through an RPC.

Why it matters: duplicated or delayed realtime messages trigger convergence instead of duplicate
players, submissions, scores, or phase transitions.

### Refresh and reconnect without trusting local state

Local storage keeps only a versioned room code and client-session hint. After reload, the
authenticated `roomroast_reconnect_player` and projection RPCs restore membership, phase, answer
lock, score, and host status. Submission gates and latest-request guards stop duplicate in-flight
actions and stale responses from replacing newer state.

### Audio-only WebRTC mesh

Voice uses one `RTCPeerConnection` per remote participant. The client implements perfect-negotiation
collision handling, trickle ICE, remote audio playback, real microphone mute through
`MediaStreamTrack.enabled`, speaking detection, bounded ICE restart attempts, and explicit teardown.
Supabase carries validated signalling metadata and presence; audio media stays peer-to-peer.

### Real-browser test design

The authenticated Playwright harness is designed to provision isolated users from Node, sign each
user into a separate browser context through the real login UI, and exercise the public RPC-backed
application. It is configured to record traces, screenshots, video, browser errors, and run
identifiers on failure, then delete data in foreign-key-safe order and verify that rooms, voice
sessions, and signals are gone.

## Architecture

```mermaid
flowchart LR
    UserA["Browser A<br/>Next.js + React"] <--> Voice["Peer-to-peer<br/>WebRTC audio"]
    Voice <--> UserB["Browser B<br/>Next.js + React"]

    UserA -->|sign in| Auth["Supabase Auth"]
    UserB -->|sign in| Auth

    UserA -->|validated RPC actions and reads| RPC["PostgreSQL RPC layer"]
    UserB -->|validated RPC actions and reads| RPC
    RPC --> DB[("PostgreSQL<br/>RLS + authoritative state")]

    DB -->|sanitized invalidation row| Realtime["Supabase Realtime"]
    Realtime -->|refetch signal| UserA
    Realtime -->|refetch signal| UserB

    UserA -->|voice signalling metadata| Signal["Voice RPCs + Realtime"]
    UserB -->|voice signalling metadata| Signal
    Signal --> DB

    Tests["Playwright Node runner"] -->|isolated browser contexts| UserA
    Tests -->|test-only provisioning and cleanup| Auth
    Tests -->|test-only cleanup| DB
```

### Data flow

- **Authentication:** Supabase establishes the user identity used by every protected room RPC.
- **Room actions:** create, join, leave, start, answer, and advance requests are validated and
  committed by PostgreSQL functions.
- **State reads:** lobby and game projections are rebuilt for the authenticated caller and parsed by
  strict TypeScript runtime validators before rendering.
- **Realtime:** database changes publish an invalidation; clients refetch rather than render the
  event payload as state.
- **Voice:** Supabase validates and relays signalling metadata. Once negotiated, microphone audio
  moves directly between peers.

## Multiplayer authority model

| Responsibility | Authority |
| --- | --- |
| Authentication and room membership | Server |
| Host permissions | Server |
| Phase, active round, and deadline | Server |
| Answer eligibility and acceptance | Server |
| Scoring, streaks, statistics, and final ranking | Server |
| Realtime event validation followed by refetch | Client requests; server response is authoritative |
| Rendering, focus, and local interaction feedback | Client |
| Microphone track enabled state | Client |
| Voice-session membership and signalling validation | Server |
| WebRTC media connection | Peers |

### Host-departure contract

The current code intentionally has no host transfer:

- A lone host leaving an open lobby closes the room.
- A host cannot leave an open lobby while another active player remains.
- A host cannot leave after gameplay begins.
- Reloading uses the reconnect path and is not treated as an explicit departure.
- No browser promotes itself or becomes locally authoritative.

These rules are enforced by `roomroast_leave_room`, not inferred by the UI.

## Technology stack

| Responsibility | Technology |
| --- | --- |
| Frontend | Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, Motion |
| Backend and data | Supabase Auth, PostgreSQL, PostgREST RPCs, Supabase Realtime |
| Multiplayer safety | Row-level security, security-definer RPCs with fixed search paths, runtime schema validation |
| Voice | WebRTC, Media Capture and Streams APIs, Supabase-backed signalling |
| Optional AI | Server-only OpenAI SDK route with authentication, validation, and request limits |
| Testing | Node test runner, Playwright, axe-core, TypeScript, ESLint |

No public deployment URL or CI workflow is present in the repository, so this README reports local
verification rather than displaying a deployment or CI badge.

## Testing and verification

### Verified

The latest repository verification reports:

```text
TypeScript typecheck        Passed
ESLint                      Passed
Automated tests             218 / 218 passed
Production build            Passed
Public Playwright tests     8 / 8 passed
Authenticated discovery    6 scenarios discovered
git diff --check            Passed
```

The 218-test suite covers application logic and database/security contracts, including room
lifecycle RPCs, authoritative game transitions, projections, invalidation behavior, domain events,
replays, spectators, analytics, progression, reactions, and voice foundations.

The eight public Playwright tests cover the landing-to-host path, the labelled demo lifecycle,
production/demo isolation, microphone safety, keyboard-accessible mobile navigation, the recoverable
404, replay rendering, spectator controls, and private-by-default progression surfaces.

"Six scenarios discovered" confirms that Playwright loads and enumerates the authenticated files. It
does **not** mean the authenticated scenarios have run.

### Pending runtime verification

The authenticated suite is implemented but was not executed because the required local Supabase
stack could not start while Docker Desktop's Linux engine was unhealthy. It is not reported as
passing until it runs against an isolated local or remote test project.

The discovered scenarios are:

1. **Real two-client winner lifecycle:** two authenticated users create/join, play every round,
   submit through the UI, and compare the authoritative winner, score, statistics, current-player
   markers, and host-another-game/home actions on both clients.
2. **Reload and reconnect:** a submitted participant reloads, restores the authoritative phase,
   answer lock, score, and voice cleanup/reinitialization, and cannot submit twice or bypass the
   server deadline.
3. **Host-departure rejection:** the populated-lobby and active-game restrictions are asserted
   against the UI, RPC response, and database.
4. **Lone-host closure:** leaving an otherwise empty lobby closes the room and records departure.
5. **Stale-state convergence:** rapid refresh, duplicated invalidations, and delayed projections
   converge without duplicate players, submissions, or phantom phases.
6. **Twenty-player presentation fixture:** after creating a real authenticated room, the test injects
   a mocked 20-player projection to stress lobby and final-results layout at desktop and 390 px.

Scenario six is a **presentation-only fixture**, not a 20-user backend concurrency or load test.

### Failure evidence and cleanup

Authenticated runs are configured to retain failure traces, screenshots, and video. The harness
attaches generated run, room, and test-user identifiers; captures console and page errors; performs
foreign-key-ordered cleanup with a Node-only service-role client; deletes test users; and verifies
that rooms, voice sessions, and voice signals are no longer present.

## Accessibility and resilience

### Verified now

- Reduced-motion media queries disable nonessential animation.
- Visible focus styles and keyboard-operated mobile navigation are covered by public browser tests.
- Interactive controls use clear accessible names, live status regions, and responsive layouts.
- Shared controls and primary actions preserve 44 px minimum touch targets in the visual system.
- Public browser tests fail on uncaught page errors and unexpected console errors.

### Implemented, pending authenticated runtime

- axe-core WCAG 2 A/AA and 2.1 A/AA audits on landing, lobby, active question, answer reveal, and
  final results.
- Heading-order and visible-keyboard-focus assertions.
- Reduced-motion execution during a live two-client game.
- Desktop and 390 px horizontal-overflow checks.
- 44 px touch-target assertions in the 20-player presentation fixture.
- Authenticated console-error checks, reconnect checks, stale-event convergence, and cleanup checks.

## Local development

### Prerequisites

- Node.js 20 or newer
- npm
- Docker Desktop or another Docker-compatible engine for the local Supabase stack

### 1. Clone and install

```bash
git clone https://github.com/tanzeemmahib/roomroast.git
cd roomroast
npm ci
```

### 2. Start and reset local Supabase

The checked-in configuration and 13 ordered migrations live in `supabase/`.

```bash
npx --yes supabase@2.109.1 start
npx --yes supabase@2.109.1 db reset --local
npx --yes supabase@2.109.1 status
```

Create an ignored `.env.local` with the browser-safe values returned by the local stack:

```text
NEXT_PUBLIC_SUPABASE_URL=<local Supabase API URL>
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<local publishable or anon key>
```

`NEXT_PUBLIC_SUPABASE_ANON_KEY` remains supported as a legacy fallback. Do not place a service-role
key, database password, JWT secret, or provider secret in a `NEXT_PUBLIC_` variable.

### 3. Run the application

```bash
npm run dev
```

Open `http://localhost:3000`. A clearly labelled browser-local demo is available for product
exploration; authenticated multiplayer requires the configured Supabase stack.

### Optional server-side features

These variables are optional and must remain server-side unless their name explicitly begins with
`NEXT_PUBLIC_`:

| Variable | Purpose |
| --- | --- |
| `OPENAI_API_KEY` | Live AI quiz generation and AI game-master processing |
| `OPENAI_QUIZ_MODEL` | Optional quiz-generation model override |
| `ROOMROAST_AI_WORKER_SECRET` | Internal AI worker authorization |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only analytics/internal operations |
| `VOICE_STUN_URLS` | Custom STUN configuration |
| `VOICE_TURN_URLS` | Custom TURN configuration |
| `VOICE_TURN_SHARED_SECRET` | Server-side ephemeral TURN credential generation |

See [`docs/local-supabase-runtime.md`](docs/local-supabase-runtime.md) for the database runtime
walkthrough and [`docs/authenticated-e2e.md`](docs/authenticated-e2e.md) for isolated E2E setup.

## Test commands

All commands below exist in `package.json`.

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Strict TypeScript validation without emitting files |
| `npm run lint` | ESLint across the repository |
| `npm test` | Compile the test target and run the 218-test Node suite |
| `npm run build` | Create the production Next.js build |
| `npm run test:e2e` | Run the eight public Playwright tests |
| `npm run test:e2e:headed` | Run public Playwright tests with a visible browser |
| `npm run test:e2e:auth` | Run authenticated real-multiplayer tests against an approved test target |

Authenticated E2E requires:

```text
ROOMROAST_E2E_SUPABASE_URL
ROOMROAST_E2E_SUPABASE_PUBLISHABLE_KEY
ROOMROAST_E2E_SUPABASE_SERVICE_ROLE_KEY
ROOMROAST_E2E_BASE_URL                # optional; defaults to http://127.0.0.1:3101
ROOMROAST_E2E_ALLOW_REMOTE            # explicit opt-in for a dedicated HTTPS test project
```

The service-role value is consumed only by the Node test harness and is never sent to browser code.
The configuration refuses non-local targets unless the hostname is clearly test/staging or the
dedicated remote-test override is explicitly enabled. Never run authenticated tests against a
production Supabase project.

## Repository structure

```text
app/                         Next.js pages and server route handlers
components/                  Product UI, multiplayer screens, and voice controls
hooks/                       Shared React hooks
lib/
  multiplayer/              RPC clients, runtime parsers, reconnect, invalidation
  voice/                    WebRTC media, signalling, quality, and lifecycle
  replay/                   Event-stream replay reconstruction
supabase/
  migrations/               13 ordered PostgreSQL migrations
e2e/
  support/                  Auth provisioning, cleanup, accessibility helpers
  *.spec.ts                 Public and authenticated Playwright scenarios
tests/                       218 Node unit, integration-contract, and security tests
docs/                        Runtime, design, route, E2E, and screenshot documentation
public/                      Brand and atmospheric assets
```

## Security model

- RPCs derive the caller from Supabase authentication instead of accepting a client-provided user or
  host flag.
- Privileged mutations are server-authoritative PostgreSQL functions with explicit grants, fixed
  search paths, and qualified table references.
- Row-level security protects application tables, while private answer data is separated from public
  question projections.
- TypeScript parsers reject malformed RPC and realtime payloads before UI state changes.
- Database uniqueness and deadline checks enforce one accepted answer per eligible player per round.
- Voice signalling is membership-bound, schema-validated, size-limited, and flood-bounded.
- Provider and service-role credentials remain in server or Node test processes; browser bundles
  receive only explicitly public Supabase configuration.
- Authenticated test cleanup is guarded by target checks and deletes dependent records before users
  and rooms.

## Current status and next milestone

The strongest unverified area is not hidden: authenticated two-client runtime behavior still needs
execution against a healthy isolated Supabase target.

The next five steps are deliberately narrow:

1. Repair Docker Desktop's Linux engine or configure a dedicated isolated Supabase test project.
2. Reset the test database and run `npm run test:e2e:auth`.
3. Fix only failures demonstrated by runtime evidence.
4. Repeat the full authenticated suite enough times to assess flakiness.
5. Confirm every run leaves no test users, rooms, sessions, or signals.

## Why this project is technically useful

RoomRoast demonstrates more than a collection of screens. It shows how to define authority in a
multiplayer system, make realtime delivery tolerant of duplication and delay, restore users after
refresh without trusting browser state, manage WebRTC lifecycle edge cases, and build test
infrastructure that treats cleanup and environment safety as part of correctness.

## Author

Built by **Tanzeem Mahib** — [GitHub](https://github.com/tanzeemmahib).

# RoomRoast

RoomRoast is a polished, school-safe multiplayer quiz party built with Next.js 16, React 19, TypeScript, and Tailwind CSS 4. Hosts create a room, players join with a six-character code, and everyone plays through timed questions with live scoring, streaks, friendly roasts, leaderboards, and a final podium.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). To test multiplayer, create a room in one browser tab and open its join link in another tab.

Production checks:

```bash
npm run lint
npx tsc --noEmit
npm run build
npm start
```

## What is included

- Animated landing and loading experience
- Host setup with quiz, timer, player cap, game mode, and roast intensity
- Live lobby with room codes, invite copying, player joins, and host controls
- Player check-in with duplicate-name validation and eight avatars
- Timed questions, locked answers, streaks, explanations, approved roast/hype messages, and live scores
- Classic Roast, Speed Demon, and Comeback Mode with distinct scoring rules
- Pause/resume, manual reveal, next question, leaderboard, and end-game controls
- Final podium, badges, confetti, and saved game results
- Persistent quiz library with create, edit, duplicate, and delete actions
- 24 seeded questions across General Knowledge, Computer Science Basics, and McMaster Engineering Starter Pack
- Responsive layouts, reduced-motion support, keyboard focus states, error states, and sound-toggle UI

## Local persistence and realtime model

This build deliberately uses structured browser storage instead of requiring a database to run:

- Quizzes, rooms, and the latest 20 results are stored in `localStorage`.
- Room updates are delivered through `BroadcastChannel` plus the browser `storage` event.
- Player and host identities live in `sessionStorage`, keeping each tab independent.

That makes the complete game immediately playable with no account, migration, or cloud keys. The tradeoff is that realtime play is scoped to tabs in the same browser profile. For internet-facing multiplayer, the storage functions in `lib/storage.ts` are the seam to replace with Supabase Realtime, Socket.io, or another shared service; the UI and game state model do not need to change.

## Project map

- `app/` — App Router pages for home, host, join, rooms, and quiz management
- `components/room-game.tsx` — live lobby and game state UI
- `components/quiz-editor.tsx` — persistent quiz authoring
- `lib/quiz-data.ts` — seeded sets, avatars, and mode descriptions
- `lib/game.ts` — scoring, ranking, badges, and safe message pools
- `lib/storage.ts` — persistence and cross-tab realtime synchronization
- `lib/types.ts` — shared game and quiz types

All roasts are selected locally from reviewed, school-safe pools. There is no generative insult endpoint.

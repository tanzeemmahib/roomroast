# RoomRoast route matrix

All behavior is currently browser-local demo behavior unless explicitly described otherwise. Supabase is used for authentication only; room synchronization uses local storage and same-browser broadcast events.

| Route | Surface | Real boundary to preserve |
| --- | --- | --- |
| `/` | Marketing, product explanation, live preview | Creates the fixed local demo room `RR482`. |
| `/host` | Quiz/mode/settings preparation | `quiz` and `mode` query inputs; local room creation settings. |
| `/join` | Code and identity check-in | `code` query input; normalization, room lookup, local session ID. |
| `/room/[code]` | Host/player lobby, game, reveal, board, results | Room phases, host identity, room updates, scoring, reconnect behavior. |
| `/modes` | Supported ruleset discovery | Real `GAME_MODES`; partial mechanics must be described honestly. |
| `/quizzes` | Local quiz library/discovery | Local quiz/result storage; owned/built-in distinctions. |
| `/quiz-sets` | Compatibility alias | Server redirect to `/quizzes`. |
| `/quizzes/new` | Manual/AI-assisted editor | `mode=ai`; local deterministic generator contract. |
| `/quizzes/[id]/edit` | Quiz editor | Async route params; local quiz CRUD. |
| `/quizzes/[id]/play` | Solo runner | Async route params; local result persistence and scoring. |
| `/login`, `/auth/login` | Login aliases | Supabase when configured; demo auth otherwise; safe `next` redirect. |
| `/signup`, `/auth/sign-up` | Sign-up aliases | Existing provider/demo behavior. |
| `/auth/forgot-password` | Recovery request | Supabase/demo response behavior. |
| `/auth/reset-password` | Password recovery | Existing recovery session flow. |
| `/auth/verify` | Email verification state | `email` query input. |
| `/auth/callback` | OAuth/auth callback | `next` query input and safe redirect validation. |
| `/dashboard`, `/account` | Account dashboard aliases | Existing client-side demo gate and local quiz/result data. |
| `/profile` | Local identity/results profile | Existing profile storage. |
| `/settings` | Theme, sound, motion, and local data controls | Existing preference keys/defaults. |
| `/leaderboard` | Local result aggregation | No fabricated global rankings. |
| `/_not-found` | Framework fallback | Clear recovery to Join, Host, or Home. |

## Protected implementation boundaries

- Do not change storage keys or persisted shapes in `lib/storage.ts`, `lib/demo-auth.ts`, `lib/theme.ts`, or `lib/loading.ts` for styling.
- Preserve `code`, `quiz`, `mode`, `next`, `reset`, and `email` query contracts.
- Preserve lobby → question → reveal → leaderboard/paused → final phases.
- Preserve host/player session IDs, room-code normalization, score/streak calculation, result persistence, and safe redirect validation.
- Do not present same-browser demo sync, deterministic question generation, local reactions, or client-owned host state as production internet multiplayer/AI authority.

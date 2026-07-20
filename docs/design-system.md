# RoomRoast — Cinematic Social Arena

## Product character

RoomRoast is a live browser party game with controlled competition: decisive, mischievous, readable, and reliable. The interface should feel active because state changes, not because everything moves.

## Color roles

- **Void** `--rr-bg-void`: the page canvas.
- **Arena** `--rr-bg-arena` / `--rr-surface`: product and control surfaces.
- **Paper** `--rr-paper`: high-readability question/reveal surfaces.
- **Flame** `--rr-flame`: primary actions and decisive game emphasis.
- **Aqua** `--rr-aqua`: live, connected, accepted, and synchronized state.
- **Gold** `--rr-gold`: earned rank, win, and meaningful score gain only.
- **Crimson** `--rr-crimson`: incorrect, destructive, and disconnected state.

Color never acts as the only state indicator. Every answer, connection, and error also has text, iconography, or shape.

## Type

- Display: Bricolage Grotesque through `next/font`, used for marketing headlines, round announcements, and results.
- UI: Geist through `next/font`, used for controls, forms, body copy, and product surfaces.
- System mono: room codes, scores, timers, ranks, and tabular statistics.
- Body copy starts at 16px on mobile and stays within a 60–75 character desktop measure.

## Geometry and spacing

- 4/8px spacing rhythm through `--space-*` tokens.
- Friendly social cards use 18–28px radii.
- Timers, scores, and broadcast HUD frames may use selective notches or sharper corners.
- The 1240px product container is the default; 1380px is reserved for staged marketing/product scenes.
- One primary action per screen. Host is the global primary; Join is always immediately visible.

## Motion

- Instant feedback: `--motion-instant` (110ms).
- Microinteraction: `--motion-micro` (190ms).
- Component entrance/state change: `--motion-component` (300ms).
- Section reveal: `--motion-section` (480ms).
- Use transform and opacity. Springs are limited to avatar arrivals, reaction bursts, and score chips.
- No perpetual mascot bounce, scroll hijack, custom cursor, layout-property animation, or full-page particle system.
- Reduced motion removes parallax, travel, particles, and repeated idle animation while keeping progress/state feedback.

## Asset rules

- Approved brand assets are accessed through the brand registry and components, never route-local paths.
- The supplied logo and full mascot references have baked checkerboards and remain reference-only until a clean master exists.
- Existing true-alpha tracked art is an explicitly documented technical fallback, not a new brand direction.
- Only clean, normalized individual reactions marked available in the manifest ship to runtime.

## Accessibility and performance gates

- Visible 3px focus treatment, logical headings/landmarks, skip navigation, 44px minimum practical targets, labelled fields, and restrained live regions.
- No critical hover-only action or color-only state.
- Images declare intrinsic dimensions; below-fold art is lazy by default.
- Client boundaries wrap only interactive islands. No decorative loading gate blocks already usable content.

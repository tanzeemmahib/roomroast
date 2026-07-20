# RoomRoast brand assets

This document defines which RoomRoast image files are safe to ship and how callers should consume them. It deliberately separates immutable source art from public runtime assets.

## Approved references and technical fallbacks

The supplied approved logo reference (`1672x941`) and mascot reference (`1171x1343`) are 8-bit RGB PNGs with no alpha channel. Their visible checkerboards are baked into every pixel, so they are reference-only and must not be placed on the web. A white/gray color-key pass is not safe because it would also remove white logo letters, skin, and highlights.

Until properly masked or redrawn approved assets exist, the tracked true-alpha files below remain explicit **technical fallbacks**. They are usable files, but they do not visually match the approved references and must not be mistaken for final brand approval.

| Asset | Runtime path | Intrinsic size | Status |
| --- | --- | ---: | --- |
| Logo | `/roomroast-logo-v2.png` | 1672x941 | Available technical fallback |
| Clean mascot | `/roomroast-jester-mascot-clean.png` | 1024x1024 | Available technical fallback; default mascot |
| Expressive mascot | `/roomroast-jester-mascot.png` | 1024x1024 | Available technical fallback |

The existing files are not overwritten by this asset architecture. Their machine-readable status lives in `lib/brand/assets.ts`.

## Reaction sources

The 12 byte-for-byte PNG masters from `roomroast_complete_12_reaction_pack.zip` live outside `public` at:

```text
assets/source/roomroast/reactions/v1/
```

Source archive SHA-256:

```text
814620EF931DC972B255A4CC30CF5073F875A036BD1FAC18B09EF66C76B258DB
```

All masters are valid 512x512 8-bit RGBA PNGs with genuine transparency. Keeping conditional and rejected art outside `public` prevents accidental runtime use while preserving the original source material for future cleanup.

## Runtime reactions

Only the three clean, visually coherent candidates are public:

| Reaction ID | Runtime path | Intrinsic size | Availability |
| --- | --- | ---: | --- |
| `blush` | `/brand/reactions/v1/mascot-reaction-blush.png` | 512x512 | Available |
| `celebration` | `/brand/reactions/v1/mascot-reaction-celebration.png` | 512x512 | Available |
| `defeat` | `/brand/reactions/v1/mascot-reaction-defeat.png` | 512x512 | Available |

The runtime PNGs were decoded and losslessly recompressed with Sharp 0.34.5 using maximum PNG compression and adaptive filtering. Their RGBA pixel buffers were compared byte-for-byte with their masters after generation. Width, height, alpha, and pixels are unchanged.

The remaining nine reactions are `source-only` in `lib/brand/reactions.ts`:

- Conditional cleanup: `heart`, `laugh`, `lol`, `thinking`, and `wow`.
- Reference-only/redesign: `angry`, `rage`, `shock`, and `smug`.

Source-only definitions always have `asset: null`. Callers must use `getAvailableMascotReaction` instead of constructing paths from an ID.

## Components

Use the typed image primitives instead of hard-coded paths:

```tsx
import { RoomRoastLogo } from "@/components/brand/roomroast-logo";
import { RoomRoastMascot } from "@/components/brand/mascot";
import { MascotReaction } from "@/components/reactions/mascot-reaction";

<RoomRoastLogo alt="RoomRoast" sizes="(max-width: 640px) 160px, 220px" />;
<RoomRoastMascot decorative variant="clean" sizes="(max-width: 760px) 280px, 430px" />;
<MascotReaction reaction="celebration" decorative sizes="48px" />;
```

The components lock `src`, intrinsic `width`, and intrinsic `height` to prevent layout shift or accidental source substitution. Use `className` or `style` for rendered dimensions and provide an accurate `sizes` value when CSS makes the image responsive.

By default, components expose useful alt text. Set `decorative` only when adjacent text or a labeled control already communicates the same meaning; decorative images receive `alt=""` and `aria-hidden`.

These primitives are intentionally static and add no animation. If a caller animates their wrapper, that caller must disable nonessential motion inside `@media (prefers-reduced-motion: reduce)`.

## Existing game reaction IDs

The current game reaction IDs and network payloads are unchanged. `GAME_REACTION_ASSET_MAP` provides an exhaustive, non-breaking bridge:

- `laugh` maps to the available `celebration` mascot art.
- `crying` maps to the available `defeat` mascot art.
- Every other existing game reaction maps to `null` and should retain its current emoji fallback.

`blush` is available for onboarding, account, or other non-dock surfaces but is not assigned to an unrelated game reaction.

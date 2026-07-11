export const HERO_PREVIEW_CARD_IDS = ["live-quiz", "live-room", "leaderboard"] as const;

export type HeroPreviewCardId = (typeof HERO_PREVIEW_CARD_IDS)[number];

export const HOME_CTA_ROUTES = {
  host: "/host",
  join: "/join",
} as const;

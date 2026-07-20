import type { RuntimeImageAsset } from "@/lib/brand/assets";
import type { ReactionId as GameReactionId } from "@/lib/game/reactions";

export const MASCOT_REACTION_IDS = [
  "angry",
  "blush",
  "celebration",
  "defeat",
  "heart",
  "laugh",
  "lol",
  "rage",
  "shock",
  "smug",
  "thinking",
  "wow",
] as const;

export type MascotReactionId = (typeof MASCOT_REACTION_IDS)[number];

export const AVAILABLE_MASCOT_REACTION_IDS = ["blush", "celebration", "defeat"] as const;

export type AvailableMascotReactionId = (typeof AVAILABLE_MASCOT_REACTION_IDS)[number];
export type MascotReactionSourceClassification = "production" | "conditional" | "reference-only";

type MascotReactionCommon = Readonly<{
  id: MascotReactionId;
  label: string;
  sourcePath: `assets/source/roomroast/reactions/v1/${string}.png`;
  sourceClassification: MascotReactionSourceClassification;
}>;

export type AvailableMascotReactionDefinition = MascotReactionCommon &
  Readonly<{
    id: AvailableMascotReactionId;
    availability: "available";
    asset: RuntimeImageAsset;
  }>;

export type SourceOnlyMascotReactionDefinition = MascotReactionCommon &
  Readonly<{
    availability: "source-only";
    asset: null;
    reason: string;
  }>;

export type MascotReactionDefinition =
  | AvailableMascotReactionDefinition
  | SourceOnlyMascotReactionDefinition;

export const MASCOT_REACTIONS: Readonly<Record<MascotReactionId, MascotReactionDefinition>> = {
  angry: {
    id: "angry",
    label: "Angry",
    sourcePath: "assets/source/roomroast/reactions/v1/mascot-reaction-angry.png",
    sourceClassification: "reference-only",
    availability: "source-only",
    asset: null,
    reason: "The expression reads as a shy giggle, and the image contains detached edge artifacts.",
  },
  blush: {
    id: "blush",
    label: "Blush",
    sourcePath: "assets/source/roomroast/reactions/v1/mascot-reaction-blush.png",
    sourceClassification: "production",
    availability: "available",
    asset: {
      src: "/brand/reactions/v1/mascot-reaction-blush.png",
      width: 512,
      height: 512,
      alt: "RoomRoast mascot blushing",
      format: "png",
      hasAlpha: true,
    },
  },
  celebration: {
    id: "celebration",
    label: "Celebrate",
    sourcePath: "assets/source/roomroast/reactions/v1/mascot-reaction-celebration.png",
    sourceClassification: "production",
    availability: "available",
    asset: {
      src: "/brand/reactions/v1/mascot-reaction-celebration.png",
      width: 512,
      height: 512,
      alt: "RoomRoast mascot celebrating",
      format: "png",
      hasAlpha: true,
    },
  },
  defeat: {
    id: "defeat",
    label: "Defeat",
    sourcePath: "assets/source/roomroast/reactions/v1/mascot-reaction-defeat.png",
    sourceClassification: "production",
    availability: "available",
    asset: {
      src: "/brand/reactions/v1/mascot-reaction-defeat.png",
      width: 512,
      height: 512,
      alt: "RoomRoast mascot crying after a defeat",
      format: "png",
      hasAlpha: true,
    },
  },
  heart: {
    id: "heart",
    label: "Love it",
    sourcePath: "assets/source/roomroast/reactions/v1/mascot-reaction-heart.png",
    sourceClassification: "conditional",
    availability: "source-only",
    asset: null,
    reason: "The reaction is clear but detached bells and sketch debris require manual cleanup.",
  },
  laugh: {
    id: "laugh",
    label: "Laugh",
    sourcePath: "assets/source/roomroast/reactions/v1/mascot-reaction-laugh.png",
    sourceClassification: "conditional",
    availability: "source-only",
    asset: null,
    reason: "The expression is usable, but edge debris requires manual cleanup.",
  },
  lol: {
    id: "lol",
    label: "Laugh out loud",
    sourcePath: "assets/source/roomroast/reactions/v1/mascot-reaction-lol.png",
    sourceClassification: "conditional",
    availability: "source-only",
    asset: null,
    reason: "The expression is usable, but detached edge artifacts require manual cleanup.",
  },
  rage: {
    id: "rage",
    label: "Rage",
    sourcePath: "assets/source/roomroast/reactions/v1/mascot-reaction-rage.png",
    sourceClassification: "reference-only",
    availability: "source-only",
    asset: null,
    reason: "The heart-eyed expression does not communicate rage and includes image artifacts.",
  },
  shock: {
    id: "shock",
    label: "Shock",
    sourcePath: "assets/source/roomroast/reactions/v1/mascot-reaction-shock.png",
    sourceClassification: "reference-only",
    availability: "source-only",
    asset: null,
    reason: "The delighted expression does not communicate shock and includes edge artifacts.",
  },
  smug: {
    id: "smug",
    label: "Smug",
    sourcePath: "assets/source/roomroast/reactions/v1/mascot-reaction-smug.png",
    sourceClassification: "reference-only",
    availability: "source-only",
    asset: null,
    reason: "The expression reads as sad or bored rather than smug and includes detached artifacts.",
  },
  thinking: {
    id: "thinking",
    label: "Thinking",
    sourcePath: "assets/source/roomroast/reactions/v1/mascot-reaction-thinking.png",
    sourceClassification: "conditional",
    availability: "source-only",
    asset: null,
    reason: "A duplicated partial character on the right requires manual cleanup.",
  },
  wow: {
    id: "wow",
    label: "Wow",
    sourcePath: "assets/source/roomroast/reactions/v1/mascot-reaction-wow.png",
    sourceClassification: "conditional",
    availability: "source-only",
    asset: null,
    reason: "The expression is useful, but minor detached debris requires manual cleanup.",
  },
};

export const GAME_REACTION_ASSET_MAP = {
  fire: null,
  skull: null,
  laugh: "celebration",
  clown: null,
  crying: "defeat",
  shock: null,
  brain: null,
  guard: null,
  crown: null,
  jester: null,
} as const satisfies Readonly<Record<GameReactionId, AvailableMascotReactionId | null>>;

export function isMascotReactionId(value: string): value is MascotReactionId {
  return Object.prototype.hasOwnProperty.call(MASCOT_REACTIONS, value);
}

export function getMascotReaction(value: string): MascotReactionDefinition | null {
  return isMascotReactionId(value) ? MASCOT_REACTIONS[value] : null;
}

export function isMascotReactionAvailable(
  definition: MascotReactionDefinition,
): definition is AvailableMascotReactionDefinition {
  return definition.availability === "available";
}

export function getAvailableMascotReaction(value: string): AvailableMascotReactionDefinition | null {
  const definition = getMascotReaction(value);
  return definition && isMascotReactionAvailable(definition) ? definition : null;
}

export function getMascotReactionForGameReaction(
  reactionId: GameReactionId,
): AvailableMascotReactionDefinition | null {
  const mascotReactionId = GAME_REACTION_ASSET_MAP[reactionId];
  return mascotReactionId ? getAvailableMascotReaction(mascotReactionId) : null;
}

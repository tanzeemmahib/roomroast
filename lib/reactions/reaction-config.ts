import { REACTION_IDS, type ReactionId } from "./reaction-types";

export type ReactionConfig = {
  id: ReactionId;
  label: string;
  imagePath: string;
  alt: string;
};

export const REACTIONS: readonly ReactionConfig[] = [
  { id: "wow", label: "Wow", imagePath: "/reactions/wow.png", alt: "Jester reacting with wow" },
  { id: "angry", label: "Angry", imagePath: "/reactions/angry.png", alt: "Jester reacting angrily" },
  { id: "surprised", label: "Surprised", imagePath: "/reactions/surprised.png", alt: "Surprised jester reaction" },
  { id: "heart", label: "Heart", imagePath: "/reactions/heart.png", alt: "Jester sending hearts" },
  { id: "blush", label: "Blush", imagePath: "/reactions/blush.png", alt: "Blushing jester reaction" },
  { id: "rage", label: "Extreme Rage", imagePath: "/reactions/rage.png", alt: "Jester reacting with extreme rage" },
  { id: "grin", label: "Grin", imagePath: "/reactions/grin.png", alt: "Grinning jester reaction" },
  { id: "laugh", label: "Laugh", imagePath: "/reactions/laugh.png", alt: "Laughing jester reaction" },
  { id: "dying-laugh", label: "Dying Laugh", imagePath: "/reactions/dying-laugh.png", alt: "Jester crying with laughter" },
] as const;

export const REACTION_BY_ID = Object.fromEntries(
  REACTIONS.map((reaction) => [reaction.id, reaction]),
) as Record<ReactionId, ReactionConfig>;

export function isReactionId(value: unknown): value is ReactionId {
  return typeof value === "string" && (REACTION_IDS as readonly string[]).includes(value);
}

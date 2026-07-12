export const REACTION_IDS = [
  "wow",
  "angry",
  "surprised",
  "heart",
  "blush",
  "rage",
  "grin",
  "laugh",
  "dying-laugh",
] as const;

export type ReactionId = (typeof REACTION_IDS)[number];

export type ReactionGamePhase = "question" | "reveal" | "leaderboard";

export interface GameReactionEvent {
  eventId: string;
  roomId: string;
  roundId: string;
  senderPlayerId: string;
  senderDisplayName: string;
  reactionId: ReactionId;
  createdAt: number;
}

export type DisplayedReaction = GameReactionEvent & {
  slot: 0 | 1 | 2 | 3;
};

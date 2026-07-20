export type ReactionId = "fire" | "skull" | "laugh" | "clown" | "crying" | "shock" | "brain" | "guard" | "crown" | "jester";

export type ReactionConfig = {
  id: ReactionId;
  emoji: string;
  label: string;
  cooldownMs: number;
};

export type ReactionEvent = {
  id: string;
  reactionId: ReactionId;
  emoji: string;
  playerName?: string;
  createdAt: number;
};

export const REACTIONS: ReactionConfig[] = [
  { id: "fire", emoji: "🔥", label: "Fire", cooldownMs: 140 },
  { id: "skull", emoji: "💀", label: "Skull", cooldownMs: 160 },
  { id: "laugh", emoji: "😂", label: "Laugh", cooldownMs: 140 },
  { id: "clown", emoji: "🤡", label: "Clown", cooldownMs: 180 },
  { id: "crying", emoji: "😭", label: "Crying", cooldownMs: 160 },
  { id: "shock", emoji: "⚡", label: "Shock", cooldownMs: 150 },
  { id: "brain", emoji: "🧠", label: "Brain", cooldownMs: 150 },
  { id: "guard", emoji: "🛡️", label: "Guard", cooldownMs: 180 },
  { id: "crown", emoji: "👑", label: "Crown", cooldownMs: 180 },
  { id: "jester", emoji: "🃏", label: "Jester", cooldownMs: 190 },
];

export function reactionById(id: ReactionId) {
  return REACTIONS.find((reaction) => reaction.id === id) ?? REACTIONS[0];
}

export function createReactionEvent({
  reactionId,
  sequence,
  playerName,
}: {
  reactionId: ReactionId;
  sequence: number;
  playerName?: string;
}): ReactionEvent {
  const reaction = reactionById(reactionId);
  return {
    id: `${reactionId}-${sequence}`,
    reactionId,
    emoji: reaction.emoji,
    playerName,
    createdAt: sequence,
  };
}

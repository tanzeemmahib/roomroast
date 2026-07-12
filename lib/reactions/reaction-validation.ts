import { isReactionId } from "./reaction-config";
import type { GameReactionEvent, ReactionGamePhase } from "./reaction-types";

export const REACTION_COOLDOWN_MS = 2_000;
export const REACTION_LIFETIME_MS = 1_550;

export function isReactionPhase(phase: string): phase is ReactionGamePhase {
  return phase === "question" || phase === "reveal" || phase === "leaderboard";
}

export function clearsReactionCooldown(lastAcceptedAt: number, candidateCreatedAt: number) {
  return candidateCreatedAt - lastAcceptedAt >= REACTION_COOLDOWN_MS;
}

export function safeReactionDisplayName(nickname: string) {
  const trimmed = nickname.trim();
  if (!trimmed || trimmed.includes("@") || /\b(?:account|user)[-_ ]?\d{4,}\b/i.test(trimmed)) return "A player";
  return trimmed.slice(0, 24);
}

export function validateGameReactionEvent(
  value: unknown,
  context: {
    roomId: string;
    roundId: string;
    phase: string;
    players: Array<{ id: string; nickname: string; bot?: boolean }>;
    now?: number;
  },
): value is GameReactionEvent {
  if (!value || typeof value !== "object" || !isReactionPhase(context.phase)) return false;
  const event = value as Partial<GameReactionEvent>;
  if (
    typeof event.eventId !== "string" || !event.eventId ||
    event.roomId !== context.roomId ||
    event.roundId !== context.roundId ||
    typeof event.senderPlayerId !== "string" ||
    typeof event.senderDisplayName !== "string" ||
    !isReactionId(event.reactionId) ||
    typeof event.createdAt !== "number" || !Number.isFinite(event.createdAt)
  ) return false;

  const player = context.players.find((candidate) => candidate.id === event.senderPlayerId && !candidate.bot);
  if (!player || event.senderDisplayName !== safeReactionDisplayName(player.nickname)) return false;

  const now = context.now ?? Date.now();
  return event.createdAt <= now + 1_000 && event.createdAt >= now - 10_000;
}

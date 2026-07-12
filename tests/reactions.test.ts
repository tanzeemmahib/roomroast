import assert from "node:assert/strict";
import test from "node:test";
import { REACTIONS, isReactionId } from "../lib/reactions/reaction-config";
import {
  clearsReactionCooldown,
  isReactionPhase,
  safeReactionDisplayName,
  validateGameReactionEvent,
} from "../lib/reactions/reaction-validation";
import type { GameReactionEvent } from "../lib/reactions/reaction-types";

const player = {
  id: "player-1",
  nickname: "Tanzeem",
  bot: false,
  avatarId: "blaze",
  score: 0,
  streak: 0,
  bestStreak: 0,
  correctCount: 0,
  totalResponseMs: 0,
  lastGain: 0,
  lastMessage: "Ready",
  joinedAt: 1,
};

function reaction(overrides: Partial<GameReactionEvent> = {}): GameReactionEvent {
  return {
    eventId: "reaction-1",
    roomId: "ABC123",
    roundId: "question-4",
    senderPlayerId: player.id,
    senderDisplayName: player.nickname,
    reactionId: "wow",
    createdAt: 10_000,
    ...overrides,
  };
}

const context = {
  roomId: "ABC123",
  roundId: "question-4",
  phase: "question" as const,
  players: [player],
  now: 10_100,
};

test("reaction configuration has the exact nine requested IDs", () => {
  assert.deepEqual(REACTIONS.map(({ id }) => id), [
    "wow", "angry", "surprised", "heart", "blush", "rage", "grin", "laugh", "dying-laugh",
  ]);
  assert.equal(new Set(REACTIONS.map(({ imagePath }) => imagePath)).size, 9);
});

test("reaction IDs and active phases are allowlisted", () => {
  assert.equal(isReactionId("dying-laugh"), true);
  assert.equal(isReactionId("fire"), false);
  assert.equal(isReactionPhase("question"), true);
  assert.equal(isReactionPhase("reveal"), true);
  assert.equal(isReactionPhase("leaderboard"), true);
  assert.equal(isReactionPhase("lobby"), false);
  assert.equal(isReactionPhase("paused"), false);
  assert.equal(isReactionPhase("final"), false);
});

test("reaction validation rejects invalid IDs, spoofed players, and old rounds", () => {
  assert.equal(validateGameReactionEvent(reaction(), context), true);
  assert.equal(validateGameReactionEvent({ ...reaction(), reactionId: "fire" }, context), false);
  assert.equal(validateGameReactionEvent(reaction({ senderDisplayName: "Someone else" }), context), false);
  assert.equal(validateGameReactionEvent(reaction({ roundId: "question-3" }), context), false);
  assert.equal(validateGameReactionEvent(reaction({ roomId: "OTHER1" }), context), false);
  assert.equal(validateGameReactionEvent(reaction(), { ...context, phase: "final" as const }), false);
});

test("reaction cooldown requires two seconds between accepted events", () => {
  assert.equal(clearsReactionCooldown(10_000, 11_999), false);
  assert.equal(clearsReactionCooldown(10_000, 12_000), true);
});

test("reaction labels do not expose email-like display names", () => {
  assert.equal(safeReactionDisplayName("player@example.com"), "A player");
  assert.equal(safeReactionDisplayName("Tanzeem"), "Tanzeem");
});

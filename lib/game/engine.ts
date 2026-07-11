"use client";

import { calculateScore, wildTwistFor } from "@/lib/game";
import { createReactionEvent, type ReactionEvent, type ReactionId } from "@/lib/game/reactions";
import { createRoom as createStoredRoom, getQuiz, getRoom, joinRoom as joinStoredRoom, updateRoom } from "@/lib/storage";
import type { GameMode, GameRoom, Player, RoomSettings } from "@/lib/types";

export function createRoom(settings: RoomSettings) {
  return createStoredRoom(settings);
}

export function joinRoom(code: string, player: Pick<Player, "id" | "nickname" | "avatarId">) {
  return joinStoredRoom(code, player);
}

export function leaveRoom(code: string, playerId: string) {
  return updateRoom(code, (room) => ({
    ...room,
    players: room.players.filter((player) => player.id !== playerId),
  }));
}

export function startGame(code: string) {
  return updateRoom(code, (room) => ({
    ...room,
    phase: "question",
    currentQuestion: 0,
    questionStartedAt: Date.now(),
    answers: {},
  }));
}

export function submitAnswer(code: string, playerId: string, choiceIndex: number) {
  return updateRoom(code, (room) => {
    if (room.phase !== "question" || !room.questionStartedAt || room.answers[playerId]) return room;
    const timeLimitMs = room.settings.timePerQuestion * 1000;
    const now = Date.now();
    return {
      ...room,
      answers: {
        ...room.answers,
        [playerId]: {
          choiceIndex,
          answeredAt: now,
          responseMs: Math.min(timeLimitMs, now - room.questionStartedAt),
        },
      },
    };
  });
}

export function applyModeModifier(mode: GameMode, room: GameRoom) {
  if (mode === "wild" || mode === "chaos") return wildTwistFor(room.currentQuestion, getQuiz(room.settings.quizId)?.questions.length ?? 1);
  if (mode === "survival") return { id: "life-check", label: "Life Check", description: "Wrong answers remove a life in production sync." };
  if (mode === "teams") return { id: "team-score", label: "Team Score", description: "Player scores aggregate into team totals." };
  return null;
}

export function applyWildModifier(room: GameRoom) {
  return wildTwistFor(room.currentQuestion, getQuiz(room.settings.quizId)?.questions.length ?? 1);
}

export function sendReaction({ reactionId, sequence, playerName }: { reactionId: ReactionId; sequence: number; playerName?: string }): ReactionEvent {
  return createReactionEvent({ reactionId, sequence, playerName });
}

export function nextQuestion(code: string) {
  return updateRoom(code, (room) => {
    const quiz = getQuiz(room.settings.quizId);
    const lastIndex = (quiz?.questions.length ?? 1) - 1;
    if (room.currentQuestion >= lastIndex) return { ...room, phase: "final", questionStartedAt: null };
    return {
      ...room,
      phase: "question",
      currentQuestion: room.currentQuestion + 1,
      questionStartedAt: Date.now(),
      answers: {},
    };
  });
}

export function endGame(code: string) {
  return updateRoom(code, (room) => ({ ...room, phase: "final", questionStartedAt: null }));
}

export function getRoomState(code: string) {
  return getRoom(code);
}

export { calculateScore };

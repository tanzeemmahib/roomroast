import {
  ROOM_CONNECTION_STATES,
  ROOM_LIFECYCLE_PUBLIC_STATUSES,
  type RoomConnectionState,
  type RoomLifecyclePublicStatus,
} from "../multiplayer/rpc-types";
import { ROOM_PHASES, type RoomPhase } from "../types";
import type { RoomroastPublicQuestion } from "../multiplayer/public-question-types";
import { isRfc3339Timestamp } from "../runtime/timestamp";

export const SPECTATOR_ACTIVITY_TYPES = [
  "player.joined",
  "player.reconnected",
  "player.disconnected",
  "player.left",
  "game.started",
  "round.started",
  "round.completed",
  "game.completed",
  "reaction.added",
  "spectator.joined",
  "spectator.left",
] as const;

export type SpectatorActivityType = (typeof SPECTATOR_ACTIVITY_TYPES)[number];

export type SpectatorIdentity = {
  id: string;
  displayName: string;
  connectionState: RoomConnectionState;
};

export type SpectatorPlayer = {
  id: string;
  nickname: string;
  avatarId: string;
  connectionState: RoomConnectionState;
  score: number;
  correctCount: number;
  joinedAt: number;
};

export type SpectatorQuestion = {
  questionIndex: number;
  prompt: string;
  choices: string[];
  timeLimit: number;
  media: RoomroastPublicQuestion["media"];
};

export type SpectatorRevealedAnswer = {
  questionIndex: number;
  correctAnswerIndex: number;
  explanation: string | null;
};

export type SpectatorActivity = {
  eventId: string;
  eventType: SpectatorActivityType;
  displayName: string | null;
  serverTimestamp: string;
};

export type SpectatorRoomState = {
  code: string;
  status: RoomLifecyclePublicStatus;
  phase: RoomPhase;
  quizTitle: string;
  currentQuestion: number;
  totalQuestions: number;
  questionStartedAt: number | null;
  answerDeadline: number | null;
  roundResolvedAt: number | null;
  serverNow: number;
  answerCount: number;
  eligiblePlayerCount: number;
  hostPlayerId: string;
  spectatorCount: number;
  players: SpectatorPlayer[];
  currentQuestionData: SpectatorQuestion | null;
  revealedAnswer: SpectatorRevealedAnswer | null;
  activity: SpectatorActivity[];
};

export type SpectatorState = {
  spectator: SpectatorIdentity;
  room: SpectatorRoomState;
};

export type SpectatorLeaveResponse = {
  roomCode: string;
  spectatorId: string;
  leftAt: number;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const connectionStates = new Set<string>(ROOM_CONNECTION_STATES);
const publicStatuses = new Set<string>(ROOM_LIFECYCLE_PUBLIC_STATUSES);
const roomPhases = new Set<string>(ROOM_PHASES);
const activityTypes = new Set<string>(SPECTATOR_ACTIVITY_TYPES);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]) {
  const actual = Object.keys(value);
  return actual.length === keys.length &&
    actual.every((key) => keys.includes(key));
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function isBoundedText(
  value: unknown,
  minimum: number,
  maximum: number,
): value is string {
  return (
    typeof value === "string" &&
    value.trim().length >= minimum &&
    value.length <= maximum &&
    !/[\u0000-\u001f\u007f]/.test(value)
  );
}

function isCount(value: unknown, maximum = 1_000_000): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= maximum
  );
}

function isMillisOrNull(value: unknown): value is number | null {
  return value === null || (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= 8_640_000_000_000_000
  );
}

function parseMedia(value: unknown): RoomroastPublicQuestion["media"] | undefined {
  if (value === null) return null;
  if (
    !isRecord(value) ||
    !Object.keys(value).every((key) => ["kind", "url", "alt"].includes(key)) ||
    (value.kind !== "image" && value.kind !== "audio" && value.kind !== "video") ||
    typeof value.url !== "string" ||
    value.url.length < 1 ||
    value.url.length > 2048 ||
    !/^(https:\/\/|\/)/.test(value.url) ||
    (value.alt !== undefined && (
      typeof value.alt !== "string" ||
      value.alt.length > 500
    ))
  ) return undefined;
  return value as RoomroastPublicQuestion["media"];
}

function parseIdentity(value: unknown): SpectatorIdentity | null {
  if (!isRecord(value) || !hasExactKeys(value, [
    "id",
    "displayName",
    "connectionState",
  ])) return null;
  if (
    !isUuid(value.id) ||
    !isBoundedText(value.displayName, 2, 18) ||
    typeof value.connectionState !== "string" ||
    !connectionStates.has(value.connectionState)
  ) return null;
  return value as SpectatorIdentity;
}

function parsePlayer(value: unknown): SpectatorPlayer | null {
  if (!isRecord(value) || !hasExactKeys(value, [
    "id",
    "nickname",
    "avatarId",
    "connectionState",
    "score",
    "correctCount",
    "joinedAt",
  ])) return null;
  if (
    !isUuid(value.id) ||
    !isBoundedText(value.nickname, 2, 18) ||
    typeof value.avatarId !== "string" ||
    value.avatarId.length < 1 ||
    value.avatarId.length > 32 ||
    typeof value.connectionState !== "string" ||
    !connectionStates.has(value.connectionState) ||
    !isCount(value.score, 10_000_000) ||
    !isCount(value.correctCount, 100_000) ||
    !isMillisOrNull(value.joinedAt) ||
    value.joinedAt === null
  ) return null;
  return value as SpectatorPlayer;
}

function parseQuestion(value: unknown): SpectatorQuestion | null {
  if (!isRecord(value) || !hasExactKeys(value, [
    "questionIndex",
    "prompt",
    "choices",
    "timeLimit",
    "media",
  ])) return null;
  const media = parseMedia(value.media);
  if (
    !isCount(value.questionIndex, 10_000) ||
    !isBoundedText(value.prompt, 1, 500) ||
    !Array.isArray(value.choices) ||
    value.choices.length !== 4 ||
    !value.choices.every((choice) => isBoundedText(choice, 1, 200)) ||
    !isCount(value.timeLimit, 300) ||
    value.timeLimit < 1 ||
    media === undefined
  ) return null;
  return { ...value, media } as SpectatorQuestion;
}

function parseRevealedAnswer(value: unknown): SpectatorRevealedAnswer | null {
  if (!isRecord(value) || !hasExactKeys(value, [
    "questionIndex",
    "correctAnswerIndex",
    "explanation",
  ])) return null;
  if (
    !isCount(value.questionIndex, 10_000) ||
    !isCount(value.correctAnswerIndex, 3) ||
    (value.explanation !== null && (
      typeof value.explanation !== "string" ||
      value.explanation.length > 1_000
    ))
  ) return null;
  return value as SpectatorRevealedAnswer;
}

function parseActivity(value: unknown): SpectatorActivity | null {
  if (!isRecord(value) || !hasExactKeys(value, [
    "eventId",
    "eventType",
    "displayName",
    "serverTimestamp",
  ])) return null;
  if (
    !isUuid(value.eventId) ||
    typeof value.eventType !== "string" ||
    !activityTypes.has(value.eventType) ||
    (value.displayName !== null && !isBoundedText(value.displayName, 2, 18)) ||
    !isRfc3339Timestamp(value.serverTimestamp)
  ) return null;
  return value as SpectatorActivity;
}

export function parseSpectatorState(value: unknown): SpectatorState | null {
  if (!isRecord(value) || !hasExactKeys(value, ["spectator", "room"])) {
    return null;
  }
  const spectator = parseIdentity(value.spectator);
  const roomValue = value.room;
  if (!spectator || !isRecord(roomValue) || !hasExactKeys(roomValue, [
    "code",
    "status",
    "phase",
    "quizTitle",
    "currentQuestion",
    "totalQuestions",
    "questionStartedAt",
    "answerDeadline",
    "roundResolvedAt",
    "serverNow",
    "answerCount",
    "eligiblePlayerCount",
    "hostPlayerId",
    "spectatorCount",
    "players",
    "currentQuestionData",
    "revealedAnswer",
    "activity",
  ])) return null;

  const question = roomValue.currentQuestionData === null
    ? null
    : parseQuestion(roomValue.currentQuestionData);
  const revealed = roomValue.revealedAnswer === null
    ? null
    : parseRevealedAnswer(roomValue.revealedAnswer);
  const players = Array.isArray(roomValue.players)
    ? roomValue.players.map(parsePlayer)
    : [];
  const activity = Array.isArray(roomValue.activity)
    ? roomValue.activity.map(parseActivity)
    : [];
  if (
    typeof roomValue.code !== "string" ||
    !/^[A-HJ-NP-Z2-9]{6}$/.test(roomValue.code) ||
    typeof roomValue.status !== "string" ||
    !publicStatuses.has(roomValue.status) ||
    typeof roomValue.phase !== "string" ||
    !roomPhases.has(roomValue.phase) ||
    !isBoundedText(roomValue.quizTitle, 1, 120) ||
    !isCount(roomValue.currentQuestion, 10_000) ||
    !isCount(roomValue.totalQuestions, 10_000) ||
    roomValue.totalQuestions < 1 ||
    roomValue.currentQuestion >= roomValue.totalQuestions ||
    !isMillisOrNull(roomValue.questionStartedAt) ||
    !isMillisOrNull(roomValue.answerDeadline) ||
    !isMillisOrNull(roomValue.roundResolvedAt) ||
    !isMillisOrNull(roomValue.serverNow) ||
    roomValue.serverNow === null ||
    !isCount(roomValue.answerCount, 100) ||
    !isCount(roomValue.eligiblePlayerCount, 20) ||
    roomValue.answerCount > roomValue.eligiblePlayerCount ||
    !isUuid(roomValue.hostPlayerId) ||
    !isCount(roomValue.spectatorCount, 100) ||
    players.length > 20 ||
    players.some((player) => player === null) ||
    activity.length > 20 ||
    activity.some((item) => item === null) ||
    (roomValue.currentQuestionData !== null && question === null) ||
    (roomValue.revealedAnswer !== null && revealed === null)
  ) return null;

  const phase = roomValue.phase as RoomPhase;
  if (
    ((phase === "question" || phase === "lobby") && revealed !== null) ||
    ((phase === "question" || phase === "reveal" || phase === "leaderboard" || phase === "final") &&
      question === null) ||
    (question !== null && question.questionIndex !== roomValue.currentQuestion) ||
    (revealed !== null && revealed.questionIndex !== roomValue.currentQuestion)
  ) return null;

  return {
    spectator,
    room: {
      code: roomValue.code as string,
      status: roomValue.status as RoomLifecyclePublicStatus,
      phase,
      quizTitle: roomValue.quizTitle as string,
      currentQuestion: roomValue.currentQuestion as number,
      totalQuestions: roomValue.totalQuestions as number,
      questionStartedAt: roomValue.questionStartedAt as number | null,
      answerDeadline: roomValue.answerDeadline as number | null,
      roundResolvedAt: roomValue.roundResolvedAt as number | null,
      serverNow: roomValue.serverNow as number,
      answerCount: roomValue.answerCount as number,
      eligiblePlayerCount: roomValue.eligiblePlayerCount as number,
      hostPlayerId: roomValue.hostPlayerId as string,
      spectatorCount: roomValue.spectatorCount as number,
      players: players as SpectatorPlayer[],
      currentQuestionData: question,
      revealedAnswer: revealed,
      activity: activity as SpectatorActivity[],
    },
  };
}

export function parseSpectatorLeaveResponse(
  value: unknown,
): SpectatorLeaveResponse | null {
  if (!isRecord(value) || !hasExactKeys(value, [
    "roomCode",
    "spectatorId",
    "leftAt",
  ])) return null;
  if (
    typeof value.roomCode !== "string" ||
    !/^[A-HJ-NP-Z2-9]{6}$/.test(value.roomCode) ||
    !isUuid(value.spectatorId) ||
    !isMillisOrNull(value.leftAt) ||
    value.leftAt === null
  ) return null;
  return value as SpectatorLeaveResponse;
}

import { ROOM_PHASES, type RoomSettings } from "../types";
import type {
  CreateRoomRpcInput,
  LeaveRoomRpcResponse,
  LobbyStateRpcResponse,
  RoomroastPrivateQuestionInput,
  RoomroastPublicQuestionInput,
  StartGameRpcResponse,
  UpdateConnectionRpcResponse,
} from "./rpc-types";
import {
  ROOM_CONNECTION_STATES,
  ROOM_LIFECYCLE_PUBLIC_STATUSES,
} from "./rpc-types";

export const PRODUCTION_ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;
export const PLAYER_AVATAR_IDS = ["blaze", "brain", "bot", "frog", "ghost", "rocket", "tiger", "alien"] as const;

export function normalizeProductionRoomCode(value: string) {
  return value.replace(/[\s-]/g, "").toUpperCase();
}

export function chooseUniqueRoomCode(
  generate: () => string,
  isTaken: (code: string) => boolean,
  maxAttempts = 32,
) {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const code = normalizeProductionRoomCode(generate());
    if (PRODUCTION_ROOM_CODE_PATTERN.test(code) && !isTaken(code)) return code;
  }
  return null;
}

export function isValidPlayerAvatarId(value: unknown): value is (typeof PLAYER_AVATAR_IDS)[number] {
  return typeof value === "string" && (PLAYER_AVATAR_IDS as readonly string[]).includes(value);
}

const roomThemes = new Set(["inferno", "void-pulse", "frost-byte", "acid-lab", "royal-chaos"]);
const gameModes = new Set(["classic", "speed", "comeback", "friendly", "wild", "teams", "survival", "guard", "chaos"]);

export function hasValidRoomSettings(settings: RoomSettings) {
  return (
    Boolean(settings.quizId.trim()) &&
    roomThemes.has(settings.theme) &&
    Number.isInteger(settings.timePerQuestion) &&
    settings.timePerQuestion >= 1 &&
    settings.timePerQuestion <= 300 &&
    Number.isInteger(settings.maxPlayers) &&
    settings.maxPlayers >= 2 &&
    settings.maxPlayers <= 20 &&
    gameModes.has(settings.mode) &&
    ["mild", "medium", "spicy"].includes(settings.roastIntensity) &&
    typeof settings.roastGuard === "boolean" &&
    ["immediate", "after-all"].includes(settings.showCorrectAnswer) &&
    typeof settings.allowLateJoin === "boolean" &&
    (settings.botOption === "auto" || (Number.isInteger(settings.botOption) && settings.botOption >= 0 && settings.botOption <= 3))
  );
}

function validPublicQuestion(question: RoomroastPublicQuestionInput, index: number) {
  const validMedia = question.media === null || (
    typeof question.media === "object" &&
    !Array.isArray(question.media) &&
    ["image", "audio", "video"].includes(question.media.kind) &&
    question.media.url.length >= 1 &&
    question.media.url.length <= 2048 &&
    /^(https:\/\/|\/)/.test(question.media.url) &&
    (question.media.alt === undefined || question.media.alt.length <= 500) &&
    Object.keys(question.media).every((key) => ["kind", "url", "alt"].includes(key))
  );
  return (
    question.questionIndex === index &&
    question.prompt.trim().length >= 1 &&
    question.prompt.trim().length <= 500 &&
    Array.isArray(question.choices) &&
    question.choices.length === 4 &&
    question.choices.every((choice) => typeof choice === "string" && choice.trim().length >= 1 && choice.trim().length <= 200) &&
    Number.isInteger(question.timeLimit) &&
    question.timeLimit >= 1 &&
    question.timeLimit <= 300 &&
    validMedia
  );
}

function validPrivateQuestion(question: RoomroastPrivateQuestionInput, index: number) {
  return (
    question.questionIndex === index &&
    Number.isInteger(question.correctAnswerIndex) &&
    question.correctAnswerIndex >= 0 &&
    question.correctAnswerIndex <= 3 &&
    (question.explanation === null || question.explanation.length <= 2000) &&
    typeof question.scoringMetadata === "object" &&
    question.scoringMetadata !== null &&
    !Array.isArray(question.scoringMetadata) &&
    JSON.stringify(question.scoringMetadata).length <= 8192
  );
}

export function validateCreateRoomRpcInput(input: CreateRoomRpcInput) {
  if (!input.requestId || input.hostClientSessionId.length < 8 || input.hostClientSessionId.length > 200) return false;
  if (!hasValidRoomSettings(input.settings) || input.settings.quizId !== input.quizId) return false;
  if (input.quizId.trim().length < 1 || input.quizId.trim().length > 120) return false;
  if (input.quizTitle.trim().length < 1 || input.quizTitle.trim().length > 160) return false;
  if (input.publicQuestions.length < 1 || input.publicQuestions.length > 100) return false;
  if (input.privateQuestions.length !== input.publicQuestions.length) return false;
  return input.publicQuestions.every(validPublicQuestion) && input.privateQuestions.every(validPrivateQuestion);
}

export type JoinDecisionInput = {
  authUserId: string | null;
  existingMembership: { playerId: string; permanentlyDeparted: boolean } | null;
  nickname: string;
  activeNicknames: string[];
  activePlayerCount: number;
  maxPlayers: number;
  roomStatus: "open" | "in_progress" | "completed" | "closed";
  roomPhase: string;
  allowLateJoin: boolean;
};

export type JoinDecision =
  | { kind: "reject"; reason: "auth" | "nickname" | "closed" | "started" | "full" }
  | { kind: "reconnect"; playerId: string }
  | { kind: "rejoin"; playerId: string }
  | { kind: "join" };

export function decideJoin(input: JoinDecisionInput): JoinDecision {
  if (!input.authUserId) return { kind: "reject", reason: "auth" };
  if (input.existingMembership && !input.existingMembership.permanentlyDeparted) {
    return { kind: "reconnect", playerId: input.existingMembership.playerId };
  }
  if (input.roomStatus === "completed" || input.roomStatus === "closed") return { kind: "reject", reason: "closed" };
  if (input.roomPhase === "final") return { kind: "reject", reason: "closed" };
  if (input.roomPhase !== "lobby" && !input.allowLateJoin) return { kind: "reject", reason: "started" };
  if (input.activePlayerCount >= input.maxPlayers) return { kind: "reject", reason: "full" };
  if (input.activeNicknames.some((name) => name.trim().toLowerCase() === input.nickname.trim().toLowerCase())) {
    return { kind: "reject", reason: "nickname" };
  }
  return input.existingMembership
    ? { kind: "rejoin", playerId: input.existingMembership.playerId }
    : { kind: "join" };
}

export type LookupJoinStatusInput = {
  roomStatus: "open" | "in_progress" | "completed" | "closed";
  roomPhase: string;
  allowLateJoin: boolean;
  activePlayerCount: number;
  maxPlayers: number;
};

export function lookupJoinStatus(input: LookupJoinStatusInput): "joinable" | "full" | "closed" | "started" {
  if (input.roomStatus === "completed" || input.roomStatus === "closed" || input.roomPhase === "final") return "closed";
  if (input.activePlayerCount >= input.maxPlayers) return "full";
  if (input.roomPhase !== "lobby" && !input.allowLateJoin) return "started";
  return "joinable";
}

export function reconnectPlayerIdForAuth(
  authUserId: string | null,
  memberships: ReadonlyArray<{ authUserId: string; playerId: string }>,
) {
  if (!authUserId) return null;
  return memberships.find((membership) => membership.authUserId === authUserId)?.playerId ?? null;
}

const roomLifecycleStatuses = new Set<string>(ROOM_LIFECYCLE_PUBLIC_STATUSES);
const roomConnectionStates = new Set<string>(ROOM_CONNECTION_STATES);
const roomPhases = new Set<string>(ROOM_PHASES);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const roomSettingKeys = [
  "quizId",
  "theme",
  "timePerQuestion",
  "maxPlayers",
  "mode",
  "roastIntensity",
  "roastGuard",
  "showCorrectAnswer",
  "allowLateJoin",
  "botOption",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]) {
  return Object.keys(value).every((key) => keys.includes(key));
}

function isTimestampOrNull(value: unknown): value is string | null {
  return value === null || (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T/.test(value) &&
    !Number.isNaN(Date.parse(value))
  );
}

export function parseLobbyStateRpcResponse(value: unknown): LobbyStateRpcResponse | null {
  if (!isRecord(value) || !hasOnlyKeys(value, ["room"]) || !isRecord(value.room)) return null;
  const room = value.room;
  if (
    !hasOnlyKeys(room, ["code", "status", "phase", "settings", "hostPlayerId", "players"]) ||
    typeof room.code !== "string" ||
    !PRODUCTION_ROOM_CODE_PATTERN.test(room.code) ||
    typeof room.status !== "string" ||
    !roomLifecycleStatuses.has(room.status) ||
    typeof room.phase !== "string" ||
    !roomPhases.has(room.phase) ||
    !isRecord(room.settings) ||
    !hasOnlyKeys(room.settings, roomSettingKeys) ||
    typeof room.settings.quizId !== "string" ||
    !hasValidRoomSettings(room.settings as RoomSettings) ||
    typeof room.hostPlayerId !== "string" ||
    !uuidPattern.test(room.hostPlayerId) ||
    !Array.isArray(room.players) ||
    room.players.length < 1
  ) {
    return null;
  }

  const playerIds = new Set<string>();
  let hostMatches = 0;
  for (const player of room.players) {
    if (
      !isRecord(player) ||
      !hasOnlyKeys(player, ["id", "nickname", "avatarId", "connectionState", "lastSeenAt"]) ||
      typeof player.id !== "string" ||
      !uuidPattern.test(player.id) ||
      playerIds.has(player.id) ||
      typeof player.nickname !== "string" ||
      player.nickname.trim().length < 2 ||
      player.nickname.trim().length > 18 ||
      (player.avatarId !== null && !isValidPlayerAvatarId(player.avatarId)) ||
      typeof player.connectionState !== "string" ||
      !roomConnectionStates.has(player.connectionState) ||
      !isTimestampOrNull(player.lastSeenAt)
    ) {
      return null;
    }
    playerIds.add(player.id);
    if (player.id === room.hostPlayerId) hostMatches += 1;
  }

  return hostMatches === 1 ? value as LobbyStateRpcResponse : null;
}

export function parseStartGameRpcResponse(value: unknown): StartGameRpcResponse | null {
  if (!isRecord(value) || !hasOnlyKeys(value, ["room"]) || !isRecord(value.room)) return null;
  const room = value.room;
  if (
    !hasOnlyKeys(room, ["code", "status", "phase", "updatedAt", "version", "activePlayerCount"]) ||
    typeof room.code !== "string" ||
    !PRODUCTION_ROOM_CODE_PATTERN.test(room.code) ||
    room.status !== "in_progress" ||
    room.phase !== "lobby" ||
    !isNonNegativeInteger(room.updatedAt) ||
    !isNonNegativeInteger(room.version) ||
    room.version < 1 ||
    !isNonNegativeInteger(room.activePlayerCount) ||
    room.activePlayerCount < 2
  ) {
    return null;
  }
  return value as StartGameRpcResponse;
}

export function parseLeaveRoomRpcResponse(value: unknown): LeaveRoomRpcResponse | null {
  if (!isRecord(value)) return null;
  if (!hasOnlyKeys(value, ["roomCode", "playerId", "leftAt", "connectionState", "roomStatus", "host", "activePlayerCount"])) {
    return null;
  }
  if (
    typeof value.roomCode !== "string" ||
    !PRODUCTION_ROOM_CODE_PATTERN.test(value.roomCode) ||
    typeof value.playerId !== "string" ||
    !uuidPattern.test(value.playerId) ||
    !isNonNegativeInteger(value.leftAt) ||
    value.connectionState !== "disconnected" ||
    typeof value.roomStatus !== "string" ||
    !roomLifecycleStatuses.has(value.roomStatus) ||
    typeof value.host !== "boolean" ||
    !isNonNegativeInteger(value.activePlayerCount)
  ) {
    return null;
  }
  return value as LeaveRoomRpcResponse;
}

export function parseUpdateConnectionRpcResponse(value: unknown): UpdateConnectionRpcResponse | null {
  if (!isRecord(value) || !isRecord(value.player)) return null;
  if (!hasOnlyKeys(value, ["roomCode", "roomStatus", "host", "player"])) return null;
  if (!hasOnlyKeys(value.player, ["id", "nickname", "avatarId", "connectionState", "lastSeenAt"])) return null;
  if (
    typeof value.roomCode !== "string" ||
    !PRODUCTION_ROOM_CODE_PATTERN.test(value.roomCode) ||
    typeof value.roomStatus !== "string" ||
    !roomLifecycleStatuses.has(value.roomStatus) ||
    typeof value.host !== "boolean" ||
    typeof value.player.id !== "string" ||
    !uuidPattern.test(value.player.id) ||
    typeof value.player.nickname !== "string" ||
    value.player.nickname.trim().length < 2 ||
    value.player.nickname.trim().length > 18 ||
    !isValidPlayerAvatarId(value.player.avatarId) ||
    typeof value.player.connectionState !== "string" ||
    !roomConnectionStates.has(value.player.connectionState) ||
    !isNonNegativeInteger(value.player.lastSeenAt)
  ) {
    return null;
  }
  return value as UpdateConnectionRpcResponse;
}

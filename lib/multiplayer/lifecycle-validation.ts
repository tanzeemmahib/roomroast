import type { RoomSettings } from "../types";
import type {
  CreateRoomRpcInput,
  RoomroastPrivateQuestionInput,
  RoomroastPublicQuestionInput,
} from "./rpc-types";

export const PRODUCTION_ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;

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
  existingPlayerId: string | null;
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
  | { kind: "join" };

export function decideJoin(input: JoinDecisionInput): JoinDecision {
  if (!input.authUserId) return { kind: "reject", reason: "auth" };
  if (input.existingPlayerId) return { kind: "reconnect", playerId: input.existingPlayerId };
  if (input.roomStatus === "completed" || input.roomStatus === "closed") return { kind: "reject", reason: "closed" };
  if (input.roomPhase !== "lobby" && !input.allowLateJoin) return { kind: "reject", reason: "started" };
  if (input.activePlayerCount >= input.maxPlayers) return { kind: "reject", reason: "full" };
  if (input.activeNicknames.some((name) => name.trim().toLowerCase() === input.nickname.trim().toLowerCase())) {
    return { kind: "reject", reason: "nickname" };
  }
  return { kind: "join" };
}

export function reconnectPlayerIdForAuth(
  authUserId: string | null,
  memberships: ReadonlyArray<{ authUserId: string; playerId: string }>,
) {
  if (!authUserId) return null;
  return memberships.find((membership) => membership.authUserId === authUserId)?.playerId ?? null;
}

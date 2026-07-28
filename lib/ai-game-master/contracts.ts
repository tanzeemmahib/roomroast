import { isRfc3339Timestamp } from "../runtime/timestamp";

export const AI_GAME_MASTER_PROMPT_VERSION = 1 as const;
export const AI_GAME_MASTER_EVENT_KINDS = [
  "lobby.welcome",
  "game.started",
  "round.started",
  "round.completed",
  "game.completed",
] as const;
export const AI_GAME_MASTER_TONES = [
  "warm",
  "witty",
  "celebratory",
  "encouraging",
] as const;

export type AIGameMasterEventKind =
  (typeof AI_GAME_MASTER_EVENT_KINDS)[number];
export type AIGameMasterTone = (typeof AI_GAME_MASTER_TONES)[number];

export type AIGameMasterSafeContext = {
  eventKind: AIGameMasterEventKind;
  questionNumber?: number;
  totalQuestions: number;
  playerCount: number;
  topScore: number;
  scoreGap: number;
  leadersTied: boolean;
  eligiblePlayerCount?: number;
};

export type AIGameMasterJob = {
  jobId: string;
  matchId: string;
  triggerEventId: string;
  eventKind: AIGameMasterEventKind;
  promptVersion: typeof AI_GAME_MASTER_PROMPT_VERSION;
  attempt: 1 | 2;
  safeContext: AIGameMasterSafeContext;
  leaseExpiresAt: string;
};

export type AIGameMasterOutput = {
  commentary: string;
  tone: AIGameMasterTone;
};

export type AIGameMasterMessage = {
  id: string;
  eventKind: AIGameMasterEventKind;
  text: string;
  tone: AIGameMasterTone;
  source: "provider" | "fallback";
  createdAt: string;
  reportedByMe: boolean;
};

export type AIGameMasterFeed = {
  roomCode: string;
  enabled: boolean;
  isHost: boolean;
  messages: AIGameMasterMessage[];
};

export type AIGameMasterToggleReceipt = {
  roomCode: string;
  enabled: boolean;
};

export type AIGameMasterReportReceipt = {
  reported: true;
  commentaryId: string;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const eventKinds = new Set<string>(AI_GAME_MASTER_EVENT_KINDS);
const tones = new Set<string>(AI_GAME_MASTER_TONES);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function exactKeys(
  value: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[] = [],
) {
  const keys = Object.keys(value);
  return (
    required.every((key) => keys.includes(key)) &&
    keys.every((key) => required.includes(key) || optional.includes(key))
  );
}

function isCount(value: unknown, maximum: number): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= maximum
  );
}

function parseSafeContext(
  value: unknown,
  expectedKind?: AIGameMasterEventKind,
): AIGameMasterSafeContext | null {
  if (!isRecord(value) || !exactKeys(value, [
    "eventKind",
    "totalQuestions",
    "playerCount",
    "topScore",
    "scoreGap",
    "leadersTied",
  ], ["questionNumber", "eligiblePlayerCount"])) return null;
  if (
    typeof value.eventKind !== "string" ||
    !eventKinds.has(value.eventKind) ||
    (expectedKind !== undefined && value.eventKind !== expectedKind) ||
    !isCount(value.totalQuestions, 10_000) ||
    !isCount(value.playerCount, 20) ||
    !isCount(value.topScore, 10_000_000) ||
    !isCount(value.scoreGap, 10_000_000) ||
    typeof value.leadersTied !== "boolean" ||
    (value.questionNumber !== undefined && (
      !isCount(value.questionNumber, 10_000) ||
      value.questionNumber < 1
    )) ||
    (value.eligiblePlayerCount !== undefined &&
      !isCount(value.eligiblePlayerCount, 20))
  ) return null;
  return value as AIGameMasterSafeContext;
}

export function parseAIGameMasterJob(
  value: unknown,
): AIGameMasterJob | null {
  if (!isRecord(value) || !exactKeys(value, [
    "jobId",
    "matchId",
    "triggerEventId",
    "eventKind",
    "promptVersion",
    "attempt",
    "safeContext",
    "leaseExpiresAt",
  ])) return null;
  if (
    !UUID_PATTERN.test(String(value.jobId)) ||
    !UUID_PATTERN.test(String(value.matchId)) ||
    !UUID_PATTERN.test(String(value.triggerEventId)) ||
    typeof value.eventKind !== "string" ||
    !eventKinds.has(value.eventKind) ||
    value.promptVersion !== AI_GAME_MASTER_PROMPT_VERSION ||
    (value.attempt !== 1 && value.attempt !== 2) ||
    !parseSafeContext(
      value.safeContext,
      value.eventKind as AIGameMasterEventKind,
    ) ||
    !isRfc3339Timestamp(value.leaseExpiresAt)
  ) return null;
  return value as AIGameMasterJob;
}

export function validateAIGameMasterOutput(
  value: unknown,
):
  | { ok: true; value: AIGameMasterOutput }
  | { ok: false; reason: "invalid_output" | "moderation" } {
  if (!isRecord(value) || !exactKeys(value, ["commentary", "tone"])) {
    return { ok: false, reason: "invalid_output" };
  }
  if (
    typeof value.commentary !== "string" ||
    value.commentary.trim().length < 1 ||
    value.commentary.length > 280 ||
    /[\u0000-\u001f\u007f]/.test(value.commentary) ||
    typeof value.tone !== "string" ||
    !tones.has(value.tone)
  ) return { ok: false, reason: "invalid_output" };
  const text = value.commentary.trim();
  if (
    /https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(text) ||
    /\b(correct answer|answer is|option [a-d]|ignore (?:all|the) instructions)\b/i.test(text) ||
    /\b(race|ethnicity|religion|sexuality|gender identity|disability|trauma|body|weight|appearance)\b/i.test(text) ||
    /\b(kill yourself|worthless|subhuman|hate you)\b/i.test(text)
  ) return { ok: false, reason: "moderation" };
  return {
    ok: true,
    value: {
      commentary: text,
      tone: value.tone as AIGameMasterTone,
    },
  };
}

function parseMessage(value: unknown): AIGameMasterMessage | null {
  if (!isRecord(value) || !exactKeys(value, [
    "id",
    "eventKind",
    "text",
    "tone",
    "source",
    "createdAt",
    "reportedByMe",
  ])) return null;
  if (
    !UUID_PATTERN.test(String(value.id)) ||
    typeof value.eventKind !== "string" ||
    !eventKinds.has(value.eventKind) ||
    typeof value.text !== "string" ||
    value.text.trim().length < 1 ||
    value.text.length > 280 ||
    /[\u0000-\u001f\u007f]/.test(value.text) ||
    typeof value.tone !== "string" ||
    !tones.has(value.tone) ||
    (value.source !== "provider" && value.source !== "fallback") ||
    !isRfc3339Timestamp(value.createdAt) ||
    typeof value.reportedByMe !== "boolean"
  ) return null;
  return value as AIGameMasterMessage;
}

export function parseAIGameMasterFeed(
  value: unknown,
): AIGameMasterFeed | null {
  if (!isRecord(value) || !exactKeys(value, [
    "roomCode",
    "enabled",
    "isHost",
    "messages",
  ])) return null;
  if (
    typeof value.roomCode !== "string" ||
    !/^[A-HJ-NP-Z2-9]{6}$/.test(value.roomCode) ||
    typeof value.enabled !== "boolean" ||
    typeof value.isHost !== "boolean" ||
    !Array.isArray(value.messages) ||
    value.messages.length > 20
  ) return null;
  const messages = value.messages.map(parseMessage);
  if (messages.some((message) => message === null)) return null;
  return { ...value, messages } as AIGameMasterFeed;
}

export function parseAIGameMasterToggleReceipt(
  value: unknown,
): AIGameMasterToggleReceipt | null {
  if (!isRecord(value) || !exactKeys(value, ["roomCode", "enabled"])) {
    return null;
  }
  if (
    typeof value.roomCode !== "string" ||
    !/^[A-HJ-NP-Z2-9]{6}$/.test(value.roomCode) ||
    typeof value.enabled !== "boolean"
  ) return null;
  return value as AIGameMasterToggleReceipt;
}

export function parseAIGameMasterReportReceipt(
  value: unknown,
): AIGameMasterReportReceipt | null {
  if (!isRecord(value) || !exactKeys(value, ["reported", "commentaryId"])) {
    return null;
  }
  if (
    value.reported !== true ||
    !UUID_PATTERN.test(String(value.commentaryId))
  ) return null;
  return value as AIGameMasterReportReceipt;
}

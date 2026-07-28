import { isRfc3339Timestamp } from "../runtime/timestamp";

export const CLIENT_ANALYTICS_EVENT_TYPES = [
  "join.failed",
  "reconnect.failed",
  "voice.permission.denied",
  "voice.join.failed",
  "spectator.join.failed",
  "replay.opened",
] as const;

export type ClientAnalyticsEventType =
  (typeof CLIENT_ANALYTICS_EVENT_TYPES)[number];

export type AnalyticsMetricSummary = {
  roomsCreated: number;
  gamesStarted: number;
  gamesCompleted: number;
  completionRate: number;
  averagePlayersPerStartedGame: number;
  averageRoundsPerCompletedGame: number;
  medianAnswerTimeMs: number;
  returningPlayerRate: number;
};

export type AnalyticsDashboard = {
  range: { from: string; to: string };
  generatedAt: string;
  metrics: AnalyticsMetricSummary;
  reconnect: {
    succeeded: number;
    failed: number;
    successRate: number;
  };
  voice: {
    joinRequested: number;
    joined: number;
    joinSuccessRate: number;
    reconnectStarted: number;
    reconnectSucceeded: number;
    degraded: number;
    permissionDenied: number;
    joinFailed: number;
  };
  spectator: { joins: number };
  replay: { opens: number };
  ai: {
    requested: number;
    produced: number;
    rejected: number;
    fallbacks: number;
    medianLatencyMs: number;
  };
  dailyFunnel: Array<{
    date: string;
    roomsCreated: number;
    gamesStarted: number;
    gamesCompleted: number;
  }>;
  popularModes: Array<{ mode: string; gamesCreated: number }>;
  errors: Array<{
    eventType: string;
    category: string;
    count: number;
  }>;
  health: {
    canonicalEventsLast24Hours: number;
    clientFailuresLast24Hours: number;
    latestCanonicalEventAt: string | null;
  };
};

export type AnalyticsApiResponse =
  | { ok: true; data: AnalyticsDashboard }
  | {
      ok: false;
      error: {
        code:
          | "ANALYTICS_UNAUTHORIZED"
          | "ANALYTICS_FORBIDDEN"
          | "ANALYTICS_INVALID_RANGE"
          | "ANALYTICS_UNAVAILABLE";
        message: string;
        retryable: boolean;
      };
    };

export type ClientAnalyticsEvent = {
  eventId: string;
  eventType: ClientAnalyticsEventType;
  category: string;
  roomCode?: string;
  durationMs?: number;
};

export type ClientAnalyticsReceipt = {
  accepted: true;
  duplicate: boolean;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CATEGORY_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const eventTypes = new Set<string>(CLIENT_ANALYTICS_EVENT_TYPES);

const allowedCategories: Record<ClientAnalyticsEventType, ReadonlySet<string>> = {
  "join.failed": new Set([
    "not_found",
    "closed",
    "started",
    "full",
    "nickname_taken",
    "network",
    "invalid",
    "unauthorized",
    "unknown",
  ]),
  "reconnect.failed": new Set([
    "not_member",
    "session_conflict",
    "network",
    "unauthorized",
    "unknown",
  ]),
  "voice.permission.denied": new Set([
    "denied",
    "dismissed",
    "device_missing",
    "unknown",
  ]),
  "voice.join.failed": new Set([
    "full",
    "disabled",
    "removed",
    "unsupported",
    "network",
    "turn_unavailable",
    "unknown",
  ]),
  "spectator.join.failed": new Set([
    "unavailable",
    "role_conflict",
    "full",
    "name_taken",
    "network",
    "unauthorized",
    "invalid",
    "unknown",
  ]),
  "replay.opened": new Set(["participant", "public"]),
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]) {
  const actual = Object.keys(value);
  return actual.length === keys.length &&
    actual.every((key) => keys.includes(key));
}

function isCount(value: unknown, maximum = 1_000_000_000): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= maximum
  );
}

function isRate(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 100
  );
}

function isAverage(value: unknown, maximum: number): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= maximum
  );
}

function parseMetrics(value: unknown): AnalyticsMetricSummary | null {
  if (!isRecord(value) || !exactKeys(value, [
    "roomsCreated",
    "gamesStarted",
    "gamesCompleted",
    "completionRate",
    "averagePlayersPerStartedGame",
    "averageRoundsPerCompletedGame",
    "medianAnswerTimeMs",
    "returningPlayerRate",
  ])) return null;
  if (
    !isCount(value.roomsCreated) ||
    !isCount(value.gamesStarted) ||
    !isCount(value.gamesCompleted) ||
    !isRate(value.completionRate) ||
    !isAverage(value.averagePlayersPerStartedGame, 20) ||
    !isAverage(value.averageRoundsPerCompletedGame, 10_000) ||
    !isCount(value.medianAnswerTimeMs, 300_000) ||
    !isRate(value.returningPlayerRate)
  ) return null;
  return value as AnalyticsMetricSummary;
}

export function parseAnalyticsDashboard(
  value: unknown,
): AnalyticsDashboard | null {
  if (!isRecord(value) || !exactKeys(value, [
    "range",
    "generatedAt",
    "metrics",
    "reconnect",
    "voice",
    "spectator",
    "replay",
    "ai",
    "dailyFunnel",
    "popularModes",
    "errors",
    "health",
  ])) return null;
  const range = value.range;
  const reconnect = value.reconnect;
  const voice = value.voice;
  const spectator = value.spectator;
  const replay = value.replay;
  const ai = value.ai;
  const health = value.health;
  const metrics = parseMetrics(value.metrics);
  if (
    !isRecord(range) ||
    !exactKeys(range, ["from", "to"]) ||
    !isRfc3339Timestamp(range.from) ||
    !isRfc3339Timestamp(range.to) ||
    Date.parse(range.to) <= Date.parse(range.from) ||
    !isRfc3339Timestamp(value.generatedAt) ||
    !metrics ||
    !isRecord(reconnect) ||
    !exactKeys(reconnect, ["succeeded", "failed", "successRate"]) ||
    !isCount(reconnect.succeeded) ||
    !isCount(reconnect.failed) ||
    !isRate(reconnect.successRate) ||
    !isRecord(voice) ||
    !exactKeys(voice, [
      "joinRequested",
      "joined",
      "joinSuccessRate",
      "reconnectStarted",
      "reconnectSucceeded",
      "degraded",
      "permissionDenied",
      "joinFailed",
    ]) ||
    !isCount(voice.joinRequested) ||
    !isCount(voice.joined) ||
    !isRate(voice.joinSuccessRate) ||
    !isCount(voice.reconnectStarted) ||
    !isCount(voice.reconnectSucceeded) ||
    !isCount(voice.degraded) ||
    !isCount(voice.permissionDenied) ||
    !isCount(voice.joinFailed) ||
    !isRecord(spectator) ||
    !exactKeys(spectator, ["joins"]) ||
    !isCount(spectator.joins) ||
    !isRecord(replay) ||
    !exactKeys(replay, ["opens"]) ||
    !isCount(replay.opens) ||
    !isRecord(ai) ||
    !exactKeys(ai, [
      "requested",
      "produced",
      "rejected",
      "fallbacks",
      "medianLatencyMs",
    ]) ||
    !isCount(ai.requested) ||
    !isCount(ai.produced) ||
    !isCount(ai.rejected) ||
    !isCount(ai.fallbacks) ||
    !isCount(ai.medianLatencyMs, 60_000) ||
    !Array.isArray(value.dailyFunnel) ||
    value.dailyFunnel.length > 367 ||
    !Array.isArray(value.popularModes) ||
    value.popularModes.length > 10 ||
    !Array.isArray(value.errors) ||
    value.errors.length > 20 ||
    !isRecord(health) ||
    !exactKeys(health, [
      "canonicalEventsLast24Hours",
      "clientFailuresLast24Hours",
      "latestCanonicalEventAt",
    ]) ||
    !isCount(health.canonicalEventsLast24Hours) ||
    !isCount(health.clientFailuresLast24Hours) ||
    (health.latestCanonicalEventAt !== null &&
      !isRfc3339Timestamp(health.latestCanonicalEventAt))
  ) return null;

  const dailyFunnel = value.dailyFunnel.map((entry) => {
    if (!isRecord(entry) || !exactKeys(entry, [
      "date",
      "roomsCreated",
      "gamesStarted",
      "gamesCompleted",
    ])) return null;
    if (
      typeof entry.date !== "string" ||
      !DATE_PATTERN.test(entry.date) ||
      !isCount(entry.roomsCreated) ||
      !isCount(entry.gamesStarted) ||
      !isCount(entry.gamesCompleted)
    ) return null;
    return entry as AnalyticsDashboard["dailyFunnel"][number];
  });
  const popularModes = value.popularModes.map((entry) => {
    if (!isRecord(entry) || !exactKeys(entry, ["mode", "gamesCreated"])) {
      return null;
    }
    if (
      typeof entry.mode !== "string" ||
      entry.mode.length < 1 ||
      entry.mode.length > 32 ||
      !isCount(entry.gamesCreated)
    ) return null;
    return entry as AnalyticsDashboard["popularModes"][number];
  });
  const errors = value.errors.map((entry) => {
    if (!isRecord(entry) || !exactKeys(entry, [
      "eventType",
      "category",
      "count",
    ])) return null;
    if (
      typeof entry.eventType !== "string" ||
      entry.eventType.length < 1 ||
      entry.eventType.length > 64 ||
      typeof entry.category !== "string" ||
      !CATEGORY_PATTERN.test(entry.category) ||
      !isCount(entry.count)
    ) return null;
    return entry as AnalyticsDashboard["errors"][number];
  });
  if (
    dailyFunnel.some((entry) => entry === null) ||
    popularModes.some((entry) => entry === null) ||
    errors.some((entry) => entry === null)
  ) return null;

  return {
    range: range as AnalyticsDashboard["range"],
    generatedAt: value.generatedAt,
    metrics,
    reconnect: reconnect as AnalyticsDashboard["reconnect"],
    voice: voice as AnalyticsDashboard["voice"],
    spectator: spectator as AnalyticsDashboard["spectator"],
    replay: replay as AnalyticsDashboard["replay"],
    ai: ai as AnalyticsDashboard["ai"],
    dailyFunnel: dailyFunnel as AnalyticsDashboard["dailyFunnel"],
    popularModes: popularModes as AnalyticsDashboard["popularModes"],
    errors: errors as AnalyticsDashboard["errors"],
    health: health as AnalyticsDashboard["health"],
  };
}

export function validateClientAnalyticsEvent(
  value: ClientAnalyticsEvent,
): ClientAnalyticsEvent | null {
  if (
    !UUID_PATTERN.test(value.eventId) ||
    !eventTypes.has(value.eventType) ||
    !CATEGORY_PATTERN.test(value.category) ||
    !allowedCategories[value.eventType].has(value.category) ||
    (value.roomCode !== undefined &&
      !/^[A-HJ-NP-Z2-9]{6}$/.test(value.roomCode)) ||
    (value.durationMs !== undefined && (
      !Number.isSafeInteger(value.durationMs) ||
      value.durationMs < 0 ||
      value.durationMs > 300_000
    ))
  ) return null;
  return value;
}

export function parseClientAnalyticsReceipt(
  value: unknown,
): ClientAnalyticsReceipt | null {
  if (!isRecord(value) || !exactKeys(value, ["accepted", "duplicate"])) {
    return null;
  }
  if (value.accepted !== true || typeof value.duplicate !== "boolean") {
    return null;
  }
  return value as ClientAnalyticsReceipt;
}

export function parseAnalyticsApiResponse(
  value: unknown,
): AnalyticsApiResponse | null {
  if (!isRecord(value) || typeof value.ok !== "boolean") return null;
  if (value.ok) {
    if (!exactKeys(value, ["ok", "data"])) return null;
    const dashboard = parseAnalyticsDashboard(value.data);
    return dashboard ? { ok: true, data: dashboard } : null;
  }
  if (!exactKeys(value, ["ok", "error"]) || !isRecord(value.error)) {
    return null;
  }
  const error = value.error;
  if (!exactKeys(error, ["code", "message", "retryable"])) return null;
  if (
    error.code !== "ANALYTICS_UNAUTHORIZED" &&
    error.code !== "ANALYTICS_FORBIDDEN" &&
    error.code !== "ANALYTICS_INVALID_RANGE" &&
    error.code !== "ANALYTICS_UNAVAILABLE"
  ) return null;
  if (
    typeof error.message !== "string" ||
    error.message.length < 1 ||
    error.message.length > 200 ||
    typeof error.retryable !== "boolean"
  ) return null;
  return value as AnalyticsApiResponse;
}

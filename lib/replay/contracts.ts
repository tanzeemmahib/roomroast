import {
  DOMAIN_EVENT_SCHEMA_VERSION,
  DOMAIN_EVENT_TYPES,
  isSafeDomainEventMetadata,
  type DomainEventType,
  type JsonValue,
} from "../events/contracts";
import { isRfc3339Timestamp } from "../runtime/timestamp";

export type ReplayEvent = {
  eventId: string;
  schemaVersion: typeof DOMAIN_EVENT_SCHEMA_VERSION;
  eventType: DomainEventType;
  replayId: string;
  roundId: string | null;
  serverTimestamp: string;
  serverSequence: number;
  actorId: string | null;
  correlationId: string;
  causationId: string | null;
  metadata: Readonly<Record<string, JsonValue>>;
};

export type ReplayPage = {
  replayId: string;
  accessMode: "participant" | "public";
  quizTitle: string;
  startedAt: string;
  completedAt: string;
  eventCount: number;
  events: ReplayEvent[];
  nextSequence: number;
  hasMore: boolean;
  canShare: boolean;
  activeShareId: string | null;
};

export type ReplaySummary = {
  matchId: string;
  quizTitle: string;
  completedAt: string;
  displayName: string;
  score: number;
  isHost: boolean;
};

export type ReplaySummaryPage = {
  items: ReplaySummary[];
  nextBefore: string | null;
};

export type ReplayShareResponse = {
  enabled: boolean;
  shareId: string | null;
  expiresAt: string | null;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const eventTypes = new Set<string>(DOMAIN_EVENT_TYPES);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]) {
  const actual = Object.keys(value);
  return actual.length === keys.length &&
    actual.every((key) => keys.includes(key));
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function isCount(value: unknown, maximum = 1_000_000): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= maximum
  );
}

export function parseReplayEvent(value: unknown): ReplayEvent | null {
  if (!isRecord(value) || !exactKeys(value, [
    "eventId",
    "schemaVersion",
    "eventType",
    "replayId",
    "roundId",
    "serverTimestamp",
    "serverSequence",
    "actorId",
    "correlationId",
    "causationId",
    "metadata",
  ])) return null;
  if (
    !isUuid(value.eventId) ||
    value.schemaVersion !== DOMAIN_EVENT_SCHEMA_VERSION ||
    typeof value.eventType !== "string" ||
    !eventTypes.has(value.eventType) ||
    !isUuid(value.replayId) ||
    (value.roundId !== null && !isUuid(value.roundId)) ||
    !isRfc3339Timestamp(value.serverTimestamp) ||
    !isCount(value.serverSequence) ||
    value.serverSequence < 1 ||
    (value.actorId !== null && !isUuid(value.actorId)) ||
    !isUuid(value.correlationId) ||
    (value.causationId !== null && !isUuid(value.causationId)) ||
    !isSafeDomainEventMetadata(value.metadata)
  ) return null;
  return value as ReplayEvent;
}

export function parseReplayPage(value: unknown): ReplayPage | null {
  if (!isRecord(value) || !exactKeys(value, [
    "replayId",
    "accessMode",
    "quizTitle",
    "startedAt",
    "completedAt",
    "eventCount",
    "events",
    "nextSequence",
    "hasMore",
    "canShare",
    "activeShareId",
  ])) return null;
  if (
    !isUuid(value.replayId) ||
    (value.accessMode !== "participant" && value.accessMode !== "public") ||
    typeof value.quizTitle !== "string" ||
    value.quizTitle.trim().length < 1 ||
    value.quizTitle.length > 120 ||
    !isRfc3339Timestamp(value.startedAt) ||
    !isRfc3339Timestamp(value.completedAt) ||
    Date.parse(value.completedAt) < Date.parse(value.startedAt) ||
    !isCount(value.eventCount) ||
    !Array.isArray(value.events) ||
    value.events.length > 200 ||
    !isCount(value.nextSequence) ||
    typeof value.hasMore !== "boolean" ||
    typeof value.canShare !== "boolean" ||
    (value.activeShareId !== null && !isUuid(value.activeShareId))
  ) return null;
  const events = value.events.map(parseReplayEvent);
  if (
    events.some((event) => event === null) ||
    events.some((event) => event!.replayId !== value.replayId)
  ) return null;
  for (let index = 1; index < events.length; index += 1) {
    if (events[index]!.serverSequence <= events[index - 1]!.serverSequence) {
      return null;
    }
  }
  const last = events.at(-1)?.serverSequence ?? 0;
  if (
    (events.length > 0 && last !== value.nextSequence) ||
    value.nextSequence > value.eventCount
  ) {
    return null;
  }
  if (value.hasMore !== (value.nextSequence < value.eventCount)) return null;
  return { ...value, events: events as ReplayEvent[] } as ReplayPage;
}

function parseReplaySummary(value: unknown): ReplaySummary | null {
  if (!isRecord(value) || !exactKeys(value, [
    "matchId",
    "quizTitle",
    "completedAt",
    "displayName",
    "score",
    "isHost",
  ])) return null;
  if (
    !isUuid(value.matchId) ||
    typeof value.quizTitle !== "string" ||
    value.quizTitle.length < 1 ||
    value.quizTitle.length > 120 ||
    !isRfc3339Timestamp(value.completedAt) ||
    typeof value.displayName !== "string" ||
    value.displayName.trim().length < 2 ||
    value.displayName.length > 18 ||
    !isCount(value.score, 10_000_000) ||
    typeof value.isHost !== "boolean"
  ) return null;
  return value as ReplaySummary;
}

export function parseReplaySummaryPage(
  value: unknown,
): ReplaySummaryPage | null {
  if (
    !isRecord(value) ||
    !exactKeys(value, ["items", "nextBefore"]) ||
    !Array.isArray(value.items) ||
    value.items.length > 50 ||
    (value.nextBefore !== null && !isRfc3339Timestamp(value.nextBefore))
  ) return null;
  const items = value.items.map(parseReplaySummary);
  if (items.some((item) => item === null)) return null;
  return { items: items as ReplaySummary[], nextBefore: value.nextBefore as string | null };
}

export function parseReplayShareResponse(
  value: unknown,
): ReplayShareResponse | null {
  if (!isRecord(value) || !exactKeys(value, ["enabled", "shareId", "expiresAt"])) {
    return null;
  }
  if (
    typeof value.enabled !== "boolean" ||
    (value.shareId !== null && !isUuid(value.shareId)) ||
    (value.expiresAt !== null &&
      !isRfc3339Timestamp(value.expiresAt)) ||
    (value.enabled && (value.shareId === null || value.expiresAt === null)) ||
    (!value.enabled && (value.shareId !== null || value.expiresAt !== null))
  ) return null;
  return value as ReplayShareResponse;
}

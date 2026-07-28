import { isRfc3339Timestamp } from "../runtime/timestamp";

export const DOMAIN_EVENT_SCHEMA_VERSION = 1 as const;

export const DOMAIN_EVENT_TYPES = [
  "room.created",
  "player.joined",
  "player.reconnected",
  "player.disconnected",
  "player.left",
  "player.removed",
  "game.started",
  "round.started",
  "question.presented",
  "answer.accepted",
  "answer.rejected",
  "reaction.added",
  "score.changed",
  "round.completed",
  "game.completed",
  "voice.join.requested",
  "voice.joined",
  "voice.left",
  "voice.muted",
  "voice.reconnect.started",
  "voice.reconnect.succeeded",
  "voice.connection.degraded",
  "voice.participant.removed",
  "spectator.joined",
  "spectator.left",
  "achievement.unlocked",
  "experience.awarded",
  "ai.commentary.requested",
  "ai.commentary.produced",
  "ai.commentary.rejected",
] as const;

export type DomainEventType = (typeof DOMAIN_EVENT_TYPES)[number];

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export type DomainEventEnvelope = {
  eventId: string;
  schemaVersion: typeof DOMAIN_EVENT_SCHEMA_VERSION;
  eventType: DomainEventType;
  roomId: string;
  matchId: string;
  roundId: string | null;
  serverTimestamp: string;
  serverSequence: number;
  actorId: string | null;
  correlationId: string;
  causationId: string | null;
  metadata: Readonly<Record<string, JsonValue>>;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DOMAIN_EVENT_TYPE_SET = new Set<string>(DOMAIN_EVENT_TYPES);
const ENVELOPE_KEYS = [
  "eventId",
  "schemaVersion",
  "eventType",
  "roomId",
  "matchId",
  "roundId",
  "serverTimestamp",
  "serverSequence",
  "actorId",
  "correlationId",
  "causationId",
  "metadata",
] as const;
const FORBIDDEN_METADATA_KEYS = new Set([
  "accessToken",
  "access_token",
  "authToken",
  "authorization",
  "email",
  "idToken",
  "id_token",
  "password",
  "refreshToken",
  "refresh_token",
  "sdp",
  "serviceRoleKey",
  "service_role_key",
  "token",
  "turnCredential",
  "turn_credential",
]);
const MAX_METADATA_BYTES = 65_536;
const MAX_METADATA_DEPTH = 8;
const MAX_ARRAY_LENGTH = 100;
const MAX_OBJECT_KEYS = 100;
const MAX_STRING_LENGTH = 16_384;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]) {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function isSafeMetadata(value: unknown, depth = 0): value is JsonValue {
  if (depth > MAX_METADATA_DEPTH) return false;
  if (value === null || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") return value.length <= MAX_STRING_LENGTH;
  if (Array.isArray(value)) {
    return value.length <= MAX_ARRAY_LENGTH && value.every((entry) => isSafeMetadata(entry, depth + 1));
  }
  if (!isRecord(value)) return false;
  const entries = Object.entries(value);
  return (
    entries.length <= MAX_OBJECT_KEYS &&
    entries.every(([key, entry]) => (
      key.length <= 80 &&
      !FORBIDDEN_METADATA_KEYS.has(key) &&
      isSafeMetadata(entry, depth + 1)
    ))
  );
}

export function isSafeDomainEventMetadata(
  value: unknown,
): value is Readonly<Record<string, JsonValue>> {
  return (
    isRecord(value) &&
    isSafeMetadata(value) &&
    new TextEncoder().encode(JSON.stringify(value)).byteLength <=
      MAX_METADATA_BYTES
  );
}

export function parseDomainEventEnvelope(value: unknown): DomainEventEnvelope | null {
  if (!isRecord(value) || !hasOnlyKeys(value, ENVELOPE_KEYS)) return null;
  if (
    !isUuid(value.eventId) ||
    value.schemaVersion !== DOMAIN_EVENT_SCHEMA_VERSION ||
    typeof value.eventType !== "string" ||
    !DOMAIN_EVENT_TYPE_SET.has(value.eventType) ||
    !isUuid(value.roomId) ||
    !isUuid(value.matchId) ||
    (value.roundId !== null && !isUuid(value.roundId)) ||
    !isRfc3339Timestamp(value.serverTimestamp) ||
    typeof value.serverSequence !== "number" ||
    !Number.isSafeInteger(value.serverSequence) ||
    value.serverSequence < 1 ||
    (value.actorId !== null && !isUuid(value.actorId)) ||
    !isUuid(value.correlationId) ||
    (value.causationId !== null && !isUuid(value.causationId)) ||
    !isSafeDomainEventMetadata(value.metadata)
  ) {
    return null;
  }

  return value as DomainEventEnvelope;
}

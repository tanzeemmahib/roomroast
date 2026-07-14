import { PRODUCTION_ROOM_CODE_PATTERN } from "./lifecycle-validation";

export type LobbyRealtimeInvalidation = {
  room_code: string;
  revision: number;
  invalidated_at: string;
};

const INVALIDATION_KEYS = ["invalidated_at", "revision", "room_code"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>) {
  const keys = Object.keys(value).sort();
  return keys.length === INVALIDATION_KEYS.length
    && keys.every((key, index) => key === INVALIDATION_KEYS[index]);
}

export function parseLobbyRealtimeInvalidation(value: unknown): LobbyRealtimeInvalidation | null {
  if (!isRecord(value) || !hasExactKeys(value)) return null;
  if (typeof value.room_code !== "string" || !PRODUCTION_ROOM_CODE_PATTERN.test(value.room_code)) return null;
  if (typeof value.revision !== "number" || !Number.isSafeInteger(value.revision) || value.revision < 1) return null;
  if (
    typeof value.invalidated_at !== "string"
    || value.invalidated_at.length > 64
    || Number.isNaN(Date.parse(value.invalidated_at))
  ) return null;
  return {
    room_code: value.room_code,
    revision: value.revision,
    invalidated_at: value.invalidated_at,
  };
}

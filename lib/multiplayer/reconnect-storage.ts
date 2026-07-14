import { PRODUCTION_ROOM_CODE_PATTERN, normalizeProductionRoomCode } from "./lifecycle-validation";

export const MULTIPLAYER_RECONNECT_STORAGE_KEY = "roomroast:multiplayer-reconnect:v1";

export type MultiplayerReconnectHint = {
  roomCode: string;
  clientSessionId: string;
};

type ReconnectStore = {
  version: 1;
  rooms: Record<string, MultiplayerReconnectHint>;
};

export type ReconnectStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]) {
  return Object.keys(value).every((key) => keys.includes(key));
}

function parseHint(value: unknown, expectedCode: string): MultiplayerReconnectHint | null {
  if (!isRecord(value) || !hasOnlyKeys(value, ["roomCode", "clientSessionId"])) return null;
  if (
    value.roomCode !== expectedCode ||
    typeof value.clientSessionId !== "string" ||
    value.clientSessionId.length < 8 ||
    value.clientSessionId.length > 200
  ) {
    return null;
  }
  return value as MultiplayerReconnectHint;
}

function parseStore(raw: string | null): ReconnectStore | null {
  if (!raw) return { version: 1, rooms: {} };
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || !hasOnlyKeys(value, ["version", "rooms"]) || value.version !== 1 || !isRecord(value.rooms)) {
      return null;
    }
    const entries = Object.entries(value.rooms);
    if (entries.length > 20) return null;
    const rooms: Record<string, MultiplayerReconnectHint> = {};
    for (const [code, hint] of entries) {
      if (!PRODUCTION_ROOM_CODE_PATTERN.test(code)) return null;
      const parsed = parseHint(hint, code);
      if (!parsed) return null;
      rooms[code] = parsed;
    }
    return { version: 1, rooms };
  } catch {
    return null;
  }
}

function readStore(storage: ReconnectStorage | null): ReconnectStore {
  if (!storage) return { version: 1, rooms: {} };
  try {
    const parsed = parseStore(storage.getItem(MULTIPLAYER_RECONNECT_STORAGE_KEY));
    if (parsed) return parsed;
    storage.removeItem(MULTIPLAYER_RECONNECT_STORAGE_KEY);
  } catch {
    return { version: 1, rooms: {} };
  }
  return { version: 1, rooms: {} };
}

export function readMultiplayerReconnectHint(
  roomCode: string,
  storage: ReconnectStorage | null,
): MultiplayerReconnectHint | null {
  const code = normalizeProductionRoomCode(roomCode);
  if (!PRODUCTION_ROOM_CODE_PATTERN.test(code)) return null;
  return readStore(storage).rooms[code] ?? null;
}

export function writeMultiplayerReconnectHint(
  hint: MultiplayerReconnectHint,
  storage: ReconnectStorage | null,
) {
  if (!storage) return false;
  const code = normalizeProductionRoomCode(hint.roomCode);
  const parsed = parseHint({ ...hint, roomCode: code }, code);
  if (!parsed || !PRODUCTION_ROOM_CODE_PATTERN.test(code)) return false;
  const store = readStore(storage);
  store.rooms[code] = parsed;
  try {
    storage.setItem(MULTIPLAYER_RECONNECT_STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

export function clearMultiplayerReconnectHint(roomCode: string, storage: ReconnectStorage | null) {
  if (!storage) return;
  const code = normalizeProductionRoomCode(roomCode);
  const store = readStore(storage);
  if (!(code in store.rooms)) return;
  delete store.rooms[code];
  try {
    if (Object.keys(store.rooms).length === 0) storage.removeItem(MULTIPLAYER_RECONNECT_STORAGE_KEY);
    else storage.setItem(MULTIPLAYER_RECONNECT_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Reconnection still relies on authenticated backend identity if storage is unavailable.
  }
}

export function createMultiplayerClientSessionId() {
  return crypto.randomUUID();
}

export function getBrowserReconnectStorage(): ReconnectStorage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

import { normalizeProductionRoomCode, PRODUCTION_ROOM_CODE_PATTERN } from "./lifecycle-validation";
import { parseLobbyRealtimeInvalidation } from "./realtime-invalidation";

export const LOBBY_INVALIDATION_TABLE = "roomroast_lobby_invalidations" as const;

export type LobbyRealtimeSubscription = {
  unsubscribe(): void;
};

export type LobbyRealtimeTransport = {
  subscribe(input: {
    channelName: string;
    event: "UPDATE";
    schema: "public";
    table: typeof LOBBY_INVALIDATION_TABLE;
    filter: string;
    onPayload(payload: unknown): void;
    onStatus(status: string): void;
  }): LobbyRealtimeSubscription;
};

export type CoalescedLobbyRefresh<T> = {
  request(): Promise<T | null>;
  dispose(): void;
};

let channelSequence = 0;

export function createCoalescedLobbyRefresh<T>(input: {
  refresh(): Promise<T>;
  onResult(result: T): void;
}): CoalescedLobbyRefresh<T> {
  let disposed = false;
  let queued = false;
  let inFlight: Promise<T | null> | null = null;

  async function drain() {
    let latest: T | null = null;
    do {
      queued = false;
      const result = await input.refresh();
      if (disposed) return null;
      latest = result;
      if (!queued) input.onResult(result);
    } while (queued && !disposed);
    return latest;
  }

  return {
    request() {
      if (disposed) return Promise.resolve(null);
      if (inFlight) {
        queued = true;
        return inFlight;
      }
      inFlight = drain().finally(() => {
        inFlight = null;
      });
      return inFlight;
    },
    dispose() {
      disposed = true;
      queued = false;
    },
  };
}

export function createLobbyRealtimeController(input: {
  roomCode: string;
  transport: LobbyRealtimeTransport | null;
  requestRefresh(): Promise<unknown>;
}) {
  const code = normalizeProductionRoomCode(input.roomCode);
  if (!input.transport || !PRODUCTION_ROOM_CODE_PATTERN.test(code)) return null;

  channelSequence += 1;
  let disposed = false;
  let subscription: LobbyRealtimeSubscription;

  const requestRefresh = () => {
    if (disposed) return;
    void input.requestRefresh().catch(() => undefined);
  };

  try {
    subscription = input.transport.subscribe({
      channelName: `roomroast:lobby-invalidation:${code}:${channelSequence}`,
      event: "UPDATE",
      schema: "public",
      table: LOBBY_INVALIDATION_TABLE,
      filter: `room_code=eq.${code}`,
      onPayload(payload) {
        if (disposed) return;
        const invalidation = parseLobbyRealtimeInvalidation(payload);
        if (!invalidation || invalidation.room_code !== code) return;
        requestRefresh();
      },
      onStatus(status) {
        if (status === "SUBSCRIBED") requestRefresh();
      },
    });
  } catch {
    return null;
  }

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      subscription.unsubscribe();
    },
  };
}

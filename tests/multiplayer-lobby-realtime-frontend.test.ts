import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  createCoalescedLobbyRefresh,
  createLobbyRealtimeController,
  LOBBY_INVALIDATION_TABLE,
  type LobbyRealtimeTransport,
} from "../lib/multiplayer/lobby-realtime";
import { createMultiplayerRoomClient, type MultiplayerRpcAdapter } from "../lib/multiplayer/room-client";
import type { LobbyStateRpcResponse } from "../lib/multiplayer/rpc-types";
import type { RoomSettings } from "../lib/types";

const hostPlayerId = "d27bcb73-0df4-43b9-b5d6-495edebf4244";

const settings: RoomSettings = {
  quizId: "general-knowledge",
  theme: "inferno",
  timePerQuestion: 15,
  maxPlayers: 8,
  mode: "classic",
  roastIntensity: "medium",
  roastGuard: true,
  showCorrectAnswer: "after-all",
  allowLateJoin: true,
  botOption: 0,
};

const authoritativeLobby: LobbyStateRpcResponse = {
  room: {
    code: "ABC234",
    status: "open",
    phase: "lobby",
    settings,
    hostPlayerId,
    players: [{
      id: hostPlayerId,
      nickname: "Authoritative host",
      avatarId: "blaze",
      connectionState: "connected",
      lastSeenAt: "2026-07-13T12:00:00+00:00",
    }],
  },
};

type SubscriptionInput = Parameters<LobbyRealtimeTransport["subscribe"]>[0];

function fakeRealtimeTransport() {
  const subscriptions: SubscriptionInput[] = [];
  let unsubscribeCount = 0;
  const transport: LobbyRealtimeTransport = {
    subscribe(input) {
      subscriptions.push(input);
      return {
        unsubscribe() {
          unsubscribeCount += 1;
        },
      };
    },
  };
  return {
    transport,
    subscriptions,
    get unsubscribeCount() {
      return unsubscribeCount;
    },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

test("production Realtime creates one canonical room-scoped invalidation subscription", () => {
  const fake = fakeRealtimeTransport();
  const controller = createLobbyRealtimeController({
    roomCode: "ab-c234",
    transport: fake.transport,
    async requestRefresh() {},
  });

  assert.ok(controller);
  assert.equal(fake.subscriptions.length, 1);
  assert.deepEqual({
    event: fake.subscriptions[0].event,
    schema: fake.subscriptions[0].schema,
    table: fake.subscriptions[0].table,
    filter: fake.subscriptions[0].filter,
  }, {
    event: "UPDATE",
    schema: "public",
    table: LOBBY_INVALIDATION_TABLE,
    filter: "room_code=eq.ABC234",
  });
  assert.match(fake.subscriptions[0].channelName, /^roomroast:lobby-invalidation:ABC234:\d+$/);

  controller.dispose();
  assert.equal(fake.unsubscribeCount, 1);
});

test("valid invalidations refetch the validated authoritative lobby instead of trusting payload state", async () => {
  const rpcCalls: Array<{ name: string; args: object }> = [];
  const adapter: MultiplayerRpcAdapter = {
    async getAuthenticatedUserId() {
      return { userId: "9b8eaaef-c5ea-4809-bde0-e8008d341f5f", error: null };
    },
    async rpc(name, args) {
      rpcCalls.push({ name, args });
      return { data: authoritativeLobby, error: null };
    },
  };
  const roomClient = createMultiplayerRoomClient(adapter);
  const fake = fakeRealtimeTransport();
  let applied: LobbyStateRpcResponse | null = null;
  let pendingRefresh: Promise<unknown> = Promise.resolve();
  const coordinator = createCoalescedLobbyRefresh({
    refresh: () => roomClient.getLobbyState("ABC234"),
    onResult(result) {
      if (result.ok) applied = result.data;
    },
  });
  createLobbyRealtimeController({
    roomCode: "ABC234",
    transport: fake.transport,
    requestRefresh() {
      pendingRefresh = coordinator.request();
      return pendingRefresh;
    },
  });

  fake.subscriptions[0].onPayload({
    room_code: "ABC234",
    revision: 99,
    invalidated_at: "2026-07-13T12:01:00+00:00",
  });
  await pendingRefresh;

  assert.deepEqual(rpcCalls, [{
    name: "roomroast_get_lobby_state",
    args: { p_room_code: "ABC234" },
  }]);
  assert.deepEqual(applied, authoritativeLobby);
  assert.equal((applied as LobbyStateRpcResponse).room.players[0].nickname, "Authoritative host");
  assert.equal("revision" in (applied as object), false);
});

test("invalid and wrong-room invalidations are ignored", async () => {
  const fake = fakeRealtimeTransport();
  let refreshes = 0;
  createLobbyRealtimeController({
    roomCode: "ABC234",
    transport: fake.transport,
    async requestRefresh() {
      refreshes += 1;
    },
  });

  fake.subscriptions[0].onPayload({ room_code: "ABC234", revision: 0, invalidated_at: "invalid" });
  fake.subscriptions[0].onPayload({
    room_code: "DEF567",
    revision: 1,
    invalidated_at: "2026-07-13T12:01:00+00:00",
  });
  await Promise.resolve();
  assert.equal(refreshes, 0);
});

test("event bursts share one in-flight refresh and schedule at most one follow-up", async () => {
  const first = deferred<number>();
  const second = deferred<number>();
  const pending = [first, second];
  const results: number[] = [];
  let refreshes = 0;
  const coordinator = createCoalescedLobbyRefresh({
    refresh() {
      const request = pending[refreshes];
      refreshes += 1;
      return request.promise;
    },
    onResult(result) {
      results.push(result);
    },
  });

  const request = coordinator.request();
  void coordinator.request();
  void coordinator.request();
  assert.equal(refreshes, 1);

  first.resolve(1);
  await Promise.resolve();
  assert.equal(refreshes, 2);
  second.resolve(2);
  assert.equal(await request, 2);
  assert.deepEqual(results, [2]);
});

test("disposed refresh coordination cannot apply stale responses", async () => {
  const response = deferred<number>();
  const applied: number[] = [];
  const coordinator = createCoalescedLobbyRefresh({
    refresh: () => response.promise,
    onResult(result) {
      applied.push(result);
    },
  });

  const request = coordinator.request();
  coordinator.dispose();
  response.resolve(1);
  assert.equal(await request, null);
  assert.deepEqual(applied, []);
  assert.equal(await coordinator.request(), null);
});

test("room replacement and disposal remove old channels and ignore late events", async () => {
  const fake = fakeRealtimeTransport();
  let oldRefreshes = 0;
  let newRefreshes = 0;
  const oldController = createLobbyRealtimeController({
    roomCode: "ABC234",
    transport: fake.transport,
    async requestRefresh() {
      oldRefreshes += 1;
    },
  });
  oldController?.dispose();
  const newController = createLobbyRealtimeController({
    roomCode: "DEF567",
    transport: fake.transport,
    async requestRefresh() {
      newRefreshes += 1;
    },
  });

  fake.subscriptions[0].onPayload({
    room_code: "ABC234",
    revision: 1,
    invalidated_at: "2026-07-13T12:01:00+00:00",
  });
  fake.subscriptions[1].onPayload({
    room_code: "DEF567",
    revision: 1,
    invalidated_at: "2026-07-13T12:01:00+00:00",
  });
  await Promise.resolve();

  assert.equal(fake.unsubscribeCount, 1);
  assert.equal(oldRefreshes, 0);
  assert.equal(newRefreshes, 1);
  newController?.dispose();
  assert.equal(fake.unsubscribeCount, 2);
});

test("subscription failures preserve state and subscribed status requests one repair refresh", async () => {
  const fake = fakeRealtimeTransport();
  let refreshes = 0;
  createLobbyRealtimeController({
    roomCode: "ABC234",
    transport: fake.transport,
    async requestRefresh() {
      refreshes += 1;
    },
  });

  fake.subscriptions[0].onStatus("CHANNEL_ERROR");
  fake.subscriptions[0].onStatus("TIMED_OUT");
  fake.subscriptions[0].onStatus("CLOSED");
  assert.equal(refreshes, 0);
  fake.subscriptions[0].onStatus("SUBSCRIBED");
  await Promise.resolve();
  assert.equal(refreshes, 1);
});

test("missing transport and demo-style room codes never create production subscriptions", () => {
  const fake = fakeRealtimeTransport();
  assert.equal(createLobbyRealtimeController({
    roomCode: "RR482",
    transport: fake.transport,
    async requestRefresh() {},
  }), null);
  assert.equal(createLobbyRealtimeController({
    roomCode: "ABC234",
    transport: null,
    async requestRefresh() {},
  }), null);
  assert.equal(fake.subscriptions.length, 0);
});

test("production Realtime remains isolated behind the invalidation adapter boundary", () => {
  const component = readFileSync("components/multiplayer-lobby.tsx", "utf8");
  const adapter = readFileSync("lib/multiplayer/browser-lobby-realtime.ts", "utf8");
  const controller = readFileSync("lib/multiplayer/lobby-realtime.ts", "utf8");
  const route = readFileSync("app/room/[code]/page.tsx", "utf8");

  assert.doesNotMatch(component, /\.rpc\(|\.from\(|\.channel\(/);
  assert.match(component, /stopRealtime\.current\(\);[\s\S]*clearMultiplayerReconnectHint/);
  assert.match(adapter, /"postgres_changes"/);
  assert.match(adapter, /removeChannel\(channel\)/);
  assert.doesNotMatch(adapter, /\.from\(|\.rpc\(|insert\(|update\(|delete\(/);
  assert.match(controller, /event: "UPDATE"/);
  assert.match(controller, /filter: `room_code=eq\.\$\{code\}`/);
  assert.doesNotMatch(`${adapter}\n${controller}`, /roomroast_(rooms|players|private_questions|answers|reactions)/);
  assert.doesNotMatch(`${adapter}\n${controller}`, /setInterval|BroadcastChannel|room_id|auth_user_id|client_session_id/);
  assert.match(route, /roomTransportKindFor/);
  assert.match(route, /transport === "local-demo"/);
  assert.match(route, /<RoomGame code=\{normalizedCode\}/);
  assert.match(route, /<MultiplayerLobby code=\{normalizedCode\}/);
});

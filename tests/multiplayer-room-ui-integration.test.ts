import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  buildCreateRoomRpcInput,
  createMultiplayerRoomClient,
  lobbyPlayerRole,
  mapMultiplayerProviderError,
  reconcileLobbySession,
  restoreMultiplayerLobby,
  type MultiplayerRpcAdapter,
} from "../lib/multiplayer/room-client";
import {
  clearMultiplayerReconnectHint,
  getBrowserReconnectStorage,
  MULTIPLAYER_RECONNECT_STORAGE_KEY,
  readMultiplayerReconnectHint,
  writeMultiplayerReconnectHint,
  type ReconnectStorage,
} from "../lib/multiplayer/reconnect-storage";
import { createSubmissionGate } from "../lib/multiplayer/submission-gate";
import type {
  CreateRoomRpcInput,
  LobbyStateRpcResponse,
  LookupRoomRpcResponse,
  RoomLifecycleSessionResponse,
} from "../lib/multiplayer/rpc-types";
import type { Quiz, RoomSettings } from "../lib/types";

const authUserId = "9b8eaaef-c5ea-4809-bde0-e8008d341f5f";
const hostPlayerId = "d27bcb73-0df4-43b9-b5d6-495edebf4244";
const otherPlayerId = "0175e65a-f9cb-47af-85b1-4c05c57d2c19";
const clientSessionId = "6f9642f3-d6af-4cdd-a3e8-c9ab55a04014";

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

const session: RoomLifecycleSessionResponse = {
  transport: "supabase",
  actor: { authUserId, clientSessionId, playerId: hostPlayerId, isHost: true },
  room: {
    code: "ABC234",
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_100,
    quizId: "general-knowledge",
    quizTitle: "Everything Test",
    phase: "lobby",
    settings,
    players: [{
      id: hostPlayerId,
      nickname: "Host",
      avatarId: "blaze",
      bot: false,
      ready: true,
      score: 0,
      streak: 0,
      bestStreak: 0,
      correctCount: 0,
      totalResponseMs: 0,
      lastGain: 0,
      lastMessage: "Ready to cook.",
      joinedAt: 1_700_000_000_000,
    }],
    currentQuestion: 0,
    questionStartedAt: null,
    pausedRemainingMs: null,
    resultSaved: false,
    answerCount: 0,
    myAnswer: null,
    currentQuestionData: null,
    revealedAnswer: null,
  },
};

const lobby: LobbyStateRpcResponse = {
  room: {
    code: "ABC234",
    status: "open",
    phase: "lobby",
    settings,
    hostPlayerId,
    players: [{
      id: hostPlayerId,
      nickname: "Host",
      avatarId: "blaze",
      connectionState: "connected",
      lastSeenAt: "2026-07-13T12:00:00+00:00",
    }],
  },
};

const lookup: LookupRoomRpcResponse = {
  code: "ABC234",
  status: "open",
  phase: "lobby",
  joinable: true,
  joinStatus: "joinable",
  playerCount: 1,
  maxPlayers: 8,
};

function validCreateInput(): CreateRoomRpcInput {
  const quiz: Quiz = {
    id: "general-knowledge",
    title: "Everything Test",
    description: "Test",
    category: "General",
    difficulty: "Medium",
    emoji: "GK",
    accent: "#fff",
    questions: [{
      id: "q1",
      prompt: "Question?",
      choices: ["A", "B", "C", "D"],
      correctIndex: 1,
      explanation: "Because B.",
      timeLimit: 30,
    }],
  };
  return buildCreateRoomRpcInput({
    quiz,
    settings,
    requestId: "55a9b50d-f384-4c32-85b8-79e2c8268b18",
    clientSessionId,
  });
}

function fakeAdapter(responseFor: (name: string) => { data: unknown; error: unknown }) {
  const calls: Array<{ name: string; args: object }> = [];
  const adapter: MultiplayerRpcAdapter = {
    async getAuthenticatedUserId() {
      return { userId: authUserId, error: null };
    },
    async rpc(name, args) {
      calls.push({ name, args });
      return responseFor(name);
    },
  };
  return { adapter, calls };
}

test("normal multiplayer uses exact secure RPC names and argument shapes", async () => {
  const { adapter, calls } = fakeAdapter((name) => ({
    data: name === "roomroast_lookup_room" ? lookup : name === "roomroast_get_lobby_state" ? lobby : session,
    error: null,
  }));
  const client = createMultiplayerRoomClient(adapter);
  const createInput = validCreateInput();

  assert.equal((await client.createRoom(createInput)).ok, true);
  assert.equal((await client.lookupRoom("ab-c234")).ok, true);
  assert.equal((await client.joinRoom({
    roomCode: "ABC234",
    clientSessionId,
    displayName: "Nova",
    avatarId: "brain",
  })).ok, true);
  assert.equal((await client.reconnectPlayer({ roomCode: "ABC234", clientSessionId })).ok, true);
  assert.equal((await client.getLobbyState("ABC234")).ok, true);

  assert.deepEqual(calls.map((call) => call.name), [
    "roomroast_create_room",
    "roomroast_lookup_room",
    "roomroast_join_room",
    "roomroast_reconnect_player",
    "roomroast_get_lobby_state",
  ]);
  assert.deepEqual(calls[0].args, {
    p_request_id: createInput.requestId,
    p_settings: createInput.settings,
    p_quiz_id: createInput.quizId,
    p_quiz_title: createInput.quizTitle,
    p_public_questions: createInput.publicQuestions,
    p_private_questions: createInput.privateQuestions,
    p_host_client_session_id: createInput.hostClientSessionId,
  });
  assert.deepEqual(calls[1].args, { p_room_code: "ABC234" });
  assert.deepEqual(calls[2].args, {
    p_room_code: "ABC234",
    p_client_session_id: clientSessionId,
    p_display_name: "Nova",
    p_avatar_id: "brain",
  });
  assert.deepEqual(calls[3].args, { p_room_code: "ABC234", p_client_session_id: clientSessionId });
  assert.deepEqual(calls[4].args, { p_room_code: "ABC234" });
});

test("every successful RPC response is runtime validated", async () => {
  const { adapter } = fakeAdapter(() => ({ data: { unexpected: "payload" }, error: null }));
  const client = createMultiplayerRoomClient(adapter);
  for (const result of [
    await client.createRoom(validCreateInput()),
    await client.lookupRoom("ABC234"),
    await client.joinRoom({ roomCode: "ABC234", clientSessionId, displayName: "Nova", avatarId: "brain" }),
    await client.reconnectPlayer({ roomCode: "ABC234", clientSessionId }),
    await client.getLobbyState("ABC234"),
  ]) {
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.error.code, "MULTIPLAYER_MALFORMED_RESPONSE");
  }
});

test("intentional provider errors are preserved without exposing raw details", () => {
  assert.deepEqual(mapMultiplayerProviderError({
    message: "database detail: ROOMROAST_ROOM_FULL private relation name",
  }), { code: "ROOMROAST_ROOM_FULL", retryable: false });
  assert.deepEqual(mapMultiplayerProviderError({ message: "raw provider failure" }), {
    code: "MULTIPLAYER_REQUEST_FAILED",
    retryable: true,
  });
});

class MemoryStorage implements ReconnectStorage {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
}

test("reconnect storage is versioned, room-scoped, and never authoritative", () => {
  const storage = new MemoryStorage();
  assert.equal(writeMultiplayerReconnectHint({ roomCode: "ABC234", clientSessionId }, storage), true);
  assert.equal(writeMultiplayerReconnectHint({ roomCode: "JKM567", clientSessionId: `${clientSessionId}-other` }, storage), true);
  assert.equal(readMultiplayerReconnectHint("ABC234", storage)?.clientSessionId, clientSessionId);
  assert.equal(readMultiplayerReconnectHint("JKM567", storage)?.clientSessionId, `${clientSessionId}-other`);

  const persisted = JSON.parse(storage.getItem(MULTIPLAYER_RECONNECT_STORAGE_KEY) ?? "null") as Record<string, unknown>;
  assert.deepEqual(Object.keys(persisted).sort(), ["rooms", "version"]);
  const serialized = JSON.stringify(persisted);
  for (const forbidden of ["playerId", "players", "hostPlayerId", "status", "phase", "scores", "questions", "answers", "authUserId"]) {
    assert.equal(serialized.includes(`\"${forbidden}\"`), false);
  }

  clearMultiplayerReconnectHint("ABC234", storage);
  assert.equal(readMultiplayerReconnectHint("ABC234", storage), null);
  assert.equal(readMultiplayerReconnectHint("JKM567", storage)?.clientSessionId, `${clientSessionId}-other`);
});

test("malformed or mismatched reconnect storage is rejected and cleared", () => {
  const storage = new MemoryStorage();
  storage.setItem(MULTIPLAYER_RECONNECT_STORAGE_KEY, "{bad-json");
  assert.equal(readMultiplayerReconnectHint("ABC234", storage), null);
  assert.equal(storage.getItem(MULTIPLAYER_RECONNECT_STORAGE_KEY), null);

  storage.setItem(MULTIPLAYER_RECONNECT_STORAGE_KEY, JSON.stringify({
    version: 1,
    rooms: { ABC234: { roomCode: "JKM567", clientSessionId } },
  }));
  assert.equal(readMultiplayerReconnectHint("ABC234", storage), null);
  assert.equal(storage.getItem(MULTIPLAYER_RECONNECT_STORAGE_KEY), null);
});

test("reconnect storage rejects version mismatches and tolerates unavailable browser storage", () => {
  const storage = new MemoryStorage();
  storage.setItem(MULTIPLAYER_RECONNECT_STORAGE_KEY, JSON.stringify({ version: 2, rooms: {} }));
  assert.equal(readMultiplayerReconnectHint("ABC234", storage), null);
  assert.equal(storage.getItem(MULTIPLAYER_RECONNECT_STORAGE_KEY), null);
  assert.equal(readMultiplayerReconnectHint("ABC234", null), null);
  assert.equal(writeMultiplayerReconnectHint({ roomCode: "ABC234", clientSessionId }, null), false);
  assert.equal(getBrowserReconnectStorage(), null);
});

test("submission gate prevents synchronous duplicates and always releases", async () => {
  const gate = createSubmissionGate();
  let operations = 0;
  let release: (() => void) | undefined;
  const pending = gate.run(async () => {
    operations += 1;
    await new Promise<void>((resolve) => { release = resolve; });
    return "done";
  });
  const duplicate = await gate.run(async () => {
    operations += 1;
    return "duplicate";
  });
  assert.deepEqual(duplicate, { started: false });
  assert.equal(operations, 1);
  release?.();
  assert.deepEqual(await pending, { started: true, value: "done" });
  assert.equal(gate.isActive(), false);

  await assert.rejects(gate.run(async () => { throw new Error("expected test failure"); }));
  assert.equal(gate.isActive(), false);
  assert.deepEqual(await gate.run(async () => "retry"), { started: true, value: "retry" });
});

test("current-player and host reconciliation never uses order or nickname", () => {
  const nonHostSession: RoomLifecycleSessionResponse = {
    ...session,
    actor: { ...session.actor, playerId: otherPlayerId, isHost: false },
    room: {
      ...session.room,
      players: [
        { ...session.room.players[0], id: otherPlayerId, nickname: "Host" },
        session.room.players[0],
      ],
    },
  };
  const nonHostLobby: LobbyStateRpcResponse = {
    room: {
      ...lobby.room,
      players: [
        { ...lobby.room.players[0], id: otherPlayerId, nickname: "Host" },
        lobby.room.players[0],
      ],
    },
  };
  const reconciled = reconcileLobbySession(nonHostSession, nonHostLobby);
  assert.equal(reconciled.ok && reconciled.data.currentPlayerId, otherPlayerId);
  assert.equal(reconciled.ok && reconciled.data.isHost, false);
  assert.equal(lobbyPlayerRole(otherPlayerId, otherPlayerId, hostPlayerId), "current");
  assert.equal(lobbyPlayerRole(hostPlayerId, otherPlayerId, hostPlayerId), "host");
  assert.equal(lobbyPlayerRole(hostPlayerId, hostPlayerId, hostPlayerId), "host-current");
  assert.equal(reconcileLobbySession(session, { room: { ...lobby.room, players: [] } }).ok, false);
});

test("participant session requires nullable pausedRemainingMs from SQL", () => {
  const missingPaused: Partial<RoomLifecycleSessionResponse["room"]> = { ...session.room };
  delete missingPaused.pausedRemainingMs;
  const { adapter: nullAdapter } = fakeAdapter(() => ({
    data: { ...session, room: missingPaused },
    error: null,
  }));
  const { adapter: nullableAdapter } = fakeAdapter(() => ({ data: session, error: null }));
  return Promise.all([
    createMultiplayerRoomClient(nullAdapter).reconnectPlayer({ roomCode: "ABC234", clientSessionId }),
    createMultiplayerRoomClient(nullableAdapter).reconnectPlayer({ roomCode: "ABC234", clientSessionId }),
  ]).then(([missing, nullable]) => {
    assert.equal(missing.ok, false);
    if (!missing.ok) assert.equal(missing.error.code, "MULTIPLAYER_MALFORMED_RESPONSE");
    assert.equal(nullable.ok, true);
  });
});

test("unexpected thrown transport failures are sanitized", async () => {
  const adapter: MultiplayerRpcAdapter = {
    async getAuthenticatedUserId() {
      return { userId: authUserId, error: null };
    },
    async rpc() {
      throw new Error("private transport detail");
    },
  };
  const result = await createMultiplayerRoomClient(adapter).lookupRoom("ABC234");
  assert.deepEqual(result, {
    ok: false,
    error: { code: "MULTIPLAYER_NETWORK_ERROR", retryable: true },
  });
});

test("strict-mode equivalent restoration calls share one in-flight request", async () => {
  let reconnectCalls = 0;
  let lobbyCalls = 0;
  const { adapter } = fakeAdapter(asyncResponse);
  const client = createMultiplayerRoomClient(adapter);
  function asyncResponse(name: string) {
    if (name === "roomroast_reconnect_player") reconnectCalls += 1;
    if (name === "roomroast_get_lobby_state") lobbyCalls += 1;
    return { data: name === "roomroast_get_lobby_state" ? lobby : session, error: null };
  }
  const input = { roomCode: "ABC234", clientSessionId, authenticatedUserId: authUserId };
  const [first, second] = await Promise.all([
    restoreMultiplayerLobby(input, client),
    restoreMultiplayerLobby(input, client),
  ]);
  assert.equal(first.ok, true);
  assert.deepEqual(second, first);
  assert.equal(reconnectCalls, 1);
  assert.equal(lobbyCalls, 1);
});

test("production UI is isolated from legacy room authority and raw RPC usage", () => {
  const hostSource = readFileSync("app/host/page.tsx", "utf8");
  const joinSource = readFileSync("app/join/page.tsx", "utf8");
  const routeSource = readFileSync("app/room/[code]/page.tsx", "utf8");
  const lobbySource = readFileSync("components/multiplayer-lobby.tsx", "utf8");
  const clientSource = readFileSync("lib/multiplayer/room-client.ts", "utf8");
  const browserClientSource = readFileSync("lib/multiplayer/browser-room-client.ts", "utf8");

  assert.doesNotMatch(hostSource, /import\s*\{[^}]*\bcreateRoom\b[^}]*\}\s*from\s*["']@\/lib\/storage["']/);
  assert.doesNotMatch(hostSource, /\?host=1/);
  assert.match(hostSource, /createDemoRoom\(settings\)/);
  assert.match(hostSource, /multiplayerRoomClient\.createRoom\(buildCreateRoomRpcInput/);
  assert.match(hostSource, /settings: \{ \.\.\.settings, botOption: 0 \}/);
  assert.match(hostSource, /\?demo=1/);
  assert.doesNotMatch(joinSource, /\bgetRoom\s*\(/);
  assert.match(joinSource, /cleanCode === LANDING_DEMO_CODE[\s\S]+joinRoom\(cleanCode/);
  assert.match(joinSource, /multiplayerRoomClient\.lookupRoom/);
  assert.match(joinSource, /multiplayerRoomClient\.joinRoom/);
  assert.doesNotMatch(joinSource, /joinTimerRef/);
  assert.match(routeSource, /transport === "local-demo"[\s\S]+RoomGame[\s\S]+MultiplayerLobby/);
  assert.doesNotMatch(lobbySource, /getRoom|subscribeRoom|updateRoom|BroadcastChannel/);
  assert.match(lobbySource, /lobbyPlayerRole\(player\.id, currentPlayerId, room\.hostPlayerId\)/);
  assert.doesNotMatch(lobbySource, /nickname\s*===|players\[0\]/);
  assert.match(clientSource, /parseRoomLifecycleSessionResponse/);
  assert.match(clientSource, /parseLookupRoomRpcResponse/);
  assert.match(clientSource, /parseLobbyStateRpcResponse/);
  assert.doesNotMatch(clientSource, /service_role|SUPABASE_SERVICE_ROLE/i);
  assert.doesNotMatch(browserClientSource, /service_role|SUPABASE_SERVICE_ROLE/i);

  const productionUiSources = [hostSource, joinSource, lobbySource].join("\n");
  const productionSources = [productionUiSources, clientSource, browserClientSource].join("\n");
  assert.doesNotMatch(productionSources, /from\(["']roomroast_(?:rooms|players|room_identities|player_identities)["']\)/);
  assert.doesNotMatch(productionUiSources, /\.rpc\(/);
  assert.equal((clientSource.match(/adapter\.rpc\(/g) ?? []).length, 1);
  assert.equal((browserClientSource.match(/client\.rpc\(/g) ?? []).length, 1);
});

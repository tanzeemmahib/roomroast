import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  applyStartGameResponse,
  authoritativeStartInput,
  createMultiplayerRoomClient,
  LEAVE_ROOM_INTENTIONAL_ERRORS,
  leaveResponseMatchesCurrentPlayer,
  leaveRoomErrorMessage,
  refreshMultiplayerLobby,
  START_GAME_INTENTIONAL_ERRORS,
  startGameErrorMessage,
  UPDATE_CONNECTION_INTENTIONAL_ERRORS,
  type MultiplayerRpcAdapter,
  type RestoredLobby,
} from "../lib/multiplayer/room-client";
import { createLatestRequestGuard, createSubmissionGate } from "../lib/multiplayer/submission-gate";
import type {
  LobbyStateRpcResponse,
  RoomConnectionState,
  RoomLifecycleSessionResponse,
  RoomLifecycleRpcErrorCode,
  StartGameRpcResponse,
} from "../lib/multiplayer/rpc-types";
import type { RoomSettings } from "../lib/types";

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
    quizId: settings.quizId,
    quizTitle: "Everything Test",
    phase: "lobby",
    settings,
    players: [
      {
        id: hostPlayerId,
        nickname: "Nova",
        avatarId: "blaze",
        bot: false,
        ready: true,
        score: 0,
        streak: 0,
        bestStreak: 0,
        correctCount: 0,
        totalResponseMs: 0,
        lastGain: 0,
        lastMessage: "Ready.",
        joinedAt: 1_700_000_000_000,
      },
      {
        id: otherPlayerId,
        nickname: "Host",
        avatarId: "brain",
        bot: false,
        ready: true,
        score: 0,
        streak: 0,
        bestStreak: 0,
        correctCount: 0,
        totalResponseMs: 0,
        lastGain: 0,
        lastMessage: "Ready.",
        joinedAt: 1_700_000_000_100,
      },
    ],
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
    players: [
      {
        id: otherPlayerId,
        nickname: "Host",
        avatarId: "brain",
        connectionState: "connected",
        lastSeenAt: "2026-07-13T12:00:01+00:00",
      },
      {
        id: hostPlayerId,
        nickname: "Nova",
        avatarId: "blaze",
        connectionState: "connected",
        lastSeenAt: "2026-07-13T12:00:00+00:00",
      },
    ],
  },
};

const restored: RestoredLobby = {
  session,
  lobby,
  currentPlayerId: hostPlayerId,
  isHost: true,
};

const startedResponse: StartGameRpcResponse = {
  room: {
    code: "ABC234",
    status: "in_progress",
    phase: "question",
    quizTitle: "Everything Test",
    currentQuestion: 0,
    totalQuestions: 2,
    roundId: "6f9642f3-d6af-4cdd-a3e8-c9ab55a04015",
    questionStartedAt: 1_700_000_000_500,
    answerDeadline: 1_700_000_015_500,
    roundResolvedAt: null,
    serverNow: 1_700_000_000_500,
    answerCount: 0,
    eligiblePlayerCount: 2,
    hostPlayerId,
    currentPlayerId: hostPlayerId,
    currentPlayerEligible: true,
    isHost: true,
    canAdvance: false,
    players: [
      {
        id: hostPlayerId,
        nickname: "Nova",
        avatarId: "blaze",
        connectionState: "connected",
        score: 0,
        streak: 0,
        bestStreak: 0,
        correctCount: 0,
        totalResponseMs: 0,
        lastGain: 0,
        lastMessage: "Ready.",
        joinedAt: 1_700_000_000_000,
      },
      {
        id: otherPlayerId,
        nickname: "Host",
        avatarId: "brain",
        connectionState: "connected",
        score: 0,
        streak: 0,
        bestStreak: 0,
        correctCount: 0,
        totalResponseMs: 0,
        lastGain: 0,
        lastMessage: "Ready.",
        joinedAt: 1_700_000_000_100,
      },
    ],
    currentQuestionData: {
      questionIndex: 0,
      prompt: "Question?",
      choices: ["A", "B", "C", "D"],
      timeLimit: 15,
      media: null,
    },
    myAnswer: null,
    revealedAnswer: null,
  },
};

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

test("start, leave, and connection controls use exact secure RPC names and arguments", async () => {
  const { adapter, calls } = fakeAdapter((name) => ({
    data: name === "roomroast_start_game"
      ? startedResponse
      : name === "roomroast_leave_room"
        ? {
            roomCode: "ABC234",
            playerId: hostPlayerId,
            leftAt: 1_700_000_000_600,
            connectionState: "disconnected",
            roomStatus: "closed",
            host: true,
            activePlayerCount: 0,
          }
        : {
            roomCode: "ABC234",
            roomStatus: "open",
            host: true,
            player: {
              id: hostPlayerId,
              nickname: "Nova",
              avatarId: "blaze",
              connectionState: "disconnected",
              lastSeenAt: 1_700_000_000_700,
            },
          },
    error: null,
  }));
  const client = createMultiplayerRoomClient(adapter);

  assert.equal((await client.startGame({ roomCode: "ab-c234", expectedPhase: "lobby" })).ok, true);
  assert.equal((await client.leaveRoom({ roomCode: "ABC234" })).ok, true);
  assert.equal((await client.updateConnection({ roomCode: "ABC234", connectionState: "disconnected" })).ok, true);
  assert.deepEqual(calls, [
    {
      name: "roomroast_start_game",
      args: { p_room_code: "ABC234", p_expected_phase: "lobby" },
    },
    {
      name: "roomroast_leave_room",
      args: { p_room_code: "ABC234" },
    },
    {
      name: "roomroast_update_connection",
      args: { p_room_code: "ABC234", p_connection_state: "disconnected" },
    },
  ]);
  assert.equal("p_player_id" in calls[1].args, false);
  assert.equal("p_host_id" in calls[0].args, false);
});

test("lifecycle control responses are validated against the request", async () => {
  const { adapter } = fakeAdapter(() => ({ data: { unexpected: true }, error: null }));
  const client = createMultiplayerRoomClient(adapter);
  for (const result of [
    await client.startGame({ roomCode: "ABC234", expectedPhase: "lobby" }),
    await client.leaveRoom({ roomCode: "ABC234" }),
    await client.updateConnection({ roomCode: "ABC234", connectionState: "connected" }),
  ]) {
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.error.code, "MULTIPLAYER_MALFORMED_RESPONSE");
  }

  const invalidState = await client.updateConnection({
    roomCode: "ABC234",
    connectionState: "away" as RoomConnectionState,
  });
  assert.deepEqual(invalidState, {
    ok: false,
    error: { code: "MULTIPLAYER_INVALID_REQUEST", retryable: false },
  });
});

test("only the authoritative host receives a start input", () => {
  assert.deepEqual(authoritativeStartInput(restored), { roomCode: "ABC234", expectedPhase: "lobby" });
  assert.equal(authoritativeStartInput({ ...restored, currentPlayerId: otherPlayerId, isHost: true }), null);
  assert.equal(authoritativeStartInput({
    ...restored,
    lobby: { room: { ...lobby.room, hostPlayerId: otherPlayerId } },
  }), null);
  assert.equal(authoritativeStartInput({
    ...restored,
    lobby: { room: { ...lobby.room, status: "in_progress" } },
  }), null);
  assert.equal(authoritativeStartInput({
    ...restored,
    lobby: { room: { ...lobby.room, players: [lobby.room.players[1]] } },
  }), null);
});

test("validated start state switches the production room to the secure game handoff", () => {
  const applied = applyStartGameResponse(restored, startedResponse);
  assert.equal(applied.ok, true);
  if (!applied.ok) return;
  assert.equal(applied.data.lobby.room.status, "in_progress");
  assert.equal(applied.data.lobby.room.phase, "question");
  assert.deepEqual(applied.data.lobby.room.players, lobby.room.players);
  assert.strictEqual(applied.data.session, session);
  assert.equal(applied.data.session.room.currentQuestionData, null);
  assert.equal(applied.data.session.room.questionStartedAt, null);
  assert.equal(applied.data.session.room.answerCount, 0);
});

test("authoritative refresh reconciles the current participant after start", async () => {
  const startedLobby: LobbyStateRpcResponse = {
    room: { ...lobby.room, status: "in_progress", phase: "question" },
  };
  const { adapter, calls } = fakeAdapter(() => ({ data: startedLobby, error: null }));
  const result = await refreshMultiplayerLobby(restored, createMultiplayerRoomClient(adapter));
  assert.equal(result.ok && result.data.lobby.room.status, "in_progress");
  assert.deepEqual(calls, [{ name: "roomroast_get_lobby_state", args: { p_room_code: "ABC234" } }]);
});

test("leave confirmation must match the authoritative current player", () => {
  const response = {
    roomCode: "ABC234",
    playerId: hostPlayerId,
    leftAt: 1_700_000_000_600,
    connectionState: "disconnected" as const,
    roomStatus: "closed" as const,
    host: true,
    activePlayerCount: 0,
  };
  assert.equal(leaveResponseMatchesCurrentPlayer(restored, response), true);
  assert.equal(leaveResponseMatchesCurrentPlayer(restored, { ...response, playerId: otherPlayerId }), false);
});

test("mutation and refresh guards block duplicates and stale results", async () => {
  const gate = createSubmissionGate();
  let release: (() => void) | undefined;
  const first = gate.run(async () => new Promise<string>((resolve) => { release = () => resolve("done"); }));
  assert.deepEqual(await gate.run(async () => "duplicate"), { started: false });
  release?.();
  assert.deepEqual(await first, { started: true, value: "done" });
  await assert.rejects(gate.run(async () => { throw new Error("expected"); }));
  assert.equal(gate.isActive(), false);

  const requests = createLatestRequestGuard();
  const oldRequest = requests.begin();
  const latestRequest = requests.begin();
  assert.equal(requests.isCurrent(oldRequest), false);
  assert.equal(requests.isCurrent(latestRequest), true);
  requests.invalidate();
  assert.equal(requests.isCurrent(latestRequest), false);
});

test("all intentional lifecycle control errors have sanitized messages", () => {
  const expectedStart: RoomLifecycleRpcErrorCode[] = [
    "ROOMROAST_AUTH_REQUIRED",
    "ROOMROAST_INVALID_START_REQUEST",
    "ROOMROAST_ROOM_UNAVAILABLE",
    "ROOMROAST_NOT_A_MEMBER",
    "ROOMROAST_NOT_HOST",
    "ROOMROAST_ROOM_CLOSED",
    "ROOMROAST_ROOM_STARTED",
    "ROOMROAST_NOT_ENOUGH_PLAYERS",
    "ROOMROAST_INTERNAL_ERROR",
  ];
  const expectedLeave: RoomLifecycleRpcErrorCode[] = [
    "ROOMROAST_AUTH_REQUIRED",
    "ROOMROAST_INVALID_LEAVE_REQUEST",
    "ROOMROAST_ROOM_UNAVAILABLE",
    "ROOMROAST_NOT_A_MEMBER",
    "ROOMROAST_HOST_CANNOT_LEAVE",
    "ROOMROAST_INTERNAL_ERROR",
  ];
  const expectedPresence: RoomLifecycleRpcErrorCode[] = [
    "ROOMROAST_AUTH_REQUIRED",
    "ROOMROAST_INVALID_CONNECTION_REQUEST",
    "ROOMROAST_ROOM_UNAVAILABLE",
    "ROOMROAST_NOT_A_MEMBER",
    "ROOMROAST_INTERNAL_ERROR",
  ];
  assert.deepEqual([...START_GAME_INTENTIONAL_ERRORS], expectedStart);
  assert.deepEqual([...LEAVE_ROOM_INTENTIONAL_ERRORS], expectedLeave);
  assert.deepEqual([...UPDATE_CONNECTION_INTENTIONAL_ERRORS], expectedPresence);
  for (const code of expectedStart) {
    assert.doesNotMatch(startGameErrorMessage({ code, retryable: false }), /postgres|supabase|relation|sql/i);
  }
  for (const code of expectedLeave) {
    assert.doesNotMatch(leaveRoomErrorMessage({ code, retryable: false }), /postgres|supabase|relation|sql/i);
  }
});

test("production lobby controls remain isolated from demo, local authority, and unload leave", () => {
  const lobbySource = readFileSync("components/multiplayer-lobby.tsx", "utf8");
  const clientSource = readFileSync("lib/multiplayer/room-client.ts", "utf8");
  const browserSource = readFileSync("lib/multiplayer/browser-room-client.ts", "utf8");
  const routeSource = readFileSync("app/room/[code]/page.tsx", "utf8");

  assert.match(lobbySource, /authoritativeStartInput\(loadState\.data\)/);
  assert.match(lobbySource, /multiplayerRoomClient\.startGame\(input\)/);
  assert.match(lobbySource, /multiplayerRoomClient\.leaveRoom\(\{ roomCode: current\.lobby\.room\.code \}\)/);
  assert.match(lobbySource, /clearMultiplayerReconnectHint[\s\S]+router\.push\("\/join"\)/);
  assert.match(lobbySource, /multiplayerRoomClient\.updateConnection/);
  assert.match(lobbySource, /refreshAuthoritativeLobby/);
  assert.doesNotMatch(lobbySource, /beforeunload|pagehide|visibilitychange|sendBeacon|keepalive/);
  assert.doesNotMatch(lobbySource, /getRoom|saveRoom|updateRoom|subscribeRoom|BroadcastChannel|@\/lib\/storage/);
  assert.doesNotMatch(lobbySource, /RoomGame|questionStartedAt|currentQuestionData|score\s*=|setInterval/);
  assert.doesNotMatch(lobbySource, /playerId:\s*currentPlayerId|hostPlayerId:\s*currentPlayerId/);
  assert.doesNotMatch(lobbySource, /\.rpc\(/);
  assert.doesNotMatch(clientSource, /service_role|SUPABASE_SERVICE_ROLE/i);
  assert.doesNotMatch(browserSource, /service_role|SUPABASE_SERVICE_ROLE/i);
  assert.equal((browserSource.match(/client\.rpc\(/g) ?? []).length, 1);
  assert.equal((clientSource.match(/adapter\.rpc\(/g) ?? []).length, 1);
  assert.match(routeSource, /transport === "local-demo"[\s\S]+RoomGame[\s\S]+MultiplayerLobby/);

  const productionSources = [lobbySource, clientSource, browserSource].join("\n");
  assert.doesNotMatch(productionSources, /\.from\(["']roomroast_/);
});

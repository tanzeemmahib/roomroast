import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  chooseUniqueRoomCode,
  decideJoin,
  isValidPlayerAvatarId,
  lookupJoinStatus,
  normalizeProductionRoomCode,
  reconnectPlayerIdForAuth,
  validateCreateRoomRpcInput,
} from "../lib/multiplayer/lifecycle-validation";
import {
  roomTransportKindFor,
  type MultiplayerTransport,
} from "../lib/multiplayer/contracts";
import type {
  ParticipantReadableRoom,
  RoomroastPrivateQuestion,
  RoomroastPublicQuestion,
} from "../lib/multiplayer/public-question-types";
import type { CreateRoomRpcInput, RoomLifecycleRpcMap } from "../lib/multiplayer/rpc-types";
import {
  MULTIPLAYER_AUTH_STORAGE_KEY,
  defaultSupabaseAuthStorageKey,
  isMultiplayerSupabaseClientInitialized,
} from "../lib/supabase/multiplayer-client";

const migrationPath = "supabase/migrations/20260712160000_roomroast_multiplayer_foundations.sql";
const lifecycleMigrationPath = "supabase/migrations/20260712190000_roomroast_room_lifecycle_rpcs.sql";
const clientPath = "lib/supabase/multiplayer-client.ts";

test("multiplayer auth is isolated and importing the client is inert", () => {
  const mainStorageKey = defaultSupabaseAuthStorageKey("https://example.supabase.co");
  assert.equal(MULTIPLAYER_AUTH_STORAGE_KEY, "roomroast:multiplayer-auth:v1");
  assert.notEqual(MULTIPLAYER_AUTH_STORAGE_KEY, mainStorageKey);
  assert.equal(isMultiplayerSupabaseClientInitialized(), false);
});

test("multiplayer client never references privileged server credentials", () => {
  const source = readFileSync(clientPath, "utf8");
  assert.equal(source.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
  assert.equal(source.includes("service_role"), false);
  assert.equal(source.includes("hCaptcha secret"), false);
});

test("public question and participant payload types exclude private answer data", () => {
  const publicQuestion: RoomroastPublicQuestion = {
    roomId: "room-1",
    questionIndex: 0,
    prompt: "Safe prompt",
    choices: ["A", "B", "C", "D"],
    timeLimit: 15,
    media: null,
  };

  const invalidPublicQuestion: RoomroastPublicQuestion = {
    ...publicQuestion,
    // @ts-expect-error Answer keys are forbidden in participant-safe question data.
    correctAnswerIndex: 1,
  };

  const privateQuestion: RoomroastPrivateQuestion = {
    roomId: "room-1",
    questionIndex: 0,
    correctAnswerIndex: 1,
    explanation: "Private until reveal",
    scoringMetadata: {},
  };

  type ParticipantHasPrivateQuestion = "privateQuestion" extends keyof ParticipantReadableRoom ? true : false;
  type ParticipantCurrentQuestion = NonNullable<ParticipantReadableRoom["currentQuestionData"]>;
  type CurrentQuestionHasCorrectAnswer = "correctAnswerIndex" extends keyof ParticipantCurrentQuestion ? true : false;
  const participantHasPrivateQuestion: ParticipantHasPrivateQuestion = false;
  const currentQuestionHasCorrectAnswer: CurrentQuestionHasCorrectAnswer = false;

  assert.deepEqual(Object.keys(publicQuestion).sort(), [
    "choices", "media", "prompt", "questionIndex", "roomId", "timeLimit",
  ]);
  assert.equal(participantHasPrivateQuestion, false);
  assert.equal(currentQuestionHasCorrectAnswer, false);
  assert.equal(privateQuestion.correctAnswerIndex, 1);
  void invalidPublicQuestion;
});

test("fixed and explicit demo rooms remain on the local transport", () => {
  assert.equal(roomTransportKindFor({ code: "RR-482" }), "local-demo");
  assert.equal(roomTransportKindFor({ code: "ABC123", explicitlyLocalDemo: true }), "local-demo");
  assert.equal(roomTransportKindFor({ code: "ABC123" }), "supabase");
});

test("production room codes normalize and collision retries are deterministic", () => {
  assert.equal(normalizeProductionRoomCode(" ab-c 12 3 "), "ABC123");
  assert.equal(normalizeProductionRoomCode("ab!123"), "AB!123");
  const candidates = ["ABC123", "ABC123", "JKM234"];
  const selected = chooseUniqueRoomCode(
    () => candidates.shift() ?? "",
    (code) => code === "ABC123",
  );
  assert.equal(selected, "JKM234");
  assert.equal(chooseUniqueRoomCode(() => "ABC123", () => true, 2), null);
});

function validCreateInput(): CreateRoomRpcInput {
  return {
    requestId: "d27bcb73-0df4-43b9-b5d6-495edebf4244",
    hostClientSessionId: "host_session_123",
    quizId: "general-knowledge",
    quizTitle: "The Everything Test",
    settings: {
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
    },
    publicQuestions: [{
      questionIndex: 0,
      prompt: "Question without its answer key",
      choices: ["A", "B", "C", "D"],
      timeLimit: 15,
      media: null,
    }],
    privateQuestions: [{
      questionIndex: 0,
      correctAnswerIndex: 2,
      explanation: "Private until reveal",
      scoringMetadata: {},
    }],
  };
}

test("room creation fixtures reject malformed or mismatched quiz snapshots", () => {
  const valid = validCreateInput();
  assert.equal(validateCreateRoomRpcInput(valid), true);
  assert.equal(validateCreateRoomRpcInput({ ...valid, publicQuestions: [] }), false);
  assert.equal(validateCreateRoomRpcInput({
    ...valid,
    privateQuestions: [{ ...valid.privateQuestions[0], questionIndex: 1 }],
  }), false);
  assert.equal(validateCreateRoomRpcInput({
    ...valid,
    publicQuestions: [{ ...valid.publicQuestions[0], choices: ["A", "", "C", "D"] }],
  }), false);
  assert.equal(validateCreateRoomRpcInput({
    ...valid,
    publicQuestions: [{
      ...valid.publicQuestions[0],
      media: { kind: "image", url: "https://example.test/image.png", correctIndex: 2 } as never,
    }],
  }), false);
});

test("join decisions enforce auth, idempotent membership, nickname, and capacity", () => {
  const base = {
    authUserId: "auth-1",
    existingMembership: null,
    nickname: "Nova",
    activeNicknames: ["Mina"],
    activePlayerCount: 2,
    maxPlayers: 8,
    roomStatus: "open" as const,
    roomPhase: "lobby",
    allowLateJoin: true,
  };
  assert.deepEqual(decideJoin(base), { kind: "join" });
  assert.deepEqual(decideJoin({ ...base, authUserId: null }), { kind: "reject", reason: "auth" });
  assert.deepEqual(decideJoin({
    ...base,
    existingMembership: { playerId: "player-1", permanentlyDeparted: false },
  }), { kind: "reconnect", playerId: "player-1" });
  assert.deepEqual(decideJoin({ ...base, activeNicknames: ["nova"] }), { kind: "reject", reason: "nickname" });
  assert.deepEqual(decideJoin({ ...base, activePlayerCount: 8 }), { kind: "reject", reason: "full" });
  assert.deepEqual(decideJoin({ ...base, roomPhase: "question", allowLateJoin: false }), { kind: "reject", reason: "started" });
});

test("permanently departed memberships rejoin only through current room rules", () => {
  const departed = {
    authUserId: "auth-1",
    existingMembership: { playerId: "player-1", permanentlyDeparted: true },
    nickname: "Nova",
    activeNicknames: ["Mina"],
    activePlayerCount: 2,
    maxPlayers: 8,
    roomStatus: "open" as const,
    roomPhase: "lobby",
    allowLateJoin: true,
  };

  assert.deepEqual(decideJoin(departed), { kind: "rejoin", playerId: "player-1" });
  assert.deepEqual(decideJoin({ ...departed, activePlayerCount: 8 }), { kind: "reject", reason: "full" });
  assert.deepEqual(decideJoin({ ...departed, roomStatus: "closed" }), { kind: "reject", reason: "closed" });
  assert.deepEqual(decideJoin({ ...departed, roomPhase: "final" }), { kind: "reject", reason: "closed" });
  assert.deepEqual(decideJoin({ ...departed, roomPhase: "question", allowLateJoin: false }), {
    kind: "reject",
    reason: "started",
  });
  assert.deepEqual(decideJoin({ ...departed, roomPhase: "question", allowLateJoin: true }), {
    kind: "rejoin",
    playerId: "player-1",
  });
});

test("room lookup exposes one consistent authoritative join status", () => {
  const base = {
    roomStatus: "open" as const,
    roomPhase: "lobby",
    allowLateJoin: false,
    activePlayerCount: 2,
    maxPlayers: 8,
  };

  assert.equal(lookupJoinStatus(base), "joinable");
  assert.equal(lookupJoinStatus({ ...base, activePlayerCount: 8 }), "full");
  assert.equal(lookupJoinStatus({ ...base, roomStatus: "closed" }), "closed");
  assert.equal(lookupJoinStatus({ ...base, roomPhase: "question" }), "started");
  assert.equal(lookupJoinStatus({ ...base, roomPhase: "question", allowLateJoin: true }), "joinable");
});

test("avatar validation rejects null and accepts only the lifecycle allowlist", () => {
  assert.equal(isValidPlayerAvatarId(null), false);
  assert.equal(isValidPlayerAvatarId("unknown"), false);
  assert.equal(isValidPlayerAvatarId("blaze"), true);
});

test("reconnection resolves only by the authenticated identity", () => {
  const memberships = [
    { authUserId: "auth-1", playerId: "player-1" },
    { authUserId: "auth-2", playerId: "player-2" },
  ];
  assert.equal(reconnectPlayerIdForAuth("auth-2", memberships), "player-2");
  assert.equal(reconnectPlayerIdForAuth("auth-3", memberships), null);
  assert.equal(reconnectPlayerIdForAuth(null, memberships), null);
});

test("multiplayer transport contract compiles under strict TypeScript", () => {
  const operationNames: ReadonlyArray<keyof MultiplayerTransport> = [
    "createRoom",
    "lookupRoom",
    "joinRoom",
    "reconnectPlayer",
    "subscribeToRoom",
    "startGame",
    "submitAnswer",
    "finalizeRound",
    "advancePhase",
    "sendReaction",
    "subscribeToReactions",
    "leaveRoom",
    "updateConnectionState",
  ];
  assert.equal(operationNames.length, 13);
});

test("create, join, and reconnect RPC response types cannot carry private answers", () => {
  type CreateReveal = RoomLifecycleRpcMap["roomroast_create_room"]["Returns"]["room"]["revealedAnswer"];
  type JoinReveal = RoomLifecycleRpcMap["roomroast_join_room"]["Returns"]["room"]["revealedAnswer"];
  type ReconnectResult = NonNullable<RoomLifecycleRpcMap["roomroast_reconnect_player"]["Returns"]>;
  type ReconnectReveal = ReconnectResult["room"]["revealedAnswer"];
  const createReveal: CreateReveal = null;
  const joinReveal: JoinReveal = null;
  const reconnectReveal: ReconnectReveal = null;
  assert.equal(createReveal, null);
  assert.equal(joinReveal, null);
  assert.equal(reconnectReveal, null);
});

test("migration is additive, isolated, and keeps private data out of Realtime", () => {
  const sql = readFileSync(migrationPath, "utf8");
  for (const table of [
    "roomroast_rooms",
    "roomroast_room_identities",
    "roomroast_players",
    "roomroast_player_identities",
    "roomroast_public_questions",
    "roomroast_private_questions",
    "roomroast_answers",
    "roomroast_reactions",
  ]) {
    assert.match(sql, new RegExp(`create table public\\.${table}\\b`, "i"));
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`, "i"));
  }

  assert.doesNotMatch(sql, /\b(?:drop|truncate|cascade)\b/i);
  assert.doesNotMatch(sql, /force row level security/i);
  assert.doesNotMatch(sql, /alter table public\.(?:rooms|players|answers|votes)\b/i);
  assert.doesNotMatch(sql, /grant select on table public\.roomroast_private_questions/i);
  assert.doesNotMatch(sql, /add table public\.roomroast_private_questions/i);
  assert.doesNotMatch(sql, /add table public\.roomroast_public_questions/i);
  assert.doesNotMatch(sql, /add table public\.roomroast_answers/i);
  assert.doesNotMatch(sql, /add table public\.roomroast_(?:room|player)_identities/i);
  assert.doesNotMatch(sql, /grant select on table public\.roomroast_(?:room|player)_identities/i);
  assert.doesNotMatch(sql, /create policy [^;]+ on public\.roomroast_(?:room|player)_identities/i);
  assert.equal(
    sql.match(/foreign key \(room_id, player_id\)\s+references public\.roomroast_players\(room_id, id\)/gi)?.length,
    3,
  );
  assert.match(sql, /room\.phase = 'reveal'/i);
  assert.match(sql, /revoke all on function public\.roomroast_get_revealed_question/i);
});

test("room lifecycle RPC SQL is scoped, atomic, and participant-safe", () => {
  const foundationSql = readFileSync(migrationPath, "utf8");
  const sql = readFileSync(lifecycleMigrationPath, "utf8");

  for (const functionName of [
    "roomroast_create_room",
    "roomroast_lookup_room",
    "roomroast_join_room",
    "roomroast_reconnect_player",
  ]) {
    assert.match(sql, new RegExp(`create function public\\.${functionName}\\b`, "i"));
    assert.match(sql, new RegExp(`revoke all on function public\\.${functionName}[^;]+from public`, "i"));
  }

  assert.doesNotMatch(sql, /\b(?:drop|truncate|cascade)\b/i);
  assert.doesNotMatch(sql, /(?:insert into|update|delete from|alter table|grant .* on table|revoke .* on table)\s+public\.(?:rooms|players|answers|votes)\b/i);
  assert.match(sql, /set search_path = pg_catalog/gi);
  assert.match(sql, /if v_auth_user_id is null/gi);
  assert.match(sql, /for update/gi);
  assert.match(sql, /exception when unique_violation/i);
  assert.match(foundationSql, /unique \(host_auth_user_id, create_request_id\)/i);
  assert.match(foundationSql, /unique \(room_id, auth_user_id\)/i);
  assert.match(foundationSql, /unique \(room_id, client_session_id\)/i);
  assert.match(foundationSql, /on public\.roomroast_players\(room_id, lower\(btrim\(display_name\)\)\)/i);
  assert.doesNotMatch(
    foundationSql.match(/create table public\.roomroast_rooms \([\s\S]+?\n\);/i)?.[0] ?? "",
    /host_auth_user_id|create_request_id|host_client_session_id/i,
  );
  assert.doesNotMatch(
    foundationSql.match(/create table public\.roomroast_players \([\s\S]+?\n\);/i)?.[0] ?? "",
    /auth_user_id|client_session_id/i,
  );
  assert.match(sql, /and player\.left_at is null[\s\S]+for update;/i);
  assert.match(sql, /p_avatar_id is null[\s\S]+ROOMROAST_INVALID_JOIN_REQUEST/i);
  assert.match(sql, /v_joinable := v_join_status = 'joinable'/i);
  assert.doesNotMatch(sql, /select[\s\S]+from public\.roomroast_private_questions/i);
  assert.match(sql, /'revealedAnswer', null/i);
  assert.doesNotMatch(sql, /grant execute on function public\.roomroast_build_participant_session/i);
  assert.match(sql, /grant execute on function public\.roomroast_lookup_room\(text\) to authenticated/i);
  assert.match(sql, /grant execute on function public\.roomroast_create_room[^;]+to authenticated/i);
});

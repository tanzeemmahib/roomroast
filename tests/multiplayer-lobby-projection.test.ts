import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { parseLobbyStateRpcResponse } from "../lib/multiplayer/lifecycle-validation";
import type { RoomLifecycleRpcErrorCode, RoomLifecycleRpcMap } from "../lib/multiplayer/rpc-types";

const migrationPath = "supabase/migrations/20260713150000_roomroast_lobby_projection.sql";
const sql = readFileSync(migrationPath, "utf8");
const functionMatch = sql.match(
  /create function public\.roomroast_get_lobby_state\(p_room_code pg_catalog\.text\)[\s\S]+?\n\$\$;/i,
);
assert.ok(functionMatch, "roomroast_get_lobby_state must exist with the exact reviewed signature.");
const functionSql = functionMatch[0];

const validLobbyState: RoomLifecycleRpcMap["roomroast_get_lobby_state"]["Returns"] = {
  room: {
    code: "ABC234",
    status: "open",
    phase: "lobby",
    settings: {
      quizId: "general-knowledge",
      theme: "inferno",
      timePerQuestion: 20,
      maxPlayers: 8,
      mode: "classic",
      roastIntensity: "medium",
      roastGuard: true,
      showCorrectAnswer: "after-all",
      allowLateJoin: false,
      botOption: 0,
    },
    hostPlayerId: "d27bcb73-0df4-43b9-b5d6-495edebf4244",
    players: [
      {
        id: "d27bcb73-0df4-43b9-b5d6-495edebf4244",
        nickname: "Host",
        avatarId: "blaze",
        connectionState: "connected",
        lastSeenAt: "2026-07-13T12:00:00+00:00",
      },
      {
        id: "0175e65a-f9cb-47af-85b1-4c05c57d2c19",
        nickname: "Nova",
        avatarId: null,
        connectionState: "disconnected",
        lastSeenAt: null,
      },
    ],
  },
};

test("lobby projection has the exact read-only signature and narrow grants", () => {
  assert.match(functionSql, /returns pg_catalog\.jsonb/i);
  assert.match(functionSql, /language plpgsql[\s\S]+?stable[\s\S]+?security definer/i);
  assert.match(functionSql, /set search_path = pg_catalog/i);
  assert.doesNotMatch(functionSql, /\b(?:insert\s+into|update|delete\s+from|merge\s+into|truncate|alter\s+table)\b/i);
  assert.match(sql, /revoke all on function public\.roomroast_get_lobby_state\(pg_catalog\.text\) from public;/i);
  assert.match(sql, /revoke all on function public\.roomroast_get_lobby_state\(pg_catalog\.text\) from anon;/i);
  assert.match(sql, /grant execute on function public\.roomroast_get_lobby_state\(pg_catalog\.text\) to authenticated;/i);
  assert.doesNotMatch(sql, /grant execute[\s\S]+? to (?:public|anon);/i);
  assert.doesNotMatch(sql, /grant\s+(?:insert|update|delete|all).*on table/i);
});

test("lobby projection authenticates, validates, and authorizes active membership", () => {
  assert.match(functionSql, /v_auth_user_id pg_catalog\.uuid := auth\.uid\(\)/i);
  assert.match(functionSql, /ROOMROAST_AUTH_REQUIRED/i);
  assert.match(functionSql, /public\.roomroast_normalize_room_code\(p_room_code\)/i);
  assert.match(functionSql, /v_code !~ '\^\[A-HJ-NP-Z2-9\]\{6\}\$'/i);
  assert.match(functionSql, /ROOMROAST_INVALID_CODE/i);
  assert.match(functionSql, /where room\.code = v_code/i);
  assert.match(functionSql, /ROOMROAST_ROOM_NOT_FOUND/i);
  assert.match(functionSql, /if not public\.roomroast_is_room_member\(v_room\.id\)/i);
  assert.match(functionSql, /ROOMROAST_NOT_A_MEMBER/i);
  assert.doesNotMatch(functionSql, /p_(?:player|host|user|session)_id/i);
});

test("host identity is privately resolved to one active public player", () => {
  assert.match(functionSql, /select player\.id into v_host_player_id/i);
  assert.match(functionSql, /from public\.roomroast_room_identities as room_identity/i);
  assert.match(functionSql, /join public\.roomroast_player_identities as player_identity/i);
  assert.match(functionSql, /player_identity\.auth_user_id = room_identity\.host_auth_user_id/i);
  assert.match(functionSql, /join public\.roomroast_players as player/i);
  assert.match(functionSql, /player\.id = player_identity\.player_id/i);
  assert.match(functionSql, /player\.left_at is null/i);
  assert.match(functionSql, /not player\.is_bot/i);
  assert.match(functionSql, /ROOMROAST_HOST_PLAYER_UNAVAILABLE/i);
  assert.doesNotMatch(functionSql, /'authUserId'|'clientSessionId'|'hostAuthUserId'|'createRequestId'/i);
});

test("projection returns active players in deterministic authoritative order", () => {
  assert.match(functionSql, /from public\.roomroast_players as player[\s\S]+?where player\.room_id = v_room\.id[\s\S]+?player\.left_at is null/i);
  assert.match(functionSql, /order by player\.joined_at, player\.id/i);
  const playerObject = functionSql.match(/pg_catalog\.jsonb_agg\(\s*pg_catalog\.jsonb_build_object\(([\s\S]+?)\) order by/i);
  assert.ok(playerObject);
  const playerKeys = [...playerObject[1].matchAll(/^\s*'([a-z][A-Za-z0-9]*)',/gm)]
    .map((match) => match[1]).sort();
  assert.deepEqual(playerKeys, ["avatarId", "connectionState", "id", "lastSeenAt", "nickname"]);

  const returnedObject = functionSql.match(/return pg_catalog\.jsonb_build_object\(([\s\S]+?)\n\s*\);/i);
  assert.ok(returnedObject);
  const returnedKeys = [...returnedObject[1].matchAll(/^\s*'([a-z][A-Za-z0-9]*)',/gm)]
    .map((match) => match[1]).sort();
  assert.deepEqual(returnedKeys, ["code", "hostPlayerId", "phase", "players", "room", "settings", "status"]);
  assert.doesNotMatch(functionSql, /'correctAnswer|'answerKey|'privateQuestion|'authUserId|'clientSessionId/i);
});

test("security-definer references and built-in types are schema-qualified", () => {
  const relationReferences = [...functionSql.matchAll(/^\s*(?:from|join)\s+([a-z_][a-z0-9_.]*)/gim)]
    .map((match) => match[1]);
  assert.ok(relationReferences.length >= 4);
  for (const relation of relationReferences) {
    assert.match(relation, /^(?:public|pg_catalog)\./i, `unqualified relation: ${relation}`);
  }
  assert.doesNotMatch(functionSql, /::(?:text|uuid|boolean|integer|bigint|jsonb)\b/i);
  assert.doesNotMatch(functionSql, /\b(?:p_[a-z_]+|v_[a-z_]+)\s+(?:text|uuid|boolean|integer|bigint|jsonb)\b/i);
  assert.doesNotMatch(functionSql, /(?<!\.)\b(?:jsonb_agg|jsonb_build_object|jsonb_build_array)\s*\(/i);
});

test("runtime validator accepts only the exact participant-safe projection", () => {
  assert.deepEqual(parseLobbyStateRpcResponse(validLobbyState), validLobbyState);
  assert.equal(parseLobbyStateRpcResponse({ ...validLobbyState, authUserId: "private" }), null);
  assert.equal(parseLobbyStateRpcResponse({
    room: { ...validLobbyState.room, hostAuthUserId: "private" },
  }), null);
  assert.equal(parseLobbyStateRpcResponse({
    room: { ...validLobbyState.room, code: "BAD-CODE" },
  }), null);
  assert.equal(parseLobbyStateRpcResponse({
    room: { ...validLobbyState.room, status: "unknown" },
  }), null);
  assert.equal(parseLobbyStateRpcResponse({
    room: { ...validLobbyState.room, phase: "unknown" },
  }), null);
  assert.equal(parseLobbyStateRpcResponse({
    room: {
      ...validLobbyState.room,
      settings: { ...validLobbyState.room.settings, correctAnswerIndex: 1 },
    },
  }), null);
});

test("runtime validator enforces unique players and one matching host", () => {
  assert.equal(parseLobbyStateRpcResponse({
    room: { ...validLobbyState.room, hostPlayerId: "6f9642f3-d6af-4cdd-a3e8-c9ab55a04014" },
  }), null);
  assert.equal(parseLobbyStateRpcResponse({
    room: {
      ...validLobbyState.room,
      players: [validLobbyState.room.players[0], validLobbyState.room.players[0]],
    },
  }), null);
  assert.equal(parseLobbyStateRpcResponse({
    room: {
      ...validLobbyState.room,
      players: [{ ...validLobbyState.room.players[0], connectionState: "offline" }],
    },
  }), null);
  assert.equal(parseLobbyStateRpcResponse({
    room: {
      ...validLobbyState.room,
      players: [{ ...validLobbyState.room.players[0], lastSeenAt: "not-a-timestamp" }],
    },
  }), null);
  assert.equal(parseLobbyStateRpcResponse({
    room: {
      ...validLobbyState.room,
      players: [{ ...validLobbyState.room.players[0], id: "not-a-public-player-id" }],
    },
  }), null);
  assert.equal(parseLobbyStateRpcResponse({
    room: {
      ...validLobbyState.room,
      players: [{ ...validLobbyState.room.players[0], avatarId: "private-avatar" }],
    },
  }), null);
  assert.equal(parseLobbyStateRpcResponse({
    room: {
      ...validLobbyState.room,
      players: [{ ...validLobbyState.room.players[0], authUserId: "private" }],
    },
  }), null);
});

test("projection intentional errors are included in the shared lifecycle union", () => {
  const exposedCodes = [...new Set(
    [...functionSql.matchAll(/message = '(ROOMROAST_[A-Z_]+)'/g)].map((match) => match[1]),
  )].sort();
  const typedCodes: RoomLifecycleRpcErrorCode[] = [
    "ROOMROAST_AUTH_REQUIRED",
    "ROOMROAST_HOST_PLAYER_UNAVAILABLE",
    "ROOMROAST_INTERNAL_ERROR",
    "ROOMROAST_INVALID_CODE",
    "ROOMROAST_NOT_A_MEMBER",
    "ROOMROAST_ROOM_NOT_FOUND",
  ];
  assert.deepEqual(exposedCodes, [...typedCodes].sort());

  const args: RoomLifecycleRpcMap["roomroast_get_lobby_state"]["Args"] = { p_room_code: "ABC234" };
  assert.deepEqual(Object.keys(args), ["p_room_code"]);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  parseLeaveRoomRpcResponse,
  parseStartGameRpcResponse,
  parseUpdateConnectionRpcResponse,
} from "../lib/multiplayer/lifecycle-validation";
import type { RoomLifecycleRpcErrorCode, RoomLifecycleRpcMap } from "../lib/multiplayer/rpc-types";

const migrationPath = "supabase/migrations/20260713120000_roomroast_room_lifecycle_controls.sql";
const sql = readFileSync(migrationPath, "utf8");

function functionSql(name: keyof Pick<
  RoomLifecycleRpcMap,
  "roomroast_start_game" | "roomroast_leave_room" | "roomroast_update_connection"
>) {
  const match = sql.match(new RegExp(`create function public\\.${name}\\b[\\s\\S]+?\\n\\$\\$;`, "i"));
  assert.ok(match, `${name} must exist in the lifecycle-controls migration.`);
  return match[0];
}

function relationReferences(body: string) {
  return [...body.matchAll(/^\s*(?:from|join|update|insert into|delete from)\s+([a-z_][a-z0-9_.]*)/gim)]
    .map((match) => match[1]);
}

function returnedJsonKeySets(body: string) {
  return [...body.matchAll(/return pg_catalog\.jsonb_build_object\([\s\S]+?\n\s*\);/gi)].map((match) =>
    [...match[0].matchAll(/^\s*'([a-z][A-Za-z0-9]*)',/gm)].map((keyMatch) => keyMatch[1]).sort(),
  );
}

test("new lifecycle controls are additive secure RPCs with narrow grants", () => {
  assert.doesNotMatch(sql, /\b(?:drop|truncate|cascade)\b/i);
  assert.doesNotMatch(sql, /^\s*execute\s+(?!on\s+function)/im);
  assert.doesNotMatch(sql, /(?:insert into|update|delete from|alter table|grant .* on table)\s+public\.(?:rooms|players|answers|votes)\b/i);
  assert.doesNotMatch(sql, /grant\s+(?:insert|update|delete|all).*roomroast_(?:rooms|players)/i);

  for (const [name, signature] of [
    ["roomroast_start_game", "pg_catalog.text, pg_catalog.text"],
    ["roomroast_leave_room", "pg_catalog.text"],
    ["roomroast_update_connection", "pg_catalog.text, pg_catalog.text"],
  ] as const) {
    const body = functionSql(name);
    assert.match(body, /security definer/i);
    assert.match(body, /set search_path = pg_catalog/i);
    assert.match(body, /auth\.uid\(\)/i);
    assert.match(body, /ROOMROAST_AUTH_REQUIRED/i);
    assert.ok(relationReferences(body).length > 0);
    for (const relation of relationReferences(body)) {
      assert.match(relation, /^(?:public|pg_catalog)\./i, `${name} has an unqualified relation: ${relation}`);
    }
    assert.match(sql, new RegExp(`revoke all on function public\\.${name}\\(${signature}\\) from public`, "i"));
    assert.match(sql, new RegExp(`revoke all on function public\\.${name}\\(${signature}\\) from anon`, "i"));
    assert.match(sql, new RegExp(`grant execute on function public\\.${name}\\(${signature}\\) to authenticated`, "i"));
  }

  assert.doesNotMatch(sql, /::(?:text|uuid|boolean|integer|bigint|jsonb)\b/i);
  assert.doesNotMatch(sql, /\b(?:p_[a-z_]+|v_[a-z_]+)\s+(?:text|uuid|boolean|integer|bigint|jsonb)\b/i);
  assert.doesNotMatch(sql, /(?<!\.)\b(?:now|count|jsonb_build_object|regexp_replace|lower|btrim|char_length)\s*\(/i);
});

test("start game is host-only, membership-bound, and serialized", () => {
  const start = functionSql("roomroast_start_game");
  const roomLock = start.search(/from public\.roomroast_rooms[\s\S]+?for update;/i);
  const playerLock = start.search(/from public\.roomroast_players[\s\S]+?for update of player;/i);
  assert.ok(roomLock >= 0 && playerLock > roomLock, "start must lock the room before the actor membership");
  assert.match(start, /identity\.auth_user_id = v_auth_user_id[\s\S]+player\.left_at is null/i);
  assert.match(start, /ROOMROAST_NOT_A_MEMBER/i);
  assert.match(start, /identity\.host_auth_user_id = v_auth_user_id/i);
  assert.match(start, /ROOMROAST_NOT_HOST/i);
  assert.match(start, /v_room\.status <> 'open' or v_room\.phase <> p_expected_phase/i);
  assert.match(start, /ROOMROAST_ROOM_STARTED/i);
  assert.match(start, /from public\.roomroast_players[\s\S]+player\.left_at is null[\s\S]+v_active_player_count < 2 or v_ready_player_count <> v_active_player_count/i);
  assert.match(start, /ROOMROAST_NOT_ENOUGH_PLAYERS/i);
  assert.match(start, /set status = 'in_progress'[\s\S]+where id = v_room\.id[\s\S]+and status = 'open'[\s\S]+and phase = p_expected_phase/i);
  assert.doesNotMatch(start, /set\s+(?:[^;]+,\s*)?phase\s*=/i);
  assert.doesNotMatch(start, /question_started_at\s*=/i);
});

test("leave resolves the caller and permanently preserves membership history", () => {
  const leave = functionSql("roomroast_leave_room");
  const roomLock = leave.search(/from public\.roomroast_rooms[\s\S]+?for update;/i);
  const playerLock = leave.search(/from public\.roomroast_players[\s\S]+?for update of player;/i);
  type LeaveArgsHavePlayerId = "p_player_id" extends keyof RoomLifecycleRpcMap["roomroast_leave_room"]["Args"] ? true : false;
  const leaveArgsHavePlayerId: LeaveArgsHavePlayerId = false;

  assert.equal(leaveArgsHavePlayerId, false);
  assert.ok(roomLock >= 0 && playerLock > roomLock, "leave must lock the room before membership");
  assert.match(leave, /identity\.auth_user_id = v_auth_user_id/i);
  assert.match(leave, /if v_player\.left_at is not null then[\s\S]+return pg_catalog\.jsonb_build_object/i);
  assert.match(leave, /v_player\.connection_state <> 'disconnected'[\s\S]+set connection_state = 'disconnected'[\s\S]+left_at is not null/i);
  assert.match(leave, /set connection_state = 'disconnected'[\s\S]+left_at = pg_catalog\.now\(\)/i);
  assert.doesNotMatch(leave, /delete from public\.roomroast_players/i);
  assert.match(leave, /if v_is_host then[\s\S]+v_room\.status <> 'open' or v_room\.phase <> 'lobby'/i);
  assert.match(leave, /v_other_active_count > 0[\s\S]+ROOMROAST_HOST_CANNOT_LEAVE/i);
  assert.match(leave, /set status = 'closed'[\s\S]+host_connection_state = 'disconnected'/i);
});

test("connection updates are identity-scoped and presence-only", () => {
  const connection = functionSql("roomroast_update_connection");
  const roomLock = connection.search(/from public\.roomroast_rooms[\s\S]+?for update;/i);
  const playerLock = connection.search(/from public\.roomroast_players[\s\S]+?for update of player;/i);
  assert.ok(roomLock >= 0 && playerLock > roomLock, "connection updates must lock the room before membership");
  assert.match(connection, /p_connection_state not in \('connected', 'disconnected'\)/i);
  assert.match(connection, /identity\.auth_user_id = v_auth_user_id/i);
  assert.match(connection, /player\.left_at is null/i);
  assert.match(connection, /set connection_state = p_connection_state,[\s\S]+last_seen_at = pg_catalog\.now\(\)/i);
  assert.match(connection, /set host_connection_state = p_connection_state,[\s\S]+host_last_seen_at = pg_catalog\.now\(\)/i);
  assert.doesNotMatch(connection, /\b(?:score|streak|ready|left_at|display_name|avatar_id)\s*=/i);
  assert.doesNotMatch(connection, /\bstatus\s*=/i);
});

test("lifecycle RPC responses expose only validated participant-safe fields", () => {
  const start = parseStartGameRpcResponse({
    room: {
      code: "ABC234",
      status: "in_progress",
      phase: "lobby",
      updatedAt: 1_700_000_000_000,
      version: 2,
      activePlayerCount: 2,
    },
  });
  assert.equal(start?.room.status, "in_progress");
  assert.equal(parseStartGameRpcResponse({ ...start, hostAuthUserId: "private" }), null);

  const leave = parseLeaveRoomRpcResponse({
    roomCode: "ABC234",
    playerId: "d27bcb73-0df4-43b9-b5d6-495edebf4244",
    leftAt: 1_700_000_000_000,
    connectionState: "disconnected",
    roomStatus: "open",
    host: false,
    activePlayerCount: 1,
  });
  assert.equal(leave?.connectionState, "disconnected");
  assert.equal(parseLeaveRoomRpcResponse({ ...leave, authUserId: "private" }), null);

  const connection = parseUpdateConnectionRpcResponse({
    roomCode: "ABC234",
    roomStatus: "open",
    host: false,
    player: {
      id: "d27bcb73-0df4-43b9-b5d6-495edebf4244",
      nickname: "Nova",
      avatarId: "blaze",
      connectionState: "connected",
      lastSeenAt: 1_700_000_000_000,
    },
  });
  assert.equal(connection?.player.nickname, "Nova");
  assert.equal(parseUpdateConnectionRpcResponse({ ...connection, clientSessionId: "private" }), null);

  for (const body of [
    functionSql("roomroast_start_game"),
    functionSql("roomroast_leave_room"),
    functionSql("roomroast_update_connection"),
  ]) {
    assert.doesNotMatch(body, /'authUserId'|'clientSessionId'|'correctAnswerIndex'|'privateQuestion'|'answerKey'/i);
  }

  assert.deepEqual(returnedJsonKeySets(functionSql("roomroast_start_game")), [[
    "activePlayerCount", "code", "phase", "room", "status", "updatedAt", "version",
  ]]);
  assert.deepEqual(returnedJsonKeySets(functionSql("roomroast_leave_room")), [
    ["activePlayerCount", "connectionState", "host", "leftAt", "playerId", "roomCode", "roomStatus"],
    ["activePlayerCount", "connectionState", "host", "leftAt", "playerId", "roomCode", "roomStatus"],
  ]);
  assert.deepEqual(returnedJsonKeySets(functionSql("roomroast_update_connection")), [[
    "avatarId", "connectionState", "host", "id", "lastSeenAt", "nickname", "player", "roomCode", "roomStatus",
  ]]);
});

test("every intentional lifecycle error is represented by the shared error union", () => {
  const exposedCodes = [...new Set(
    [...sql.matchAll(/message = '(ROOMROAST_[A-Z_]+)'/g)].map((match) => match[1]),
  )].sort();
  const typedCodes: RoomLifecycleRpcErrorCode[] = [
    "ROOMROAST_AUTH_REQUIRED",
    "ROOMROAST_HOST_CANNOT_LEAVE",
    "ROOMROAST_INVALID_CONNECTION_REQUEST",
    "ROOMROAST_INVALID_LEAVE_REQUEST",
    "ROOMROAST_INVALID_START_REQUEST",
    "ROOMROAST_NOT_A_MEMBER",
    "ROOMROAST_NOT_ENOUGH_PLAYERS",
    "ROOMROAST_NOT_HOST",
    "ROOMROAST_ROOM_CLOSED",
    "ROOMROAST_ROOM_STARTED",
    "ROOMROAST_ROOM_UNAVAILABLE",
  ];
  assert.deepEqual(exposedCodes, [...typedCodes].sort());
});

test("handwritten RPC map exactly matches the new SQL signatures", () => {
  const startArgs: RoomLifecycleRpcMap["roomroast_start_game"]["Args"] = {
    p_room_code: "ABC234",
    p_expected_phase: "lobby",
  };
  const leaveArgs: RoomLifecycleRpcMap["roomroast_leave_room"]["Args"] = {
    p_room_code: "ABC234",
  };
  const connectionArgs: RoomLifecycleRpcMap["roomroast_update_connection"]["Args"] = {
    p_room_code: "ABC234",
    p_connection_state: "connected",
  };
  assert.deepEqual(Object.keys(startArgs).sort(), ["p_expected_phase", "p_room_code"]);
  assert.deepEqual(Object.keys(leaveArgs), ["p_room_code"]);
  assert.deepEqual(Object.keys(connectionArgs).sort(), ["p_connection_state", "p_room_code"]);
});

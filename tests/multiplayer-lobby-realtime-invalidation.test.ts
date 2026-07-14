import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  parseLobbyRealtimeInvalidation,
  type LobbyRealtimeInvalidation,
} from "../lib/multiplayer/realtime-invalidation";

const migrationPath = "supabase/migrations/20260713180000_roomroast_lobby_realtime_invalidations.sql";
const sql = readFileSync(migrationPath, "utf8");

function triggerFunctionSql(name: "roomroast_invalidate_lobby_from_room" | "roomroast_invalidate_lobby_from_player") {
  const match = sql.match(new RegExp(`create function public\\.${name}\\(\\)[\\s\\S]+?\\n\\$\\$;`, "i"));
  assert.ok(match, `${name} must exist with an empty trigger signature.`);
  return match[0];
}

const roomTriggerFunction = triggerFunctionSql("roomroast_invalidate_lobby_from_room");
const playerTriggerFunction = triggerFunctionSql("roomroast_invalidate_lobby_from_player");

test("migration adds one bounded participant-safe invalidation surface", () => {
  assert.match(sql, /create table public\.roomroast_lobby_invalidations\s*\(/i);
  const table = sql.match(/create table public\.roomroast_lobby_invalidations\s*\(([\s\S]+?)\n\);/i);
  assert.ok(table);
  const columns = [...table[1].matchAll(/^\s{2}([a-z][a-z0-9_]*)\s+pg_catalog\./gm)]
    .map((match) => match[1]);
  assert.deepEqual(columns, ["room_code", "revision", "invalidated_at"]);
  assert.match(table[1], /room_code pg_catalog\.text primary key/i);
  assert.match(table[1], /foreign key \(room_code\)[\s\S]+references public\.roomroast_rooms\(code\)/i);
  assert.doesNotMatch(table[1], /\b(?:room_id|player_id|host|auth|session|question|answer|score|settings|phase|status)\b/i);
  assert.match(sql, /on conflict \(room_code\) do nothing/i);
  assert.doesNotMatch(sql, /create table public\.roomroast_lobby_invalidations[\s\S]+?\bserial\b/i);
});

test("active membership is the only participant read authorization", () => {
  const policy = sql.match(
    /create policy roomroast_lobby_invalidations_active_member_read[\s\S]+?\n\s*\);/i,
  );
  assert.ok(policy);
  assert.match(sql, /alter table public\.roomroast_lobby_invalidations enable row level security;/i);
  assert.match(policy[0], /for select[\s\S]+?to authenticated/i);
  assert.match(policy[0], /from public\.roomroast_rooms as room[\s\S]+?room\.code operator\(pg_catalog\.=\) public\.roomroast_lobby_invalidations\.room_code/i);
  assert.match(policy[0], /public\.roomroast_is_room_member\(room\.id\)/i);
  assert.doesNotMatch(policy[0], /public\.roomroast_is_room_host\(/i);
  assert.doesNotMatch(policy[0], /auth\.uid\(\)\s*=/i);
  assert.match(sql, /revoke all privileges on table public\.roomroast_lobby_invalidations from public;/i);
  assert.match(sql, /revoke all privileges on table public\.roomroast_lobby_invalidations from anon;/i);
  assert.match(sql, /revoke all privileges on table public\.roomroast_lobby_invalidations from authenticated;/i);
  assert.match(sql, /grant select on table public\.roomroast_lobby_invalidations to authenticated;/i);
  assert.doesNotMatch(sql, /grant\s+(?:insert|update|delete|truncate|all).*roomroast_lobby_invalidations/i);
  assert.doesNotMatch(policy[0], /\bto (?:public|anon)\b/i);
});

test("trusted trigger functions expose no callable browser mutation path", () => {
  for (const [name, body] of [
    ["roomroast_invalidate_lobby_from_room", roomTriggerFunction],
    ["roomroast_invalidate_lobby_from_player", playerTriggerFunction],
  ] as const) {
    assert.match(body, /returns pg_catalog\.trigger/i);
    assert.match(body, /security definer/i);
    assert.match(body, /set search_path = pg_catalog/i);
    assert.match(body, /insert into public\.roomroast_lobby_invalidations/i);
    assert.match(body, /on conflict \(room_code\) do update/i);
    assert.match(body, /revision = public\.roomroast_lobby_invalidations\.revision operator\(pg_catalog\.\+\) 1/i);
    assert.doesNotMatch(body, /public\.roomroast_(?:room|player)_identities/i);
    assert.doesNotMatch(body, /auth\.uid\(\)|p_(?:room|player|host|user|session)_/i);
    assert.match(sql, new RegExp(`revoke all on function public\\.${name}\\(\\) from public`, "i"));
    assert.match(sql, new RegExp(`revoke all on function public\\.${name}\\(\\) from anon`, "i"));
    assert.match(sql, new RegExp(`revoke all on function public\\.${name}\\(\\) from authenticated`, "i"));
    assert.doesNotMatch(sql, new RegExp(`grant execute on function public\\.${name}`, "i"));
  }
});

test("room changes invalidate only projection-visible room fields", () => {
  assert.match(sql, /create trigger roomroast_rooms_lobby_invalidation[\s\S]+?after insert or update of status, phase, settings[\s\S]+?on public\.roomroast_rooms/i);
  assert.match(roomTriggerFunction, /new\.code/i);
  assert.match(roomTriggerFunction, /old\.status is not distinct from new\.status/i);
  assert.match(roomTriggerFunction, /old\.phase is not distinct from new\.phase/i);
  assert.match(roomTriggerFunction, /old\.settings is not distinct from new\.settings/i);
  assert.doesNotMatch(sql, /update of[^\n]*(?:score|question|answer|version|updated_at)/i);
  assert.doesNotMatch(roomTriggerFunction, /update public\.roomroast_rooms/i);
});

test("player join, leave, presence, ordering, and public profile changes invalidate their room", () => {
  const trigger = sql.match(/create trigger roomroast_players_lobby_invalidation[\s\S]+?execute function public\.roomroast_invalidate_lobby_from_player\(\);/i);
  assert.ok(trigger);
  assert.match(trigger[0], /after insert or delete or update of/i);
  for (const column of ["display_name", "avatar_id", "connection_state", "last_seen_at", "left_at", "joined_at"]) {
    assert.match(trigger[0], new RegExp(`\\b${column}\\b`, "i"));
    assert.match(playerTriggerFunction, new RegExp(`old\\.${column} is not distinct from new\\.${column}`, "i"));
  }
  assert.doesNotMatch(trigger[0], /\b(?:score|streak|correct_count|total_response_ms|last_gain|last_message|ready)\b/i);
  assert.match(playerTriggerFunction, /if tg_op operator\(pg_catalog\.=\) 'DELETE'[\s\S]+?v_room_id := old\.room_id[\s\S]+?else[\s\S]+?v_room_id := new\.room_id/i);
  assert.match(playerTriggerFunction, /from public\.roomroast_rooms as room[\s\S]+?where room\.id operator\(pg_catalog\.=\) v_room_id/i);
  assert.doesNotMatch(playerTriggerFunction, /update public\.roomroast_(?:rooms|players)/i);
});

test("trigger scope is non-recursive and the dedicated table is the only new publication member", () => {
  assert.match(sql, /on public\.roomroast_rooms[\s\S]+?execute function public\.roomroast_invalidate_lobby_from_room\(\)/i);
  assert.match(sql, /on public\.roomroast_players[\s\S]+?execute function public\.roomroast_invalidate_lobby_from_player\(\)/i);
  assert.doesNotMatch(sql, /create trigger [^;]+\bon public\.roomroast_lobby_invalidations\b[^;]+execute function/i);
  const additions = [...sql.matchAll(/alter publication supabase_realtime\s+add table public\.([a-z0-9_]+)/gi)]
    .map((match) => match[1]);
  assert.deepEqual(additions, ["roomroast_lobby_invalidations"]);
  assert.match(sql, /from pg_catalog\.pg_publication_tables/i);
  assert.doesNotMatch(sql, /roomroast_(?:room_identities|player_identities|private_questions|public_questions|answers|reactions)\b[\s\S]*alter publication/i);
});

test("all relations, security-definer types, and built-in calls are schema-qualified", () => {
  for (const body of [roomTriggerFunction, playerTriggerFunction]) {
    const relations = [...body.matchAll(/^\s*(?:from|join|update|insert into|delete from)\s+([a-z_][a-z0-9_.]*)/gim)]
      .map((match) => match[1]);
    assert.ok(relations.length > 0);
    for (const relation of relations) {
      assert.match(relation, /^(?:public|pg_catalog)\./i, `unqualified relation: ${relation}`);
    }
    assert.doesNotMatch(body, /::(?:text|uuid|boolean|integer|bigint|jsonb|timestamptz)\b/i);
    assert.doesNotMatch(body, /\bv_[a-z_]+\s+(?:text|uuid|boolean|integer|bigint|jsonb|timestamptz)\b/i);
    assert.doesNotMatch(body, /(?<!\.)\b(?:now|coalesce|jsonb_build_object)\s*\(/i);
    assert.doesNotMatch(body, /\btg_op\s*=|where\s+room\.id\s*=|\.revision\s*\+\s*1/i);
  }
});

test("TypeScript invalidation envelope accepts only exact safe SQL keys", () => {
  const valid: LobbyRealtimeInvalidation = {
    room_code: "ABC234",
    revision: 7,
    invalidated_at: "2026-07-13T18:00:00+00:00",
  };
  assert.deepEqual(parseLobbyRealtimeInvalidation(valid), valid);
  assert.equal(parseLobbyRealtimeInvalidation({ ...valid, room_code: "ABC-234" }), null);
  assert.equal(parseLobbyRealtimeInvalidation({ ...valid, revision: 0 }), null);
  assert.equal(parseLobbyRealtimeInvalidation({ ...valid, revision: 1.5 }), null);
  assert.equal(parseLobbyRealtimeInvalidation({ ...valid, invalidated_at: "not-a-timestamp" }), null);
  for (const privateKey of [
    "room_id",
    "player_id",
    "hostPlayerId",
    "auth_user_id",
    "client_session_id",
    "players",
    "settings",
    "question",
    "answer",
    "score",
  ]) {
    assert.equal(parseLobbyRealtimeInvalidation({ ...valid, [privateKey]: "private" }), null);
  }
});

test("migration is additive and does not alter existing policies, grants, or lifecycle objects", () => {
  assert.doesNotMatch(sql, /\b(?:drop|truncate)\b/i);
  assert.doesNotMatch(sql, /alter table public\.roomroast_(?:rooms|players|room_identities|player_identities)\b/i);
  assert.doesNotMatch(sql, /(?:grant|revoke)[^;]+public\.roomroast_(?:rooms|players|room_identities|player_identities)\b/i);
  assert.doesNotMatch(sql, /create (?:or replace )?function public\.roomroast_(?:create_room|join_room|reconnect_player|get_lobby_state|start_game|leave_room|update_connection)/i);
  assert.doesNotMatch(sql, /\b(?:correct_answer|answer_key|private_question|auth_user_id|client_session_id|host_auth_user_id)\b/i);
});

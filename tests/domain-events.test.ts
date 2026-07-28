import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  DOMAIN_EVENT_SCHEMA_VERSION,
  DOMAIN_EVENT_TYPES,
  parseDomainEventEnvelope,
} from "../lib/events/contracts";

const migrationPath = "supabase/migrations/20260725120000_roomroast_domain_events.sql";
const eventId = "55781e38-ccf4-4a5b-9a69-35f70e4bf110";
const roomId = "f80ab246-432c-4c91-857a-41f790e92f8f";
const matchId = "6866ff04-d4f7-4923-b79c-f70dc02dc2e7";
const roundId = "5247c78a-0139-441e-b63d-552e44442de9";
const actorId = "2bf68cb8-ff83-45b6-b83e-42ff20c1ca8d";

function validEvent() {
  return {
    eventId,
    schemaVersion: DOMAIN_EVENT_SCHEMA_VERSION,
    eventType: "answer.accepted",
    roomId,
    matchId,
    roundId,
    serverTimestamp: "2026-07-25T19:30:00.000Z",
    serverSequence: 8,
    actorId,
    correlationId: roundId,
    causationId: null,
    metadata: {
      questionIndex: 1,
      choiceIndex: 2,
      responseMs: 1250,
    },
  };
}

test("domain event envelope accepts exact versioned server events", () => {
  assert.equal(DOMAIN_EVENT_TYPES.includes("game.completed"), true);
  assert.equal(DOMAIN_EVENT_TYPES.includes("voice.joined"), true);
  assert.deepEqual(parseDomainEventEnvelope(validEvent()), validEvent());
});

test("domain event envelope rejects unknown fields, unsafe identity, and invalid ordering data", () => {
  assert.equal(parseDomainEventEnvelope({ ...validEvent(), userId: actorId }), null);
  assert.equal(parseDomainEventEnvelope({ ...validEvent(), schemaVersion: 2 }), null);
  assert.equal(parseDomainEventEnvelope({ ...validEvent(), eventType: "score.overridden" }), null);
  assert.equal(parseDomainEventEnvelope({ ...validEvent(), serverSequence: 0 }), null);
  assert.equal(parseDomainEventEnvelope({ ...validEvent(), actorId: "browser-player" }), null);
  assert.equal(parseDomainEventEnvelope({
    ...validEvent(),
    metadata: { accessToken: "not-allowed" },
  }), null);
  assert.equal(parseDomainEventEnvelope({
    ...validEvent(),
    metadata: { nested: { sdp: "not-allowed" } },
  }), null);
});

test("domain event metadata is bounded and JSON-safe", () => {
  assert.equal(parseDomainEventEnvelope({
    ...validEvent(),
    metadata: { invalid: Number.NaN },
  }), null);
  assert.equal(parseDomainEventEnvelope({
    ...validEvent(),
    metadata: { oversized: "x".repeat(70_000) },
  }), null);
  assert.equal(parseDomainEventEnvelope({
    ...validEvent(),
    metadata: { values: Array.from({ length: 101 }, (_, index) => index) },
  }), null);
});

test("domain event migration is server-owned, sequenced, bounded, and private", () => {
  const sql = readFileSync(migrationPath, "utf8");
  assert.match(sql, /create table public\.roomroast_domain_events/i);
  assert.match(sql, /unique \(room_id, server_sequence\)/i);
  assert.match(sql, /roomroast_event_streams/i);
  assert.match(sql, /security definer[\s\S]+?set search_path = pg_catalog/i);
  assert.match(sql, /octet_length/i);
  assert.match(sql, /retention_until/i);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all privileges on table public\.roomroast_domain_events from authenticated/i);
  assert.match(sql, /revoke all on function public\.roomroast_append_domain_event[\s\S]+?from authenticated/i);
  assert.doesNotMatch(sql, /grant\s+(insert|update|delete)\s+on\s+(table\s+)?public\.roomroast_domain_events\s+to\s+authenticated/i);
});

test("authoritative database triggers record core replay events transactionally", () => {
  const sql = readFileSync(migrationPath, "utf8");
  for (const eventType of [
    "room.created",
    "player.joined",
    "player.reconnected",
    "player.left",
    "game.started",
    "round.started",
    "answer.accepted",
    "score.changed",
    "round.completed",
    "game.completed",
  ]) {
    assert.match(sql, new RegExp(`'${eventType.replace(".", "\\.")}'`, "i"));
  }
  assert.match(sql, /after insert or update[\s\S]+on public\.roomroast_rooms/i);
  assert.match(sql, /after insert or update[\s\S]+on public\.roomroast_players/i);
  assert.match(sql, /after insert on public\.roomroast_answers/i);
  assert.match(sql, /after insert on public\.roomroast_reactions/i);
});

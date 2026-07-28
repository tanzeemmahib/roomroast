import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  createSpectatorClient,
  spectatorErrorMessage,
} from "../lib/spectator/client";
import {
  parseSpectatorState,
  type SpectatorState,
} from "../lib/spectator/contracts";

const migrationPath =
  "supabase/migrations/20260725150000_roomroast_spectators.sql";
const sql = readFileSync(migrationPath, "utf8");
const spectatorId = "2bf68cb8-ff83-45b6-b83e-42ff20c1ca8d";
const hostPlayerId = "55781e38-ccf4-4a5b-9a69-35f70e4bf110";
const otherPlayerId = "f80ab246-432c-4c91-857a-41f790e92f8f";
const activityId = "6866ff04-d4f7-4923-b79c-f70dc02dc2e7";

function functionBody(name: string): string {
  const match = sql.match(
    new RegExp(`create function public\\.${name}\\b[\\s\\S]+?\\n\\$\\$;`, "i"),
  );
  assert.ok(match, `${name} must exist in the spectator migration.`);
  return match[0];
}

function state(overrides: Partial<SpectatorState["room"]> = {}): SpectatorState {
  return {
    spectator: {
      id: spectatorId,
      displayName: "Watcher",
      connectionState: "connected",
    },
    room: {
      code: "ABC234",
      status: "in_progress",
      phase: "question",
      quizTitle: "Safe Quiz",
      currentQuestion: 0,
      totalQuestions: 2,
      questionStartedAt: 1_753_473_600_000,
      answerDeadline: 1_753_473_630_000,
      roundResolvedAt: null,
      serverNow: 1_753_473_610_000,
      answerCount: 1,
      eligiblePlayerCount: 2,
      hostPlayerId,
      spectatorCount: 1,
      players: [
        {
          id: hostPlayerId,
          nickname: "Host",
          avatarId: "blaze",
          connectionState: "connected",
          score: 100,
          correctCount: 1,
          joinedAt: 1_753_473_500_000,
        },
        {
          id: otherPlayerId,
          nickname: "Player",
          avatarId: "brain",
          connectionState: "connected",
          score: 0,
          correctCount: 0,
          joinedAt: 1_753_473_510_000,
        },
      ],
      currentQuestionData: {
        questionIndex: 0,
        prompt: "What is safely public?",
        choices: ["A", "B", "C", "D"],
        timeLimit: 30,
        media: null,
      },
      revealedAnswer: null,
      activity: [{
        eventId: activityId,
        eventType: "round.started",
        displayName: null,
        serverTimestamp: "2026-07-25T20:00:00+00:00",
      }],
      ...overrides,
    },
  };
}

test("spectator projection accepts the public question and rejects hidden fields", () => {
  assert.deepEqual(parseSpectatorState(state()), state());
  assert.equal(parseSpectatorState({
    ...state(),
    room: {
      ...state().room,
      correctAnswerIndex: 2,
    },
  }), null);
  assert.equal(parseSpectatorState({
    ...state(),
    room: {
      ...state().room,
      answers: [{ playerId: otherPlayerId, choiceIndex: 2 }],
    },
  }), null);
  assert.equal(parseSpectatorState({
    ...state(),
    spectator: {
      ...state().spectator,
      authUserId: hostPlayerId,
    },
  }), null);
});

test("spectator projection reveals correctness only after the question phase", () => {
  const leaked = state({
    revealedAnswer: {
      questionIndex: 0,
      correctAnswerIndex: 2,
      explanation: null,
    },
  });
  assert.equal(parseSpectatorState(leaked), null);

  const revealed = state({
    phase: "reveal",
    answerDeadline: null,
    roundResolvedAt: 1_753_473_630_000,
    revealedAnswer: {
      questionIndex: 0,
      correctAnswerIndex: 2,
      explanation: "Public after reveal.",
    },
  });
  assert.deepEqual(parseSpectatorState(revealed), revealed);
});

test("spectator client authenticates first and sends no caller-controlled identity", async () => {
  const calls: Array<{ name: string; args: object }> = [];
  const client = createSpectatorClient({
    async getAuthenticatedUserId() {
      return { userId: "verified-user", error: null };
    },
    async rpc(name, args) {
      calls.push({ name, args });
      return { data: state(), error: null };
    },
  });

  const result = await client.join({
    roomCode: "abc-234",
    clientSessionId: activityId,
    displayName: " Watcher ",
  });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, [{
    name: "roomroast_join_spectator",
    args: {
      p_room_code: "ABC234",
      p_client_session_id: activityId,
      p_display_name: "Watcher",
    },
  }]);
  assert.doesNotMatch(JSON.stringify(calls), /auth_user|player_id|host|email/i);
});

test("unauthenticated spectator requests never reach RPC", async () => {
  let rpcCalls = 0;
  const client = createSpectatorClient({
    async getAuthenticatedUserId() {
      return { userId: null, error: null };
    },
    async rpc() {
      rpcCalls += 1;
      return { data: null, error: null };
    },
  });
  assert.deepEqual(await client.getState("ABC234"), {
    ok: false,
    error: { code: "SPECTATOR_AUTH_REQUIRED", retryable: false },
  });
  assert.equal(rpcCalls, 0);
});

test("spectator client exposes no gameplay mutation operations and sanitizes errors", () => {
  const client = createSpectatorClient(null);
  const keys = Object.keys(client).sort();
  assert.deepEqual(keys, [
    "getState",
    "join",
    "leave",
    "updateConnection",
  ]);
  assert.doesNotMatch(keys.join(" "), /answer|advance|start|reaction|score|voice/i);
  assert.equal(spectatorErrorMessage({
    code: "SPECTATOR_REQUEST_FAILED",
    retryable: true,
  }), "The spectator feed could not be reached. Try again.");
});

test("spectator data and membership mappings are private", () => {
  assert.match(
    sql,
    /alter table public\.roomroast_spectators enable row level security/i,
  );
  assert.match(
    sql,
    /revoke all privileges on table public\.roomroast_spectators from authenticated/i,
  );
  assert.doesNotMatch(
    sql,
    /grant (?:select|insert|update|delete) on (?:table )?public\.roomroast_spectators to authenticated/i,
  );
  assert.doesNotMatch(
    sql,
    /alter publication supabase_realtime add table public\.roomroast_spectators/i,
  );
});

test("spectator authority is derived from auth.uid and cannot overlap a player", () => {
  for (const name of [
    "roomroast_join_spectator",
    "roomroast_get_spectator_state",
    "roomroast_leave_spectator",
    "roomroast_update_spectator_connection",
  ]) {
    const body = functionBody(name);
    assert.match(body, /security definer/i);
    assert.match(body, /set search_path = pg_catalog/i);
    assert.match(body, /auth\.uid\(\)/i);
    assert.doesNotMatch(body, /\bp_auth_user_id\b/i);
    assert.doesNotMatch(body, /\bp_player_id\b/i);
  }
  const join = functionBody("roomroast_join_spectator");
  assert.match(join, /roomroast_player_identities/i);
  assert.match(join, /ROOMROAST_SPECTATOR_ROLE_CONFLICT/i);
  assert.match(join, /pg_catalog\.lower\(player\.display_name\)/i);
  assert.match(join, /ROOMROAST_SPECTATOR_NAME_TAKEN/i);
});

test("spectator state projects only current public content and phase-gated reveal", () => {
  const projection = functionBody("roomroast_build_spectator_state");
  assert.match(
    projection,
    /question\.question_index operator\(pg_catalog\.=\) v_room\.current_question/i,
  );
  assert.match(projection, /v_room\.phase in \('reveal', 'leaderboard', 'final'\)/i);
  assert.doesNotMatch(
    projection,
    /roomroast_answers|choice_index|auth_user_id'|client_session_id'/i,
  );
  assert.doesNotMatch(
    projection,
    /'correctAnswerIndex'[\s\S]+?v_room\.phase in \('question'/i,
  );
});

test("spectators use canonical invalidations without streaming protected rows", () => {
  assert.match(sql, /roomroast_lobby_invalidations_spectator_read/i);
  assert.match(sql, /roomroast_can_read_spectator_invalidation\(room_code\)/i);
  assert.match(sql, /roomroast_invalidate_voice_room\(new\.room_id\)/i);
  assert.doesNotMatch(
    sql,
    /alter publication supabase_realtime add table public\.roomroast_(?:answers|private_questions|spectators)/i,
  );
});

test("spectator RPC grants are narrow and authenticated-only", () => {
  for (const name of [
    "roomroast_join_spectator",
    "roomroast_get_spectator_state",
    "roomroast_leave_spectator",
    "roomroast_update_spectator_connection",
  ]) {
    assert.match(
      sql,
      new RegExp(`revoke all on function public\\.${name}[\\s\\S]+?from anon`, "i"),
    );
    assert.match(
      sql,
      new RegExp(`grant execute on function public\\.${name}[\\s\\S]+?to authenticated`, "i"),
    );
  }
  for (const name of [
    "roomroast_is_active_spectator",
    "roomroast_build_spectator_state",
    "roomroast_record_spectator_event",
    "roomroast_can_read_spectator_invalidation",
  ]) {
    assert.match(
      sql,
      new RegExp(`revoke all on function public\\.${name}[\\s\\S]+?from authenticated`, "i"),
    );
  }
});

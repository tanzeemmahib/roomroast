import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  parseGameStateRpcResponse,
  parseSubmitAnswerRpcResponse,
} from "../lib/multiplayer/lifecycle-validation";
import {
  createMultiplayerRoomClient,
  type MultiplayerRpcAdapter,
} from "../lib/multiplayer/room-client";
import type {
  GameStateRpcResponse,
  RoomLifecycleRpcMap,
} from "../lib/multiplayer/rpc-types";

const migrationPath = "supabase/migrations/20260722120000_roomroast_authoritative_game_loop.sql";
const lifecycleMigrationPath = "supabase/migrations/20260712190000_roomroast_room_lifecycle_rpcs.sql";
const migrationSql = readFileSync(migrationPath, "utf8");
const lifecycleSql = readFileSync(lifecycleMigrationPath, "utf8");
const hostPlayerId = "d27bcb73-0df4-43b9-b5d6-495edebf4244";
const otherPlayerId = "0175e65a-f9cb-47af-85b1-4c05c57d2c19";
const roundId = "6f9642f3-d6af-4cdd-a3e8-c9ab55a04015";

function functionSql(name: string) {
  const match = migrationSql.match(new RegExp(`create(?: or replace)? function public\\.${name}\\b[\\s\\S]+?\\n\\$\\$;`, "i"));
  assert.ok(match, `${name} must exist in the authoritative game-loop migration.`);
  return match[0];
}

function gameState(
  phase: "question" | "reveal" | "final" = "question",
  options: { host?: boolean; answered?: boolean } = {},
): GameStateRpcResponse {
  const isHost = options.host ?? true;
  const answered = options.answered ?? phase !== "question";
  const revealed = phase !== "question";
  return {
    room: {
      code: "ABC234",
      status: phase === "final" ? "completed" : "in_progress",
      phase,
      quizTitle: "Everything Test",
      currentQuestion: 0,
      totalQuestions: 2,
      roundId,
      questionStartedAt: phase === "final" ? null : 1_700_000_000_000,
      answerDeadline: phase === "final" ? null : 1_700_000_015_000,
      roundResolvedAt: revealed ? 1_700_000_010_000 : null,
      serverNow: 1_700_000_005_000,
      answerCount: answered ? 1 : 0,
      eligiblePlayerCount: 2,
      hostPlayerId,
      currentPlayerId: isHost ? hostPlayerId : otherPlayerId,
      currentPlayerEligible: true,
      isHost,
      canAdvance: isHost && phase === "reveal",
      players: [
        {
          id: hostPlayerId,
          nickname: "Nova",
          avatarId: "blaze",
          connectionState: "connected",
          score: revealed ? 1000 : 0,
          streak: revealed ? 1 : 0,
          bestStreak: revealed ? 1 : 0,
          correctCount: revealed ? 1 : 0,
          totalResponseMs: revealed ? 2500 : 0,
          lastGain: revealed ? 1000 : 0,
          lastMessage: revealed ? "Correct. +1000 points." : "Ready.",
          joinedAt: 1_700_000_000_000,
        },
        {
          id: otherPlayerId,
          nickname: "Mina",
          avatarId: "brain",
          connectionState: "disconnected",
          score: 0,
          streak: 0,
          bestStreak: 0,
          correctCount: 0,
          totalResponseMs: revealed ? 15_000 : 0,
          lastGain: 0,
          lastMessage: revealed ? "Time expired. No points this round." : "Ready.",
          joinedAt: 1_700_000_000_100,
        },
      ],
      currentQuestionData: {
        questionIndex: 0,
        prompt: "Which answer is correct?",
        choices: ["A", "B", "C", "D"],
        timeLimit: 15,
        media: null,
      },
      myAnswer: answered
        ? {
            choiceIndex: 1,
            answeredAt: 1_700_000_002_500,
            responseMs: 2500,
            correct: revealed ? true : null,
            pointsAwarded: revealed ? 1000 : null,
          }
        : null,
      revealedAnswer: revealed
        ? { questionIndex: 0, correctAnswerIndex: 1, explanation: "B is correct." }
        : null,
    },
  };
}

test("authoritative game schema stores round identity, deadlines, eligibility, and retry-safe answers", () => {
  assert.match(migrationSql, /alter table public\.roomroast_rooms[\s\S]+add column round_id[\s\S]+add column answer_deadline[\s\S]+add column round_resolved_at[\s\S]+add column eligible_player_count/i);
  assert.match(migrationSql, /create table public\.roomroast_round_players[\s\S]+primary key \(room_id, round_id, player_id\)[\s\S]+unique \(room_id, question_index, player_id\)/i);
  assert.match(migrationSql, /alter table public\.roomroast_round_players enable row level security/i);
  assert.match(migrationSql, /revoke all privileges on table public\.roomroast_round_players from authenticated/i);
  assert.doesNotMatch(migrationSql, /grant [^;]+ on table public\.roomroast_round_players/i);
  assert.match(migrationSql, /foreign key \(room_id, round_id, player_id\)[\s\S]+references public\.roomroast_round_players/i);
  assert.match(migrationSql, /create unique index roomroast_answers_once_per_round[\s\S]+where round_id is not null/i);
});

test("security-definer game functions use hardened names without invalidly qualifying SQL grammar constructs", () => {
  for (const name of [
    "roomroast_resolve_round_if_ready",
    "roomroast_build_game_state",
    "roomroast_start_game",
    "roomroast_get_game_state",
    "roomroast_submit_answer",
    "roomroast_advance_game",
  ]) {
    const body = functionSql(name);
    assert.match(body, /security definer/i);
    assert.match(body, /set search_path = pg_catalog/i);
    const relations = [...body.matchAll(/^\s*(?:from|join|update|insert into|delete from)\s+([a-z_][a-z0-9_.]*)/gim)]
      .map((match) => match[1])
      .filter((relation) => relation !== "outcomes");
    for (const relation of relations) {
      assert.match(relation, /^(?:public|pg_catalog)\./i, `${name} has an unqualified relation: ${relation}`);
    }
  }
  assert.doesNotMatch(migrationSql, /pg_catalog\.(?:coalesce|greatest|least|extract)\s*\(/i);
  assert.doesNotMatch(migrationSql, /\b(?:p_[a-z_]+|v_[a-z_]+)\s+(?:text|uuid|boolean|integer|bigint|jsonb|timestamptz)\b/i);
});

test("start is authenticated, membership-bound, host-only, serialized, and binds the immutable room snapshot", () => {
  const start = functionSql("roomroast_start_game");
  assert.match(start, /v_auth_user_id pg_catalog\.uuid := auth\.uid\(\)/i);
  assert.match(start, /from public\.roomroast_rooms[\s\S]+for update/i);
  assert.match(start, /join public\.roomroast_player_identities[\s\S]+identity\.auth_user_id operator\(pg_catalog\.=\) v_auth_user_id/i);
  assert.match(start, /roomroast_room_identities[\s\S]+host_auth_user_id operator\(pg_catalog\.=\) v_auth_user_id[\s\S]+ROOMROAST_NOT_HOST/i);
  assert.match(start, /status = 'in_progress'[\s\S]+phase = 'question'[\s\S]+round_id = v_round_id[\s\S]+answer_deadline = v_now/i);
  assert.match(start, /insert into public\.roomroast_round_players/i);
  assert.match(start, /roomroast_public_questions[\s\S]+roomroast_private_questions[\s\S]+ROOMROAST_INVALID_QUIZ/i);
  assert.match(lifecycleSql, /insert into public\.roomroast_public_questions/i);
  assert.match(lifecycleSql, /insert into public\.roomroast_private_questions/i);
  assert.doesNotMatch(migrationSql, /update public\.roomroast_(?:public|private)_questions/i);
});

test("non-members cannot read protected game state and public projection derives identity server-side", () => {
  const getState = functionSql("roomroast_get_game_state");
  const projection = functionSql("roomroast_build_game_state");
  assert.match(getState, /auth\.uid\(\) is null[\s\S]+ROOMROAST_AUTH_REQUIRED/i);
  assert.match(getState, /roomroast_is_room_member\(v_room_id\)[\s\S]+ROOMROAST_NOT_A_MEMBER/i);
  assert.match(getState, /v_phase operator\(pg_catalog\.=\) 'lobby'[\s\S]+ROOMROAST_GAME_NOT_STARTED/i);
  assert.match(projection, /identity\.auth_user_id operator\(pg_catalog\.=\) auth\.uid\(\)/i);
  assert.match(projection, /player\.left_at is null[\s\S]+ROOMROAST_NOT_A_MEMBER/i);
  assert.match(projection, /host_auth_user_id operator\(pg_catalog\.=\) auth\.uid\(\)/i);
  assert.doesNotMatch(projection, /'authUserId'|'hostAuthUserId'|'clientSessionId'/i);
  assert.doesNotMatch(migrationSql, /grant execute on function public\.roomroast_build_game_state[^;]+authenticated/i);
  assert.match(migrationSql, /grant execute on function public\.roomroast_get_game_state\(pg_catalog\.text\) to authenticated/i);
});

test("question projection hides correctness and other players' answers until reveal", () => {
  const open = gameState("question", { answered: true });
  assert.equal(parseGameStateRpcResponse(open)?.room.currentQuestionData.prompt, "Which answer is correct?");
  assert.equal(parseGameStateRpcResponse(open)?.room.myAnswer?.correct, null);
  assert.equal(parseGameStateRpcResponse(open)?.room.revealedAnswer, null);
  assert.equal(parseGameStateRpcResponse({
    room: { ...open.room, revealedAnswer: { questionIndex: 0, correctAnswerIndex: 1, explanation: null } },
  }), null);
  assert.equal(parseGameStateRpcResponse({ room: { ...open.room, answers: [] } }), null);
  assert.equal(parseGameStateRpcResponse({
    room: { ...open.room, players: [{ ...open.room.players[0], choiceIndex: 1 }, open.room.players[1]] },
  }), null);

  const projection = functionSql("roomroast_build_game_state");
  assert.match(projection, /answer\.player_id operator\(pg_catalog\.=\) v_actor\.id/i);
  assert.match(projection, /if v_room\.phase in \('reveal', 'leaderboard', 'final'\)[\s\S]+roomroast_private_questions/i);
  assert.doesNotMatch(projection, /jsonb_agg\([\s\S]{0,500}choiceIndex/i);
});

test("answer submission derives the caller and accepts no browser-controlled player, score, or correctness", async () => {
  const calls: Array<{ name: string; args: object }> = [];
  const adapter: MultiplayerRpcAdapter = {
    async getAuthenticatedUserId() {
      return { userId: "9b8eaaef-c5ea-4809-bde0-e8008d341f5f", error: null };
    },
    async rpc(name, args) {
      calls.push({ name, args });
      return {
        data: { accepted: true, duplicate: false, late: false, roundId, questionIndex: 0, submitted: true },
        error: null,
      };
    },
  };
  const client = createMultiplayerRoomClient(adapter);
  const result = await client.submitAnswer({
    roomCode: "ab-c234",
    roundId,
    questionIndex: 0,
    choiceIndex: 1,
    playerId: otherPlayerId,
    score: 999_999,
    correct: true,
  } as never);
  assert.equal(result.ok, true);
  assert.deepEqual(calls, [{
    name: "roomroast_submit_answer",
    args: { p_room_code: "ABC234", p_round_id: roundId, p_question_index: 0, p_choice_index: 1 },
  }]);
  assert.equal(JSON.stringify(calls).includes("playerId"), false);
  assert.equal(JSON.stringify(calls).includes("score"), false);
  assert.equal(JSON.stringify(calls).includes("correct"), false);

  type SubmitArgsHavePlayerId = "p_player_id" extends keyof RoomLifecycleRpcMap["roomroast_submit_answer"]["Args"] ? true : false;
  type SubmitArgsHaveScore = "p_score" extends keyof RoomLifecycleRpcMap["roomroast_submit_answer"]["Args"] ? true : false;
  const submitArgsHavePlayerId: SubmitArgsHavePlayerId = false;
  const submitArgsHaveScore: SubmitArgsHaveScore = false;
  assert.equal(submitArgsHavePlayerId, false);
  assert.equal(submitArgsHaveScore, false);
});

test("answer submission validates active round, eligibility, choice, deadline, and deterministic duplicates", () => {
  const submit = functionSql("roomroast_submit_answer");
  assert.match(submit, /identity\.auth_user_id operator\(pg_catalog\.=\) v_auth_user_id/i);
  assert.doesNotMatch(submit, /p_player_id|p_score|p_is_correct|p_correct/i);
  assert.match(submit, /v_room\.round_id is distinct from p_round_id[\s\S]+ROOMROAST_STALE_ROUND/i);
  assert.match(submit, /v_room\.phase operator\(pg_catalog\.<>\) 'question'[\s\S]+ROOMROAST_ROUND_NOT_ACCEPTING/i);
  assert.match(submit, /v_now operator\(pg_catalog\.>=\) v_room\.answer_deadline[\s\S]+'late', true/i);
  assert.match(submit, /from public\.roomroast_round_players[\s\S]+eligible\.player_id operator\(pg_catalog\.=\) v_player\.id[\s\S]+ROOMROAST_NOT_ELIGIBLE/i);
  assert.match(submit, /jsonb_array_length\(question\.choices\)[\s\S]+ROOMROAST_INVALID_ANSWER/i);
  assert.match(submit, /'accepted', false,[\s\S]+'duplicate', true,[\s\S]+'submitted', true/i);
  assert.match(submit, /when unique_violation then[\s\S]+'duplicate', true/i);
  assert.match(submit, /insert into public\.roomroast_answers[\s\S]+v_player\.id[\s\S]+v_now, v_response_ms/i);
});

test("submit response validation makes duplicate and late retry behavior unambiguous", () => {
  assert.deepEqual(parseSubmitAnswerRpcResponse({
    accepted: false,
    duplicate: true,
    late: false,
    roundId,
    questionIndex: 0,
    submitted: true,
  }), {
    accepted: false,
    duplicate: true,
    late: false,
    roundId,
    questionIndex: 0,
    submitted: true,
  });
  assert.equal(parseSubmitAnswerRpcResponse({
    accepted: false,
    duplicate: false,
    late: true,
    roundId,
    questionIndex: 0,
    submitted: true,
  }), null);
  assert.equal(parseSubmitAnswerRpcResponse({
    accepted: true,
    duplicate: false,
    late: false,
    roundId,
    questionIndex: 0,
    submitted: true,
    correct: true,
  }), null);
});

test("round resolution is deterministic for all-player completion and server deadline", () => {
  const resolve = functionSql("roomroast_resolve_round_if_ready");
  assert.match(resolve, /from public\.roomroast_rooms[\s\S]+for update/i);
  assert.match(resolve, /v_answer_count operator\(pg_catalog\.<\) v_eligible_count[\s\S]+v_now operator\(pg_catalog\.<\) v_room\.answer_deadline[\s\S]+return false/i);
  assert.match(resolve, /last_finalized_question operator\(pg_catalog\.>=\) v_room\.current_question[\s\S]+return false/i);
  assert.match(resolve, /set phase = 'reveal'[\s\S]+last_finalized_question = v_room\.current_question[\s\S]+round_resolved_at = v_now/i);
  const getState = functionSql("roomroast_get_game_state");
  assert.match(getState, /roomroast_resolve_round_if_ready\(v_room_id\)[\s\S]+roomroast_build_game_state/i);
  const advance = functionSql("roomroast_advance_game");
  assert.match(advance, /v_resolved := public\.roomroast_resolve_round_if_ready[\s\S]+if v_resolved then[\s\S]+return public\.roomroast_build_game_state/i);
});

test("scoring is server-only, fixed, single-application, and deterministically ranked", () => {
  const resolve = functionSql("roomroast_resolve_round_if_ready");
  assert.match(resolve, /when answer\.choice_index operator\(pg_catalog\.=\) private_question\.correct_answer_index then 1000[\s\S]+else 0/i);
  assert.match(resolve, /from public\.roomroast_private_questions as private_question/i);
  assert.match(resolve, /answer\.scored_at is null/i);
  assert.match(resolve, /score = player\.score operator\(pg_catalog\.\+\) outcome\.points/i);
  assert.match(resolve, /correct_count = player\.correct_count operator\(pg_catalog\.\+\)/i);
  assert.match(resolve, /coalesce\(answer\.response_ms, v_round_duration_ms\)/i);
  const projection = functionSql("roomroast_build_game_state");
  assert.match(projection, /order by[\s\S]+ranked\.score desc,[\s\S]+ranked\.correct_count desc,[\s\S]+ranked\.total_response_ms,[\s\S]+ranked\.joined_at,[\s\S]+ranked\.id/i);
});

test("only the host can advance reveal, and the last question completes the game", () => {
  const advance = functionSql("roomroast_advance_game");
  assert.match(advance, /host_auth_user_id operator\(pg_catalog\.=\) v_auth_user_id[\s\S]+ROOMROAST_NOT_HOST/i);
  assert.match(advance, /v_room\.phase operator\(pg_catalog\.<>\) 'reveal'[\s\S]+last_finalized_question[\s\S]+ROOMROAST_ROUND_NOT_READY/i);
  assert.match(advance, /current_question operator\(pg_catalog\.>=\) v_total_questions operator\(pg_catalog\.-\) 1[\s\S]+status = 'completed',[\s\S]+phase = 'final'/i);
  assert.match(advance, /v_next_question := v_room\.current_question operator\(pg_catalog\.\+\) 1[\s\S]+phase = 'question'[\s\S]+round_id = v_next_round_id/i);
  assert.match(advance, /where id operator\(pg_catalog\.=\) v_room\.id[\s\S]+phase operator\(pg_catalog\.=\) 'reveal'[\s\S]+round_id operator\(pg_catalog\.=\) p_expected_round_id/i);
});

test("reconnect projections restore caller answer and host controls without private answer leakage", () => {
  const hostReveal = parseGameStateRpcResponse(gameState("reveal", { host: true, answered: true }));
  assert.equal(hostReveal?.room.canAdvance, true);
  assert.equal(hostReveal?.room.myAnswer?.correct, true);
  assert.equal(hostReveal?.room.revealedAnswer?.correctAnswerIndex, 1);

  const playerReveal = parseGameStateRpcResponse(gameState("reveal", { host: false, answered: true }));
  assert.equal(playerReveal?.room.isHost, false);
  assert.equal(playerReveal?.room.canAdvance, false);
  assert.equal(playerReveal?.room.currentPlayerId, otherPlayerId);
  assert.equal("answers" in (playerReveal?.room ?? {}), false);
  assert.equal(parseGameStateRpcResponse(gameState("final"))?.room.status, "completed");
});

test("game client operations authenticate before RPC execution and reject invalid answer indexes", async () => {
  let rpcCalls = 0;
  const unauthenticated: MultiplayerRpcAdapter = {
    async getAuthenticatedUserId() {
      return { userId: null, error: null };
    },
    async rpc() {
      rpcCalls += 1;
      return { data: null, error: null };
    },
  };
  const unauthenticatedClient = createMultiplayerRoomClient(unauthenticated);
  for (const result of [
    await unauthenticatedClient.getGameState("ABC234"),
    await unauthenticatedClient.submitAnswer({ roomCode: "ABC234", roundId, questionIndex: 0, choiceIndex: 1 }),
    await unauthenticatedClient.advanceGame({ roomCode: "ABC234", expectedRoundId: roundId, expectedQuestionIndex: 0 }),
  ]) {
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.error.code, "MULTIPLAYER_AUTH_REQUIRED");
  }
  assert.equal(rpcCalls, 0);

  const invalid = await unauthenticatedClient.submitAnswer({ roomCode: "ABC234", roundId, questionIndex: 0, choiceIndex: 4 });
  assert.deepEqual(invalid, { ok: false, error: { code: "MULTIPLAYER_INVALID_REQUEST", retryable: false } });
  assert.equal(rpcCalls, 0);
});

test("realtime remains a safe invalidation/refetch channel and never streams answer rows", () => {
  const realtimeMigration = readFileSync("supabase/migrations/20260713180000_roomroast_lobby_realtime_invalidations.sql", "utf8");
  const realtimeClient = readFileSync("lib/multiplayer/lobby-realtime.ts", "utf8");
  const gameUi = readFileSync("components/multiplayer-game.tsx", "utf8");
  assert.match(migrationSql, /insert into public\.roomroast_lobby_invalidations/i);
  assert.match(migrationSql, /current_question,[\s\S]+round_id,[\s\S]+answer_deadline,[\s\S]+answer_count/i);
  assert.doesNotMatch(migrationSql, /create trigger[^;]+on public\.roomroast_answers/i);
  assert.doesNotMatch(realtimeMigration, /add table public\.roomroast_answers/i);
  assert.match(realtimeClient, /onPayload[\s\S]+requestRefresh\(\)/i);
  assert.match(gameUi, /createLobbyRealtimeController[\s\S]+multiplayerRoomClient\.getGameState/i);
  assert.doesNotMatch(gameUi, /payload\.(?:answer|score|phase)|onPayload/);
});

test("production game UI never mutates authoritative score, phase, timer, or answer correctness", () => {
  const gameUi = readFileSync("components/multiplayer-game.tsx", "utf8");
  const lobbyUi = readFileSync("components/multiplayer-lobby.tsx", "utf8");
  const route = readFileSync("app/room/[code]/page.tsx", "utf8");
  assert.match(lobbyUi, /room\.phase !== "lobby"[\s\S]+MultiplayerGame/);
  assert.match(gameUi, /multiplayerRoomClient\.submitAnswer/);
  assert.match(gameUi, /multiplayerRoomClient\.advanceGame/);
  assert.match(gameUi, /remainingMs[\s\S]+refreshCoordinator\.current\?\.request/);
  assert.doesNotMatch(gameUi, /localStorage|BroadcastChannel|updateRoom|setScore|setPhase|correctIndex/);
  assert.match(route, /transport === "local-demo"[\s\S]+RoomGame[\s\S]+MultiplayerLobby/);
});

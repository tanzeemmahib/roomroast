import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  roomTransportKindFor,
  type MultiplayerTransport,
} from "../lib/multiplayer/contracts";
import type {
  ParticipantReadableRoom,
  RoomroastPrivateQuestion,
  RoomroastPublicQuestion,
} from "../lib/multiplayer/public-question-types";
import {
  MULTIPLAYER_AUTH_STORAGE_KEY,
  defaultSupabaseAuthStorageKey,
  isMultiplayerSupabaseClientInitialized,
} from "../lib/supabase/multiplayer-client";

const migrationPath = "supabase/migrations/20260712160000_roomroast_multiplayer_foundations.sql";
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

test("migration is additive, isolated, and keeps private data out of Realtime", () => {
  const sql = readFileSync(migrationPath, "utf8");
  for (const table of [
    "roomroast_rooms",
    "roomroast_players",
    "roomroast_public_questions",
    "roomroast_private_questions",
    "roomroast_answers",
    "roomroast_reactions",
  ]) {
    assert.match(sql, new RegExp(`create table public\\.${table}\\b`, "i"));
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`, "i"));
  }

  assert.doesNotMatch(sql, /\b(?:drop|truncate|cascade)\b/i);
  assert.doesNotMatch(sql, /alter table public\.(?:rooms|players|answers|votes)\b/i);
  assert.doesNotMatch(sql, /grant select on table public\.roomroast_private_questions/i);
  assert.doesNotMatch(sql, /add table public\.roomroast_private_questions/i);
  assert.doesNotMatch(sql, /add table public\.roomroast_public_questions/i);
  assert.doesNotMatch(sql, /add table public\.roomroast_answers/i);
  assert.match(sql, /room\.phase = 'reveal'/i);
  assert.match(sql, /revoke all on function public\.roomroast_get_revealed_question/i);
});

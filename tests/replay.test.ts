import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createReplayClient } from "../lib/replay/client";
import {
  parseReplayEvent,
  parseReplayPage,
  type ReplayEvent,
} from "../lib/replay/contracts";
import {
  initialReplayState,
  reduceReplayEvents,
  ReplayReducerError,
} from "../lib/replay/reducer";
import { clampReplayCursor, replayStepDelayMs } from "../lib/replay/playback";

const replayId = "6866ff04-d4f7-4923-b79c-f70dc02dc2e7";
const roundId = "5247c78a-0139-441e-b63d-552e44442de9";
const playerOne = "2bf68cb8-ff83-45b6-b83e-42ff20c1ca8d";
const playerTwo = "55781e38-ccf4-4a5b-9a69-35f70e4bf110";
const eventIds = [
  "bdcc6131-1ad7-4759-9642-40d58f5f0bbc",
  "7cc2473f-97f8-4391-908a-3e51f91cb098",
  "7f6db588-c449-4b24-9526-f1ad6d83f67f",
  "b6aa5e5c-944c-4d69-a614-94d12778968c",
  "e23507fd-85b4-4f96-b199-edee441e9a69",
  "c72be282-9641-40d8-ab64-94b8fb4e5b04",
  "2e56d196-65d6-4501-a2ba-6921c27fa111",
  "25a10bbc-3533-483e-87c2-65174a2fde38",
  "728f53dc-badd-46dc-aa5a-1b40f9b0649e",
  "fb1283b3-fc32-4039-926a-c3faa6ab893c",
  "da991aef-b760-49e8-8c7b-9bb40dbc7ad7",
  "0c0b053e-d7ae-49de-a693-eb15997e11bb",
] as const;

function event(
  sequence: number,
  eventType: ReplayEvent["eventType"],
  metadata: ReplayEvent["metadata"],
  input: { actorId?: string | null; round?: string | null } = {},
): ReplayEvent {
  return {
    eventId: eventIds[sequence - 1]!,
    schemaVersion: 1,
    eventType,
    replayId,
    roundId: input.round === undefined ? roundId : input.round,
    serverTimestamp: new Date(
      Date.parse("2026-07-25T20:00:00.000Z") + sequence * 1_000,
    ).toISOString(),
    serverSequence: sequence,
    actorId: input.actorId ?? null,
    correlationId: roundId,
    causationId: null,
    metadata,
  };
}

function completedMatchEvents(): ReplayEvent[] {
  return [
    event(1, "room.created", {
      quizTitle: "Deterministic Quiz",
      settings: { timePerQuestion: 20 },
      createdAt: "2026-07-25T19:59:00.000Z",
    }, { round: null }),
    event(2, "player.joined", {
      playerId: playerOne,
      displayName: "Host",
      avatarId: "fire",
      joinedAt: "2026-07-25T19:59:01.000Z",
      isBot: false,
    }, { actorId: playerOne, round: null }),
    event(3, "player.joined", {
      playerId: playerTwo,
      displayName: "Player",
      avatarId: "star",
      joinedAt: "2026-07-25T19:59:02.000Z",
      isBot: false,
    }, { actorId: playerTwo, round: null }),
    event(4, "game.started", {
      questionIndex: 0,
      totalQuestions: 1,
      startedAt: "2026-07-25T20:00:04.000Z",
    }),
    event(5, "round.started", {
      questionIndex: 0,
      questionStartedAt: "2026-07-25T20:00:05.000Z",
      answerDeadline: "2026-07-25T20:00:25.000Z",
      eligiblePlayerCount: 2,
    }),
    event(6, "question.presented", {
      questionIndex: 0,
      prompt: "Which answer is correct?",
      choices: ["Alpha", "Beta", "Gamma", "Delta"],
      timeLimitSeconds: 20,
      publicMedia: null,
    }),
    event(7, "answer.accepted", {
      questionIndex: 0,
      choiceIndex: 1,
      answeredAt: "2026-07-25T20:00:08.000Z",
      responseMs: 3_000,
    }, { actorId: playerOne }),
    event(8, "answer.accepted", {
      questionIndex: 0,
      choiceIndex: 0,
      answeredAt: "2026-07-25T20:00:09.000Z",
      responseMs: 4_000,
    }, { actorId: playerTwo }),
    event(9, "score.changed", {
      playerId: playerOne,
      previousScore: 0,
      score: 1_000,
      delta: 1_000,
      correctCount: 1,
      streak: 1,
    }, { actorId: playerOne }),
    event(10, "round.completed", {
      questionIndex: 0,
      resolvedAt: "2026-07-25T20:00:10.000Z",
      correctAnswerIndex: 1,
      results: [
        {
          playerId: playerOne,
          choiceIndex: 1,
          isCorrect: true,
          pointsAwarded: 1_000,
          responseMs: 3_000,
          scoreAfter: 1_000,
        },
        {
          playerId: playerTwo,
          choiceIndex: 0,
          isCorrect: false,
          pointsAwarded: 0,
          responseMs: 4_000,
          scoreAfter: 0,
        },
      ],
    }),
    event(11, "voice.joined", {
      status: "active",
      joinedAt: "2026-07-25T20:00:11.000Z",
    }, { actorId: playerOne }),
    event(12, "game.completed", {
      completedAt: "2026-07-25T20:00:12.000Z",
      leaderboard: [
        {
          playerId: playerOne,
          displayName: "Host",
          avatarId: "fire",
          score: 1_000,
          correctCount: 1,
          totalResponseMs: 3_000,
        },
        {
          playerId: playerTwo,
          displayName: "Player",
          avatarId: "star",
          score: 0,
          correctCount: 0,
          totalResponseMs: 4_000,
        },
      ],
    }),
  ];
}

test("replay event and page validators accept only exact sanitized version-one data", () => {
  const events = completedMatchEvents();
  assert.deepEqual(parseReplayEvent(events[0]), events[0]);
  assert.equal(parseReplayEvent({ ...events[0], roomId: replayId }), null);
  assert.equal(parseReplayEvent({ ...events[0], schemaVersion: 2 }), null);
  assert.equal(parseReplayEvent({
    ...events[0],
    metadata: { accessToken: "forbidden" },
  }), null);

  const page = {
    replayId,
    accessMode: "public",
    quizTitle: "Deterministic Quiz",
    startedAt: "2026-07-25T20:00:00.000Z",
    completedAt: "2026-07-25T20:01:00.000Z",
    eventCount: events.length,
    events,
    nextSequence: events.length,
    hasMore: false,
    canShare: false,
    activeShareId: null,
  };
  assert.deepEqual(parseReplayPage(page), page);
  assert.equal(parseReplayPage({ ...page, roomId: replayId }), null);
  assert.equal(parseReplayPage({ ...page, events: [...events].reverse() }), null);
});

test("replay reducer is pure, deterministic, and defers correctness until reveal", () => {
  const events = completedMatchEvents();
  const initial = initialReplayState(replayId, "Loading");
  const beforeReveal = reduceReplayEvents(initial, events.slice(0, 9));
  assert.equal(beforeReveal.phase, "question");
  assert.deepEqual(beforeReveal.players.map((player) => player.score), [0, 0]);
  assert.deepEqual(
    beforeReveal.currentRound?.answers.map((answer) => answer.correct),
    [null, null],
  );
  assert.equal(initial.lastSequence, 0);

  const first = reduceReplayEvents(initial, events);
  const second = reduceReplayEvents(initial, events);
  assert.deepEqual(first, second);
  assert.equal(first.phase, "completed");
  assert.deepEqual(first.leaderboard, [playerOne, playerTwo]);
  assert.deepEqual(first.players.map((player) => player.score), [1_000, 0]);
  assert.equal(first.currentRound?.correctAnswerIndex, 1);
  assert.deepEqual(
    first.currentRound?.answers.map((answer) => answer.correct),
    [true, false],
  );
  assert.equal(first.markers.some((marker) => marker.eventType === "voice.joined"), true);
});

test("replay reducer rejects gaps, duplicate answers, and invalid transitions", () => {
  const events = completedMatchEvents();
  assert.throws(
    () => reduceReplayEvents(
      initialReplayState(replayId, "Quiz"),
      [events[0]!, events[2]!],
    ),
    (error) =>
      error instanceof ReplayReducerError &&
      error.code === "REPLAY_SEQUENCE_INVALID",
  );
  assert.throws(
    () => reduceReplayEvents(
      initialReplayState(replayId, "Quiz"),
      [
        ...events.slice(0, 8),
        { ...events[8]!, eventType: "answer.accepted", actorId: playerOne },
      ],
    ),
    (error) =>
      error instanceof ReplayReducerError &&
      error.code === "REPLAY_EVENT_ORDER_INVALID",
  );
  assert.throws(
    () => reduceReplayEvents(
      initialReplayState(replayId, "Quiz"),
      [{ ...events[0]!, eventType: "game.completed" }],
    ),
    ReplayReducerError,
  );
});

test("replay playback timing and cursors are deterministic and bounded", () => {
  const events = completedMatchEvents();
  assert.equal(replayStepDelayMs(events[0]!, events[1]!, 1, false), 1_000);
  assert.equal(replayStepDelayMs(events[0]!, {
    ...events[1]!,
    serverTimestamp: "2026-07-25T20:01:00.000Z",
  }, 2, false), 1_250);
  assert.equal(replayStepDelayMs(events[0]!, events[1]!, 2, true), 250);
  assert.equal(clampReplayCursor(-20, events.length), 0);
  assert.equal(clampReplayCursor(50, events.length), events.length);
});

test("replay client authenticates participant access and never authenticates public shares", async () => {
  const events = completedMatchEvents();
  let authCalls = 0;
  const rpcCalls: Array<{ name: string; args: object }> = [];
  const client = createReplayClient({
    async getAuthenticatedUserId() {
      authCalls += 1;
      return { userId: playerOne, error: null };
    },
    async rpc(name, args) {
      rpcCalls.push({ name, args });
      return {
        error: null,
        data: {
          replayId,
          accessMode: name === "roomroast_get_replay" &&
            (args as { p_share_id: string | null }).p_share_id
            ? "public"
            : "participant",
          quizTitle: "Deterministic Quiz",
          startedAt: "2026-07-25T20:00:00.000Z",
          completedAt: "2026-07-25T20:01:00.000Z",
          eventCount: events.length,
          events,
          nextSequence: events.length,
          hasMore: false,
          canShare: false,
          activeShareId: null,
        },
      };
    },
  });
  assert.equal((await client.loadParticipant(replayId)).ok, true);
  assert.equal(authCalls, 1);
  assert.equal((await client.loadPublic(replayId)).ok, true);
  assert.equal(authCalls, 1);
  assert.deepEqual(rpcCalls[1]?.args, {
    p_match_id: null,
    p_share_id: replayId,
    p_after_sequence: 0,
    p_limit: 200,
  });
});

test("replay migration enforces participant/share authorization and private projections", () => {
  const replaySql = readFileSync(
    "supabase/migrations/20260725140000_roomroast_replays.sql",
    "utf8",
  );
  const eventSql = readFileSync(
    "supabase/migrations/20260725120000_roomroast_domain_events.sql",
    "utf8",
  );
  assert.match(replaySql, /create table public\.roomroast_replay_shares/i);
  assert.match(replaySql, /roomroast_player_identities[\s\S]+auth\.uid\(\)/i);
  assert.match(replaySql, /share\.expires_at operator\(pg_catalog\.>\) pg_catalog\.now\(\)/i);
  assert.match(replaySql, /room\.status operator\(pg_catalog\.=\) 'completed'/i);
  assert.match(replaySql, /limit v_limit/i);
  assert.match(replaySql, /v_limit operator\(pg_catalog\.>\) 200/i);
  assert.match(replaySql, /'metadata', case[\s\S]+metadata operator\(pg_catalog\.-\) array\['code', 'quizId'\]/i);
  assert.match(replaySql, /metadata operator\(pg_catalog\.-\) 'voiceSessionId'/i);
  assert.doesNotMatch(replaySql, /'roomId'[\s,]/i);
  assert.match(replaySql, /revoke all privileges on table public\.roomroast_replay_shares from authenticated/i);
  assert.match(replaySql, /grant execute on function public\.roomroast_get_replay[\s\S]+to anon/i);
  assert.match(replaySql, /ROOMROAST_NOT_HOST/i);
  assert.match(eventSql, /completed_sequence pg_catalog\.bigint/i);
  assert.match(eventSql, /p_event_type operator\(pg_catalog\.=\) 'game\.completed'[\s\S]+completed_sequence = v_sequence/i);
});

test("replay routes expose complete accessible controls without trusting snapshots", () => {
  const viewer = readFileSync("components/replay/replay-viewer.tsx", "utf8");
  const route = readFileSync("app/replay/[id]/page.tsx", "utf8");
  for (const label of [
    "Play replay",
    "Pause replay",
    "Previous",
    "Next",
    "Restart",
    "Replay timeline",
    "Speed",
    "Event details",
  ]) {
    assert.match(viewer, new RegExp(label, "i"));
  }
  assert.match(viewer, /reduceReplayEvents/i);
  assert.match(viewer, /Sealed until the round reveal/i);
  assert.match(route, /query\.share === "1"/i);
  assert.doesNotMatch(viewer, /dangerouslySetInnerHTML|localStorage|BroadcastChannel/i);
});

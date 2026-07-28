import { expect, test, type Page } from "@playwright/test";

const supabaseOrigin = "https://roomroast-e2e.supabase.co";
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

function replayEvent(
  sequence: number,
  eventType: string,
  metadata: Record<string, unknown>,
  actorId: string | null = null,
) {
  return {
    eventId: eventIds[sequence - 1],
    schemaVersion: 1,
    eventType,
    replayId,
    roundId: sequence < 4 ? null : roundId,
    serverTimestamp: new Date(
      Date.parse("2026-07-25T20:00:00.000Z") + sequence * 1_000,
    ).toISOString(),
    serverSequence: sequence,
    actorId,
    correlationId: roundId,
    causationId: null,
    metadata,
  };
}

function completedReplay() {
  const events = [
    replayEvent(1, "room.created", {
      quizTitle: "Deterministic Quiz",
      settings: { timePerQuestion: 20 },
      createdAt: "2026-07-25T19:59:00.000Z",
    }),
    replayEvent(2, "player.joined", {
      playerId: playerOne,
      displayName: "Host",
      avatarId: "fire",
      joinedAt: "2026-07-25T19:59:01.000Z",
      isBot: false,
    }, playerOne),
    replayEvent(3, "player.joined", {
      playerId: playerTwo,
      displayName: "Player",
      avatarId: "star",
      joinedAt: "2026-07-25T19:59:02.000Z",
      isBot: false,
    }, playerTwo),
    replayEvent(4, "game.started", {
      questionIndex: 0,
      totalQuestions: 1,
      startedAt: "2026-07-25T20:00:04.000Z",
    }),
    replayEvent(5, "round.started", {
      questionIndex: 0,
      questionStartedAt: "2026-07-25T20:00:05.000Z",
      answerDeadline: "2026-07-25T20:00:25.000Z",
      eligiblePlayerCount: 2,
    }),
    replayEvent(6, "question.presented", {
      questionIndex: 0,
      prompt: "Which answer is correct?",
      choices: ["Alpha", "Beta", "Gamma", "Delta"],
      timeLimitSeconds: 20,
      publicMedia: null,
    }),
    replayEvent(7, "answer.accepted", {
      questionIndex: 0,
      choiceIndex: 1,
      answeredAt: "2026-07-25T20:00:08.000Z",
      responseMs: 3_000,
    }, playerOne),
    replayEvent(8, "answer.accepted", {
      questionIndex: 0,
      choiceIndex: 0,
      answeredAt: "2026-07-25T20:00:09.000Z",
      responseMs: 4_000,
    }, playerTwo),
    replayEvent(9, "score.changed", {
      playerId: playerOne,
      previousScore: 0,
      score: 1_000,
      delta: 1_000,
      correctCount: 1,
      streak: 1,
    }, playerOne),
    replayEvent(10, "round.completed", {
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
    replayEvent(11, "voice.joined", {
      status: "active",
      joinedAt: "2026-07-25T20:00:11.000Z",
    }, playerOne),
    replayEvent(12, "game.completed", {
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
  return {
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
}

async function installAuthenticatedSession(page: Page) {
  await page.addInitScript(({ storageKey, userId }) => {
    window.localStorage.setItem("roomroast:intro-complete", "1");
    window.localStorage.setItem(storageKey, JSON.stringify({
      access_token: "e2e-access-token",
      refresh_token: "e2e-refresh-token",
      token_type: "bearer",
      expires_in: 3_600,
      expires_at: Math.floor(Date.now() / 1_000) + 3_600,
      user: {
        id: userId,
        aud: "authenticated",
        role: "authenticated",
        email: "spectator@example.test",
        app_metadata: { provider: "email", providers: ["email"] },
        user_metadata: { display_name: "Watcher" },
        identities: [],
        created_at: "2026-07-25T19:00:00.000Z",
      },
    }));
  }, {
    storageKey: "sb-roomroast-e2e-auth-token",
    userId: playerOne,
  });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("roomroast:intro-complete", "1");
  });
});

test("public replay reconstructs a deterministic completed fixture", async ({
  page,
}) => {
  await page.route(
    `${supabaseOrigin}/rest/v1/rpc/roomroast_get_replay`,
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(completedReplay()),
      });
    },
  );

  await page.goto(`/replay/${replayId}?share=1`);
  await expect(
    page.getByRole("heading", { name: "Deterministic Quiz" }),
  ).toBeVisible();
  await page.getByLabel("Replay timeline").fill("12");
  await expect(page.getByText("Event 12 of 12")).toBeVisible();
  const scoreboard = page.getByRole("complementary");
  await expect(scoreboard.getByRole("heading", { name: "Scoreboard" }))
    .toBeVisible();
  await expect(scoreboard.getByText("1,000", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Restart" }).click();
  await expect(page.getByText("Event 0 of 12")).toBeVisible();
});

test("spectator projection renders read-only controls", async ({ page }) => {
  await installAuthenticatedSession(page);
  await page.route(
    `${supabaseOrigin}/rest/v1/rpc/roomroast_get_spectator_state`,
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          spectator: {
            id: playerOne,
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
            hostPlayerId: playerTwo,
            spectatorCount: 1,
            players: [
              {
                id: playerTwo,
                nickname: "Host",
                avatarId: "blaze",
                connectionState: "connected",
                score: 100,
                correctCount: 1,
                joinedAt: 1_753_473_500_000,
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
              eventId: replayId,
              eventType: "round.started",
              displayName: null,
              serverTimestamp: "2026-07-25T20:00:00+00:00",
            }],
          },
        }),
      });
    },
  );

  await page.goto("/spectate/ABC234");
  await expect(page.getByText("Spectator", { exact: true })).toBeVisible();
  await expect(page.getByText("What is safely public?", { exact: true }))
    .toBeVisible();
  await expect(
    page.getByRole("button", {
      name: /answer|submit|start|advance|score|remove/i,
    }),
  ).toHaveCount(0);
  await expect(page.getByText(/spectators are read-only/i)).toBeVisible();
});

test("production progression defaults to private and public rankings are opt-in", async ({
  page,
}) => {
  await page.route(
    `${supabaseOrigin}/rest/v1/rpc/roomroast_get_progression_leaderboard`,
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          metric: "total_score",
          period: "all_time",
          periodStartedAt: null,
          entries: [],
          nextAfterRank: null,
        }),
      });
    },
  );

  await page.goto("/profile");
  await expect(
    page.getByRole("heading", { name: "Account required" }),
  ).toBeVisible();
  await expect(page.getByText(/private by default/i)).toBeVisible();
  await page.goto("/leaderboard");
  await expect(
    page.getByRole("heading", { name: "No public results yet." }),
  ).toBeVisible();
  await expect(page.getByText(/explicitly make their profile public/i))
    .toBeVisible();
});

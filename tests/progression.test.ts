import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  parseProgressionLeaderboard,
  parseProgressionProfile,
  type ProgressionLeaderboard,
  type ProgressionProfile,
} from "../lib/progression/contracts";
import { createProgressionClient } from "../lib/progression/client";
import {
  levelForXp,
  XP_AWARDS,
  xpProgress,
  xpThresholdForLevel,
} from "../lib/progression/rules";

const migrationPath =
  "supabase/migrations/20260725180000_roomroast_progression.sql";
const sql = readFileSync(migrationPath, "utf8");
const authUserId = "2bf68cb8-ff83-45b6-b83e-42ff20c1ca8d";
const publicId = "55781e38-ccf4-4a5b-9a69-35f70e4bf110";
const matchId = "6866ff04-d4f7-4923-b79c-f70dc02dc2e7";

function profile(): ProgressionProfile {
  return {
    publicId,
    displayName: "Ada",
    avatarId: "brain",
    publicProfile: false,
    totalXp: 175,
    level: 2,
    gamesCompleted: 1,
    wins: 1,
    totalScore: 1_000,
    correctAnswers: 3,
    achievements: [{
      code: "first_game",
      version: 1,
      title: "First Game",
      description: "Complete your first authoritative multiplayer match.",
      icon: "game",
      unlockedAt: "2026-07-25T20:00:00+00:00",
    }],
    recentMatches: [{
      matchId,
      quizTitle: "Production Quiz",
      rank: 1,
      score: 1_000,
      correctCount: 3,
      totalQuestions: 3,
      isHost: true,
      completedAt: "2026-07-25T20:00:00+00:00",
    }],
  };
}

function leaderboard(): ProgressionLeaderboard {
  return {
    metric: "total_score",
    period: "all_time",
    periodStartedAt: null,
    entries: [{
      rank: 1,
      publicId,
      displayName: "Ada",
      avatarId: "brain",
      level: 2,
      gamesCompleted: 1,
      wins: 1,
      totalScore: 1_000,
      metricValue: 1_000,
    }],
    nextAfterRank: null,
  };
}

test("progression XP and level rules are deterministic and bounded", () => {
  assert.deepEqual(XP_AWARDS, {
    match_completed: 100,
    match_win: 50,
    reliable_player: 25,
    host_completed: 25,
  });
  assert.equal(levelForXp(-1), 1);
  assert.equal(levelForXp(0), 1);
  assert.equal(levelForXp(99), 1);
  assert.equal(levelForXp(100), 2);
  assert.equal(levelForXp(399), 2);
  assert.equal(levelForXp(400), 3);
  assert.equal(xpThresholdForLevel(4), 900);
  assert.deepEqual(xpProgress(175), {
    level: 2,
    currentThreshold: 100,
    nextThreshold: 400,
    progress: 0.25,
  });
});

test("progression contracts accept exact public projections and reject identity leakage", () => {
  assert.deepEqual(parseProgressionProfile(profile()), profile());
  assert.deepEqual(parseProgressionLeaderboard(leaderboard()), leaderboard());
  assert.equal(parseProgressionProfile({
    ...profile(),
    authUserId,
  }), null);
  assert.equal(parseProgressionProfile({
    ...profile(),
    email: "private@example.test",
  }), null);
  assert.equal(parseProgressionLeaderboard({
    ...leaderboard(),
    entries: [{
      ...leaderboard().entries[0],
      accessToken: "never-allowed",
    }],
  }), null);
  assert.equal(parseProgressionLeaderboard({
    ...leaderboard(),
    entries: [
      { ...leaderboard().entries[0], rank: 2 },
      { ...leaderboard().entries[0], publicId: matchId, rank: 1 },
    ],
  }), null);
});

test("private profile RPC authenticates before use and sends no caller identity", async () => {
  const calls: Array<{ name: string; args: object }> = [];
  const client = createProgressionClient({
    async getAuthenticatedUserId() {
      return { userId: authUserId, error: null };
    },
    async rpc(name, args) {
      calls.push({ name, args });
      return { data: profile(), error: null };
    },
  });
  assert.deepEqual(await client.getMyProfile(), {
    ok: true,
    data: profile(),
  });
  assert.deepEqual(calls, [{
    name: "roomroast_get_my_profile",
    args: {},
  }]);
  assert.doesNotMatch(JSON.stringify(calls), /auth_user|user_id|email|token/i);
});

test("unauthenticated profile requests stop before RPC", async () => {
  let rpcCalls = 0;
  const client = createProgressionClient({
    async getAuthenticatedUserId() {
      return { userId: null, error: null };
    },
    async rpc() {
      rpcCalls += 1;
      return { data: null, error: null };
    },
  });
  assert.deepEqual(await client.getMyProfile(), {
    ok: false,
    error: { code: "PROGRESSION_AUTH_REQUIRED", retryable: false },
  });
  assert.equal(rpcCalls, 0);
});

test("profile updates are bounded and identity remains server-derived", async () => {
  const calls: Array<{ name: string; args: object }> = [];
  const client = createProgressionClient({
    async getAuthenticatedUserId() {
      return { userId: authUserId, error: null };
    },
    async rpc(name, args) {
      calls.push({ name, args });
      return { data: { ...profile(), publicProfile: true }, error: null };
    },
  });
  const result = await client.updateMyProfile({
    displayName: " Ada ",
    avatarId: "brain",
    publicProfile: true,
  });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, [{
    name: "roomroast_update_my_profile",
    args: {
      p_display_name: "Ada",
      p_avatar_id: "brain",
      p_public_profile: true,
    },
  }]);
  assert.deepEqual(await client.updateMyProfile({
    displayName: "A",
    avatarId: "attacker-avatar",
    publicProfile: true,
  }), {
    ok: false,
    error: { code: "PROGRESSION_INVALID_REQUEST", retryable: false },
  });
  assert.equal(calls.length, 1);
});

test("public leaderboard is paginated without invoking user authentication", async () => {
  let authenticationCalls = 0;
  const calls: Array<{ name: string; args: object }> = [];
  const client = createProgressionClient({
    async getAuthenticatedUserId() {
      authenticationCalls += 1;
      return { userId: null, error: null };
    },
    async rpc(name, args) {
      calls.push({ name, args });
      return { data: leaderboard(), error: null };
    },
  });
  assert.equal((await client.getLeaderboard({
    metric: "total_score",
    period: "all_time",
    limit: 25,
  })).ok, true);
  assert.equal(authenticationCalls, 0);
  assert.deepEqual(calls, [{
    name: "roomroast_get_progression_leaderboard",
    args: {
      p_metric: "total_score",
      p_period: "all_time",
      p_after_rank: 0,
      p_limit: 25,
    },
  }]);
});

test("progression storage is private, idempotent, and awarded from completion events", () => {
  for (const table of [
    "roomroast_profiles",
    "roomroast_profile_stats",
    "roomroast_match_participation",
    "roomroast_xp_ledger",
    "roomroast_achievement_unlocks",
  ]) {
    assert.match(
      sql,
      new RegExp(`alter table public\\.${table} enable row level security`, "i"),
    );
    assert.match(
      sql,
      new RegExp(
        `revoke all privileges on table public\\.${table} from authenticated`,
        "i",
      ),
    );
  }
  assert.match(sql, /unique \(auth_user_id, source_event_id, reason_code\)/i);
  assert.match(
    sql,
    /unique \(auth_user_id, achievement_code, achievement_version\)/i,
  );
  assert.match(sql, /if new\.event_type[\s\S]+?'game\.completed'/i);
  assert.match(sql, /v_total_questions[\s\S]+?operator\(pg_catalog\.<\) 2/i);
  assert.match(sql, /v_participant_count[\s\S]+?operator\(pg_catalog\.<\) 2/i);
  assert.match(
    sql,
    /after insert on public\.roomroast_domain_events[\s\S]+?roomroast_process_completed_match_progression/i,
  );
});

test("XP, achievements, and leaderboard authority cannot be supplied by browser roles", () => {
  assert.match(
    sql,
    /revoke all on function public\.roomroast_award_xp[\s\S]+?from authenticated/i,
  );
  assert.match(
    sql,
    /revoke all on function public\.roomroast_unlock_achievement[\s\S]+?from authenticated/i,
  );
  assert.doesNotMatch(
    sql,
    /grant execute on function public\.roomroast_(?:award_xp|unlock_achievement)[\s\S]+?to authenticated/i,
  );
  assert.match(sql, /profile\.public_profile/i);
  assert.match(sql, /'publicId', page\.public_id/i);
  assert.doesNotMatch(sql, /'authUserId'|'email'/i);
  assert.match(sql, /p_limit not between 1 and 50/i);
  assert.match(sql, /row_number\(\) over/i);
  assert.match(sql, /base\.public_id/i);
});

test("production profile and leaderboard are isolated from local demo authority", () => {
  const profilePage = readFileSync(
    "components/account/profile-page.tsx",
    "utf8",
  );
  const leaderboardPage = readFileSync(
    "components/account/leaderboard-page.tsx",
    "utf8",
  );
  const productionProfile = readFileSync(
    "components/account/production-profile.tsx",
    "utf8",
  );
  const productionLeaderboard = readFileSync(
    "components/account/production-leaderboard.tsx",
    "utf8",
  );
  assert.match(profilePage, /mode === "supabase"/);
  assert.match(profilePage, /<ProductionProfile/);
  assert.match(leaderboardPage, /isSupabaseConfigured/);
  assert.match(leaderboardPage, /<ProductionLeaderboard/);
  assert.doesNotMatch(productionProfile, /localStorage|getResults|getQuizzes/);
  assert.doesNotMatch(productionLeaderboard, /localStorage|getResults/);
  assert.match(productionProfile, /browserProgressionClient\.getMyProfile/);
  assert.match(
    productionLeaderboard,
    /browserProgressionClient\.getLeaderboard/,
  );
});

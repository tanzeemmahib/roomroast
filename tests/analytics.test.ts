import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  parseAnalyticsApiResponse,
  parseAnalyticsDashboard,
  validateClientAnalyticsEvent,
  type AnalyticsDashboard,
} from "../lib/analytics/contracts";
import {
  ANALYTICS_METRIC_DEFINITIONS,
  dateRangeIsValid,
  percent,
} from "../lib/analytics/metric-definitions";
import { createAnalyticsTelemetryClient } from "../lib/analytics/telemetry-client";
import { createAnalyticsClient } from "../lib/analytics/client";
import { handleAnalyticsDashboardRequest } from "../lib/analytics/server-handler";

const migrationPath =
  "supabase/migrations/20260725160000_roomroast_analytics.sql";
const sql = readFileSync(migrationPath, "utf8");
const userId = "2bf68cb8-ff83-45b6-b83e-42ff20c1ca8d";
const eventId = "55781e38-ccf4-4a5b-9a69-35f70e4bf110";

function dashboard(): AnalyticsDashboard {
  return {
    range: {
      from: "2026-07-01T00:00:00+00:00",
      to: "2026-07-26T00:00:00+00:00",
    },
    generatedAt: "2026-07-25T20:00:00+00:00",
    metrics: {
      roomsCreated: 10,
      gamesStarted: 8,
      gamesCompleted: 6,
      completionRate: 75,
      averagePlayersPerStartedGame: 3.25,
      averageRoundsPerCompletedGame: 4.5,
      medianAnswerTimeMs: 4200,
      returningPlayerRate: 20,
    },
    reconnect: { succeeded: 4, failed: 1, successRate: 80 },
    voice: {
      joinRequested: 8,
      joined: 7,
      joinSuccessRate: 87.5,
      reconnectStarted: 2,
      reconnectSucceeded: 2,
      degraded: 1,
      permissionDenied: 1,
      joinFailed: 1,
    },
    spectator: { joins: 3 },
    replay: { opens: 4 },
    ai: {
      requested: 5,
      produced: 4,
      rejected: 1,
      fallbacks: 1,
      medianLatencyMs: 780,
    },
    dailyFunnel: [{
      date: "2026-07-25",
      roomsCreated: 3,
      gamesStarted: 2,
      gamesCompleted: 1,
    }],
    popularModes: [{ mode: "classic", gamesCreated: 6 }],
    errors: [{ eventType: "join.failed", category: "full", count: 2 }],
    health: {
      canonicalEventsLast24Hours: 32,
      clientFailuresLast24Hours: 2,
      latestCanonicalEventAt: "2026-07-25T19:59:00+00:00",
    },
  };
}

test("analytics metric definitions are explicit and calculations are deterministic", () => {
  assert.equal(percent(3, 4), 75);
  assert.equal(percent(1, 3), 33.33);
  assert.equal(percent(3, 0), 0);
  assert.match(ANALYTICS_METRIC_DEFINITIONS.completionRate, /canonical/i);
  assert.match(ANALYTICS_METRIC_DEFINITIONS.replayUsage, /anonymous/i);
  assert.match(ANALYTICS_METRIC_DEFINITIONS.returningPlayerRate, /30 days/i);
  const now = new Date("2026-07-25T20:00:00.000Z");
  assert.equal(dateRangeIsValid(
    new Date("2026-07-01T00:00:00.000Z"),
    now,
    now,
  ), true);
  assert.equal(dateRangeIsValid(
    new Date("2025-01-01T00:00:00.000Z"),
    now,
    now,
  ), false);
});

test("analytics dashboard validator accepts exact aggregates and rejects raw data", () => {
  assert.deepEqual(parseAnalyticsDashboard(dashboard()), dashboard());
  assert.equal(parseAnalyticsDashboard({
    ...dashboard(),
    rawEvents: [{ metadata: { answer: 2 } }],
  }), null);
  assert.equal(parseAnalyticsDashboard({
    ...dashboard(),
    metrics: { ...dashboard().metrics, completionRate: 101 },
  }), null);
  assert.deepEqual(parseAnalyticsApiResponse({
    ok: true,
    data: dashboard(),
  }), { ok: true, data: dashboard() });
});

test("client telemetry has an exact event and category allowlist", () => {
  assert.deepEqual(validateClientAnalyticsEvent({
    eventId,
    eventType: "join.failed",
    category: "full",
    roomCode: "ABC234",
    durationMs: 250,
  }), {
    eventId,
    eventType: "join.failed",
    category: "full",
    roomCode: "ABC234",
    durationMs: 250,
  });
  assert.equal(validateClientAnalyticsEvent({
    eventId,
    eventType: "join.failed",
    category: "attacker-controlled-category",
  }), null);
  assert.equal(validateClientAnalyticsEvent({
    eventId,
    eventType: "replay.opened",
    category: "participant",
    durationMs: 999_999,
  }), null);
});

test("telemetry derives authentication before RPC and sends no caller identity", async () => {
  const calls: Array<{ name: string; args: object }> = [];
  const client = createAnalyticsTelemetryClient({
    async getAuthenticatedUserId() {
      return { userId, error: null };
    },
    async rpc(name, args) {
      calls.push({ name, args });
      return { data: { accepted: true, duplicate: false }, error: null };
    },
  });
  const result = await client.record({
    eventId,
    eventType: "voice.permission.denied",
    category: "denied",
    roomCode: "ABC234",
  });
  assert.deepEqual(result, {
    ok: true,
    data: { accepted: true, duplicate: false },
  });
  assert.deepEqual(calls, [{
    name: "roomroast_record_client_analytics",
    args: {
      p_event_id: eventId,
      p_event_type: "voice.permission.denied",
      p_category: "denied",
      p_room_code: "ABC234",
      p_duration_ms: null,
    },
  }]);
  assert.doesNotMatch(JSON.stringify(calls), /auth_user|email|access_token/i);
});

test("unauthenticated telemetry is rejected before RPC", async () => {
  let rpcCalls = 0;
  const client = createAnalyticsTelemetryClient({
    async getAuthenticatedUserId() {
      return { userId: null, error: null };
    },
    async rpc() {
      rpcCalls += 1;
      return { data: null, error: null };
    },
  });
  assert.deepEqual(await client.record({
    eventId,
    eventType: "replay.opened",
    category: "participant",
  }), { ok: false, error: "unauthenticated" });
  assert.equal(rpcCalls, 0);
});

test("analytics HTTP client sends only a bearer token and validates output", async () => {
  const calls: Array<{ input: string; init: RequestInit }> = [];
  const client = createAnalyticsClient({
    async getAccessToken() {
      return { accessToken: "verified-access-token", error: null };
    },
    async fetch(input, init) {
      calls.push({ input, init });
      return Response.json({ ok: true, data: dashboard() });
    },
  });
  const result = await client.getDashboard({
    from: new Date("2026-07-01T00:00:00.000Z"),
    to: new Date("2026-07-26T00:00:00.000Z"),
  });
  assert.equal(result.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.init.method, "GET");
  assert.deepEqual(calls[0]!.init.headers, {
    Authorization: "Bearer verified-access-token",
    Accept: "application/json",
  });
  assert.doesNotMatch(calls[0]!.input, /user|email|token/i);
});

test("analytics handler authenticates and authorizes before range or data access", async () => {
  let dataCalls = 0;
  let adminCalls = 0;
  const request = new Request(
    "https://roomroast.test/api/internal/analytics?from=invalid",
  );
  const unauthenticated = await handleAnalyticsDashboardRequest(request, {
    authenticateRequest: async () => null,
    isAdmin: () => {
      adminCalls += 1;
      return true;
    },
    loadDashboard: async () => {
      dataCalls += 1;
      return dashboard();
    },
  });
  assert.equal(unauthenticated.status, 401);
  assert.equal(adminCalls, 0);
  assert.equal(dataCalls, 0);

  const forbidden = await handleAnalyticsDashboardRequest(request, {
    authenticateRequest: async () => ({
      userId,
      accessToken: "never-returned",
    }),
    isAdmin: () => false,
    loadDashboard: async () => {
      dataCalls += 1;
      return dashboard();
    },
  });
  assert.equal(forbidden.status, 403);
  assert.equal(dataCalls, 0);
});

test("authorized analytics handler returns only validated aggregates", async () => {
  let loadedRange: { from: string; to: string } | null = null;
  const response = await handleAnalyticsDashboardRequest(
    new Request(
      "https://roomroast.test/api/internal/analytics?from=2026-07-01T00%3A00%3A00.000Z&to=2026-07-26T00%3A00%3A00.000Z",
    ),
    {
      authenticateRequest: async () => ({
        userId,
        accessToken: "never-returned",
      }),
      isAdmin: () => true,
      consumeRateLimit: () => ({ allowed: true, retryAfterSeconds: 0 }),
      now: () => new Date("2026-07-26T00:00:00.000Z"),
      loadDashboard: async (range) => {
        loadedRange = range;
        return dashboard();
      },
    },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(loadedRange, {
    from: "2026-07-01T00:00:00.000Z",
    to: "2026-07-26T00:00:00.000Z",
  });
  assert.deepEqual(await response.json(), { ok: true, data: dashboard() });
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("analytics tables are private, retained, indexed, and identity-derived", () => {
  assert.match(
    sql,
    /alter table public\.roomroast_client_analytics_events enable row level security/i,
  );
  assert.match(
    sql,
    /revoke all privileges on table public\.roomroast_client_analytics_events from authenticated/i,
  );
  assert.match(sql, /roomroast_client_analytics_retention_idx/i);
  assert.match(sql, /interval '90 days'/i);
  const telemetry = sql.match(
    /create function public\.roomroast_record_client_analytics[\s\S]+?\n\$\$;/i,
  )?.[0] ?? "";
  assert.match(telemetry, /auth\.uid\(\)/i);
  assert.match(telemetry, /ROOMROAST_ANALYTICS_RATE_LIMITED/i);
  assert.match(telemetry, /v_recent_count operator\(pg_catalog\.>=\) 60/i);
  assert.doesNotMatch(telemetry, /\bp_auth_user_id\b/i);
  assert.doesNotMatch(telemetry, /\bp_player_id\b/i);
});

test("dashboard aggregation is service-only and does not expose raw event rows", () => {
  assert.match(
    sql,
    /grant execute on function public\.roomroast_get_analytics_dashboard[\s\S]+?to service_role/i,
  );
  assert.match(
    sql,
    /revoke all on function public\.roomroast_get_analytics_dashboard[\s\S]+?from authenticated/i,
  );
  assert.doesNotMatch(
    sql,
    /grant select on (?:table )?public\.roomroast_(?:domain_events|client_analytics_events) to (?:anon|authenticated)/i,
  );
  assert.match(sql, /pg_catalog\.percentile_disc\(0\.5\)/i);
  assert.match(sql, /limit 20/i);
  assert.match(sql, /interval '366 days'/i);
});

test("service credentials remain isolated from browser analytics modules", () => {
  const browserFiles = [
    "lib/analytics/browser-client.ts",
    "lib/analytics/browser-telemetry.ts",
    "lib/analytics/client.ts",
    "lib/analytics/telemetry-client.ts",
    "components/analytics/analytics-dashboard.tsx",
  ].map((path) => readFileSync(path, "utf8")).join("\n");
  assert.doesNotMatch(
    browserFiles,
    /SUPABASE_SERVICE_ROLE_KEY|service-role-dashboard|sb_secret_/i,
  );
  const service = readFileSync(
    "lib/analytics/service-role-dashboard.ts",
    "utf8",
  );
  assert.match(service, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.doesNotMatch(service, /console\.(?:log|error|warn)/);
});

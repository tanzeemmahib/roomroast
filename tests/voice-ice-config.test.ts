import assert from "node:assert/strict";
import test from "node:test";

import {
  authenticateServerRequest,
  bearerAccessToken,
} from "../lib/auth/server-request-auth";
import { handleVoiceIceConfigRequest } from "../lib/voice/ice-config-server";
import { parseVoiceIceConfiguration } from "../lib/voice/validation";

const userId = "2bf68cb8-ff83-45b6-b83e-42ff20c1ca8d";
const sessionId = "55781e38-ccf4-4a5b-9a69-35f70e4bf110";
const accessToken = "verified.access.token.with-enough-characters";

function request(
  body: object = { roomCode: "ABC234", voiceSessionId: sessionId },
  token: string | null = accessToken,
) {
  return new Request("http://localhost/api/voice/ice-config", {
    method: "POST",
    headers: token
      ? {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        }
      : { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("generic server authentication verifies the bearer with existing Supabase semantics", async () => {
  let verifiedToken = "";
  const result = await authenticateServerRequest(request(), {
    verifyAccessToken: async (token) => {
      verifiedToken = token;
      return userId;
    },
  });
  assert.equal(bearerAccessToken(request()), accessToken);
  assert.equal(verifiedToken, accessToken);
  assert.deepEqual(result, { userId, accessToken });
  assert.equal(await authenticateServerRequest(request({}, null), {
    verifyAccessToken: async () => {
      throw new Error("must not run");
    },
  }), null);
});

test("ICE route authenticates before request parsing, membership, or credential generation", async () => {
  let membershipChecks = 0;
  const response = await handleVoiceIceConfigRequest(request({}, null), {
    authenticateRequest: async () => null,
    verifyVoiceSession: async () => {
      membershipChecks += 1;
      return true;
    },
    environment: {
      NODE_ENV: "test",
      VOICE_TURN_SHARED_SECRET: "x".repeat(40),
      VOICE_TURN_URLS: "turn:turn.example.com:3478",
    },
  });
  assert.equal(response.status, 401);
  assert.equal(membershipChecks, 0);
  assert.deepEqual(await response.json(), {
    ok: false,
    error: {
      code: "VOICE_UNAUTHORIZED",
      message: "Sign in to use voice.",
    },
  });
});

test("ICE route rejects caller identity fields and unauthorized voice sessions", async () => {
  let membershipChecks = 0;
  const auth = async () => ({ userId, accessToken });
  const identityResponse = await handleVoiceIceConfigRequest(
    request({ roomCode: "ABC234", voiceSessionId: sessionId, userId: "victim" }),
    {
      authenticateRequest: auth,
      verifyVoiceSession: async () => {
        membershipChecks += 1;
        return true;
      },
      environment: { NODE_ENV: "test" },
    },
  );
  assert.equal(identityResponse.status, 400);
  assert.equal(membershipChecks, 0);

  const forbiddenResponse = await handleVoiceIceConfigRequest(request(), {
    authenticateRequest: auth,
    verifyVoiceSession: async (authentication, input) => {
      membershipChecks += 1;
      assert.equal(authentication.userId, userId);
      assert.equal(authentication.accessToken, accessToken);
      assert.deepEqual(input, { roomCode: "ABC234", voiceSessionId: sessionId });
      return false;
    },
    environment: { NODE_ENV: "test" },
  });
  assert.equal(forbiddenResponse.status, 403);
  assert.equal(membershipChecks, 1);
});

test("authorized production voice receives short-lived opaque TURN credentials", async () => {
  const sharedSecret = "server-only-turn-shared-secret-value-123456789";
  const response = await handleVoiceIceConfigRequest(request(), {
    authenticateRequest: async () => ({ userId, accessToken }),
    verifyVoiceSession: async () => true,
    environment: {
      NODE_ENV: "production",
      VOICE_STUN_URLS: "stun:stun.example.com:3478",
      VOICE_TURN_URLS:
        "turn:turn.example.com:3478?transport=udp,turns:turn.example.com:5349?transport=tcp",
      VOICE_TURN_SHARED_SECRET: sharedSecret,
      VOICE_TURN_CREDENTIAL_TTL_SECONDS: "300",
    },
    now: () => Date.parse("2026-07-25T20:00:00.000Z"),
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const json: unknown = await response.json();
  const configuration = parseVoiceIceConfiguration(json);
  assert.ok(configuration);
  assert.equal(configuration.turnConfigured, true);
  assert.equal(configuration.expiresAt, "2026-07-25T20:05:00.000Z");
  assert.equal(configuration.iceServers.length, 2);
  const serialized = JSON.stringify(json);
  assert.doesNotMatch(serialized, new RegExp(sharedSecret));
  assert.doesNotMatch(serialized, new RegExp(userId));
  assert.doesNotMatch(serialized, new RegExp(sessionId));
  assert.doesNotMatch(serialized, new RegExp(accessToken.replaceAll(".", "\\.")));
});

test("STUN-only fallback is test/development-only and production fails closed", async () => {
  const baseDependencies = {
    authenticateRequest: async () => ({ userId, accessToken }),
    verifyVoiceSession: async () => true,
    now: () => Date.parse("2026-07-25T20:00:00.000Z"),
  };
  const development = await handleVoiceIceConfigRequest(request(), {
    ...baseDependencies,
    environment: { NODE_ENV: "development" },
  });
  assert.equal(development.status, 200);
  const configuration = parseVoiceIceConfiguration(await development.json());
  assert.ok(configuration);
  assert.equal(configuration.turnConfigured, false);

  const production = await handleVoiceIceConfigRequest(request(), {
    ...baseDependencies,
    environment: { NODE_ENV: "production" },
  });
  assert.equal(production.status, 503);
  assert.deepEqual(await production.json(), {
    ok: false,
    error: {
      code: "VOICE_CONFIGURATION_UNAVAILABLE",
      message: "Voice relay configuration is unavailable.",
    },
  });
});

test("ICE route rejects invalid URL and credential configuration without leaking it", async () => {
  const sharedSecret = "unsafe-output-must-never-appear-1234567890";
  const response = await handleVoiceIceConfigRequest(request(), {
    authenticateRequest: async () => ({ userId, accessToken }),
    verifyVoiceSession: async () => true,
    environment: {
      NODE_ENV: "production",
      VOICE_TURN_URLS: "https://not-a-turn-server.example.com",
      VOICE_TURN_SHARED_SECRET: sharedSecret,
    },
  });
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), new RegExp(sharedSecret));
});

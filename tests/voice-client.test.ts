import assert from "node:assert/strict";
import test from "node:test";

import { createVoiceClient, mapVoiceProviderError } from "../lib/voice/client";
import {
  subscribeToVoiceSignals,
  type VoiceSignallingTransport,
} from "../lib/voice/realtime";

const playerId = "2bf68cb8-ff83-45b6-b83e-42ff20c1ca8d";
const sessionId = "55781e38-ccf4-4a5b-9a69-35f70e4bf110";
const otherSessionId = "f80ab246-432c-4c91-857a-41f790e92f8f";
const roomId = "6866ff04-d4f7-4923-b79c-f70dc02dc2e7";
const messageId = "5247c78a-0139-441e-b63d-552e44442de9";
const correlationId = "bdcc6131-1ad7-4759-9642-40d58f5f0bbc";

function voiceState() {
  return {
    roomCode: "ABC234",
    enabled: true,
    roomStatus: "open",
    currentPlayerId: playerId,
    isHost: false,
    restricted: false,
    maxParticipants: 6,
    serverNow: "2026-07-25T20:00:00.000Z",
    session: {
      id: sessionId,
      status: "active",
      expiresAt: "2026-07-25T20:00:45.000Z",
    },
    participants: [{
      playerId,
      voiceSessionId: sessionId,
      nickname: "Player One",
      avatarId: "fire",
      status: "active",
      hostMuted: false,
      isHost: false,
      isSelf: true,
    }],
  };
}

test("voice client authenticates before RPC and sends no caller-controlled player identity", async () => {
  const calls: Array<{ name: string; args: object }> = [];
  const client = createVoiceClient({
    async getAuthenticatedUserId() {
      return { userId: "verified-auth-user", error: null };
    },
    async rpc(name, args) {
      calls.push({ name, args });
      return { data: voiceState(), error: null };
    },
  });

  const result = await client.join({
    roomCode: "abc-234",
    clientInstanceId: correlationId,
  });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, [{
    name: "roomroast_join_voice",
    args: {
      p_room_code: "ABC234",
      p_client_instance_id: correlationId,
    },
  }]);
  assert.doesNotMatch(JSON.stringify(calls), /player|auth_user|email/i);
});

test("voice client rejects unauthenticated and malformed inputs before RPC", async () => {
  let rpcCalls = 0;
  const client = createVoiceClient({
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
    error: { code: "VOICE_AUTH_REQUIRED", retryable: false },
  });
  assert.deepEqual(await client.join({
    roomCode: "invalid",
    clientInstanceId: "caller-controlled",
  }), {
    ok: false,
    error: { code: "VOICE_INVALID_REQUEST", retryable: false },
  });
  assert.equal(rpcCalls, 0);
});

test("voice client validates server projections and sanitizes provider errors", async () => {
  const malformed = createVoiceClient({
    async getAuthenticatedUserId() {
      return { userId: "verified-auth-user", error: null };
    },
    async rpc() {
      return { data: { ...voiceState(), secret: "must-not-pass" }, error: null };
    },
  });
  assert.deepEqual(await malformed.getState("ABC234"), {
    ok: false,
    error: { code: "VOICE_MALFORMED_RESPONSE", retryable: true },
  });

  assert.deepEqual(
    mapVoiceProviderError({ message: "database details ROOMROAST_NOT_HOST stack" }),
    { code: "ROOMROAST_NOT_HOST", retryable: false },
  );
  assert.deepEqual(
    mapVoiceProviderError({ message: "sensitive database failure" }),
    { code: "VOICE_NETWORK_ERROR", retryable: true },
  );
});

test("voice signalling subscription validates, scopes, orders, and expires raw rows", () => {
  let onPayload: (value: unknown) => void = () => {
    throw new Error("voice payload handler was not registered");
  };
  let onStatus: (status: string) => void = () => {
    throw new Error("voice status handler was not registered");
  };
  let unsubscribed = 0;
  const transport: VoiceSignallingTransport = {
    subscribe(input) {
      assert.equal(input.filter, `recipient_session_id=eq.${sessionId}`);
      onPayload = input.onPayload;
      onStatus = input.onStatus;
      return { unsubscribe: () => { unsubscribed += 1; } };
    },
  };
  const signals: number[] = [];
  const statuses: string[] = [];
  const subscription = subscribeToVoiceSignals(transport, sessionId, {
    onSignal: (signal) => signals.push(signal.serverSequence),
    onStatus: (status) => statuses.push(status),
  });
  onStatus("SUBSCRIBED");
  const row = {
    id: messageId,
    schema_version: 1,
    room_id: roomId,
    sender_session_id: otherSessionId,
    recipient_session_id: sessionId,
    kind: "ice-restart",
    payload: {},
    server_sequence: 2,
    correlation_id: correlationId,
    created_at: "2099-07-25T20:00:00.000Z",
    expires_at: "2099-07-25T20:02:00.000Z",
  };
  onPayload(row);
  onPayload(row);
  onPayload({ ...row, id: correlationId, server_sequence: 1 });
  onPayload({ ...row, id: correlationId, recipient_session_id: otherSessionId, server_sequence: 3 });
  onPayload({
    ...row,
    id: correlationId,
    created_at: "2020-01-01T00:00:00.000Z",
    expires_at: "2020-01-01T00:02:00.000Z",
    server_sequence: 3,
  });
  onPayload({ ...row, id: correlationId, server_sequence: 3 });

  assert.deepEqual(signals, [2, 3]);
  assert.deepEqual(statuses, ["subscribed"]);
  subscription.unsubscribe();
  subscription.unsubscribe();
  onPayload({ ...row, id: correlationId, server_sequence: 4 });
  assert.deepEqual(signals, [2, 3]);
  assert.equal(unsubscribed, 1);
});

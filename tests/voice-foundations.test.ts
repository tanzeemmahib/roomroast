import assert from "node:assert/strict";
import test from "node:test";

import { updateAudioActivity } from "../lib/voice/audio-activity";
import {
  VOICE_MAX_PARTICIPANTS,
  VOICE_SCHEMA_VERSION,
} from "../lib/voice/contracts";
import { shouldHandlePushToTalk } from "../lib/voice/push-to-talk";
import { classifyVoiceQuality } from "../lib/voice/quality";
import { VOICE_MAX_RECONNECT_ATTEMPTS, voiceReconnectDelayMs } from "../lib/voice/retry";
import { transitionVoiceState, type VoiceConnectionState } from "../lib/voice/state-machine";
import {
  parseVoiceSignal,
  parseVoiceSignalPayload,
  parseVoiceState,
} from "../lib/voice/validation";

const roomId = "26331fbf-2b77-4f5c-adc2-b69f31b28552";
const ownPlayerId = "af275293-636d-4bce-bdac-17afc6b0296d";
const peerPlayerId = "d60d8e47-7257-4523-ab73-b7cad1a99784";
const ownSessionId = "217f74cc-0029-43c7-aa40-dd352c6491f3";
const peerSessionId = "a63d4b02-9679-46de-af70-5efc1a8b14ed";
const messageId = "21a97708-3366-49ff-b6d5-d42d8ca73199";

test("voice state machine accepts documented transitions and rejects boolean-style shortcuts", () => {
  let state: VoiceConnectionState = { kind: "idle" };
  for (const event of [
    { type: "permission-requested" as const },
    { type: "permission-granted" as const, sessionId: ownSessionId },
    { type: "join-started" as const },
    { type: "joined" as const },
    { type: "quality-degraded" as const, reason: "quality" as const },
    { type: "reconnect-started" as const, attempt: 1 },
    { type: "reconnected" as const },
    { type: "leave-started" as const },
    { type: "left" as const },
  ]) {
    const result = transitionVoiceState(state, event);
    assert.equal(result.ok, true);
    state = result.state;
  }
  assert.deepEqual(state, { kind: "idle" });
  assert.deepEqual(
    transitionVoiceState({ kind: "idle" }, { type: "joined" }),
    {
      ok: false,
      state: { kind: "idle" },
      error: "VOICE_INVALID_STATE_TRANSITION",
    },
  );
});

test("voice signalling validates version, scope, sender, payload, and expiry", () => {
  const signal = {
    id: messageId,
    schemaVersion: VOICE_SCHEMA_VERSION,
    roomId,
    senderSessionId: peerSessionId,
    recipientSessionId: ownSessionId,
    kind: "offer",
    payload: { sdp: "v=0\r\n" },
    serverSequence: 1,
    correlationId: messageId,
    createdAt: "2026-07-25T19:30:00.000Z",
    expiresAt: "2026-07-25T19:32:00.000Z",
  };
  assert.deepEqual(parseVoiceSignal(signal), signal);
  assert.equal(parseVoiceSignal({ ...signal, senderPlayerId: peerPlayerId }), null);
  assert.equal(parseVoiceSignal({ ...signal, schemaVersion: 2 }), null);
  assert.equal(parseVoiceSignal({ ...signal, expiresAt: signal.createdAt }), null);
  const candidate = parseVoiceSignalPayload("ice-candidate", {
    candidate: "candidate:1 1 udp 1 127.0.0.1 9 typ host",
    sdpMid: "0",
    sdpMLineIndex: 0,
    usernameFragment: null,
  });
  assert.equal(candidate !== null && "candidate" in candidate && candidate.candidate.startsWith("candidate:"), true);
  assert.equal(parseVoiceSignalPayload("offer", { sdp: "x".repeat(32_769) }), null);
});

test("voice projection is exact, bounded, and reconciles the caller session", () => {
  const state = {
    roomCode: "ABC234",
    enabled: true,
    roomStatus: "open",
    currentPlayerId: ownPlayerId,
    isHost: true,
    restricted: false,
    maxParticipants: VOICE_MAX_PARTICIPANTS,
    serverNow: "2026-07-25T19:30:00.000Z",
    session: {
      id: ownSessionId,
      status: "active",
      expiresAt: "2026-07-25T19:31:00.000Z",
    },
    participants: [
      {
        playerId: ownPlayerId,
        voiceSessionId: ownSessionId,
        nickname: "Nova",
        avatarId: "blaze",
        status: "active",
        hostMuted: false,
        isHost: true,
        isSelf: true,
      },
      {
        playerId: peerPlayerId,
        voiceSessionId: peerSessionId,
        nickname: "Mina",
        avatarId: "brain",
        status: "active",
        hostMuted: false,
        isHost: false,
        isSelf: false,
      },
    ],
  };
  assert.deepEqual(parseVoiceState(state), state);
  assert.equal(parseVoiceState({ ...state, authUserId: ownPlayerId }), null);
  assert.equal(parseVoiceState({
    ...state,
    session: { ...state.session, id: peerSessionId },
  }), null);
  assert.equal(parseVoiceState({
    ...state,
    participants: Array.from({ length: 7 }, (_, index) => ({
      ...state.participants[0],
      playerId: `${index}`,
    })),
  }), null);
});

test("voice retries are bounded with deterministic exponential backoff and jitter", () => {
  assert.equal(VOICE_MAX_RECONNECT_ATTEMPTS, 5);
  assert.equal(voiceReconnectDelayMs(1, 0), 400);
  assert.equal(voiceReconnectDelayMs(1, 1), 600);
  assert.equal(voiceReconnectDelayMs(5, 0.5), 8000);
  assert.equal(voiceReconnectDelayMs(6), null);
  assert.equal(voiceReconnectDelayMs(0), null);
});

test("voice quality avoids fake precision and reports understandable categories", () => {
  assert.equal(classifyVoiceQuality({
    roundTripTimeMs: 80,
    jitterMs: 8,
    packetLossPercent: 0.5,
    candidatePairConnected: true,
  }), "good");
  assert.equal(classifyVoiceQuality({
    roundTripTimeMs: 220,
    jitterMs: 20,
    packetLossPercent: 1,
    candidatePairConnected: true,
  }), "fair");
  assert.equal(classifyVoiceQuality({
    roundTripTimeMs: 100,
    jitterMs: 70,
    packetLossPercent: 1,
    candidatePairConnected: true,
  }), "poor");
  assert.equal(classifyVoiceQuality({
    roundTripTimeMs: null,
    jitterMs: null,
    packetLossPercent: null,
    candidatePairConnected: false,
  }), "reconnecting");
});

test("audio activity smooths levels and applies hysteresis", () => {
  let activity = { smoothedLevel: 0, speaking: false };
  activity = updateAudioActivity(activity, 0.2, { smoothing: 0, threshold: 0.05 });
  assert.equal(activity.speaking, true);
  activity = updateAudioActivity(activity, 0.03, {
    smoothing: 0,
    threshold: 0.05,
    releaseThreshold: 0.02,
  });
  assert.equal(activity.speaking, true);
  activity = updateAudioActivity(activity, 0.01, {
    smoothing: 0,
    threshold: 0.05,
    releaseThreshold: 0.02,
  });
  assert.equal(activity.speaking, false);
});

test("push-to-talk ignores repeats, wrong keys, and interactive targets", () => {
  const key = { code: "KeyV", label: "V" };
  assert.equal(shouldHandlePushToTalk({
    code: "KeyV",
    repeat: false,
    defaultPrevented: false,
    target: null,
  }, key), true);
  assert.equal(shouldHandlePushToTalk({
    code: "KeyV",
    repeat: true,
    defaultPrevented: false,
    target: null,
  }, key), false);
  assert.equal(shouldHandlePushToTalk({
    code: "Space",
    repeat: false,
    defaultPrevented: false,
    target: null,
  }, key), false);
});

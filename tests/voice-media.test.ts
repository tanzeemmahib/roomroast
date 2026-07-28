import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { VoiceMeshEngine, type OutgoingVoiceSignal } from "../lib/voice/media-engine";
import { mapVoiceMediaError } from "../lib/voice/media-devices";
import {
  DEFAULT_VOICE_PREFERENCES,
  readVoicePreferences,
  VOICE_PREFERENCES_STORAGE_KEY,
  writeVoicePreferences,
} from "../lib/voice/preferences";
import { voiceQualitySampleFromStats } from "../lib/voice/stats";

const ownSessionId = "55781e38-ccf4-4a5b-9a69-35f70e4bf110";
const remoteSessionId = "f80ab246-432c-4c91-857a-41f790e92f8f";

test("WebRTC stats reduce to bounded quality inputs without retaining samples", () => {
  assert.deepEqual(voiceQualitySampleFromStats([
    {
      type: "candidate-pair",
      state: "succeeded",
      nominated: true,
      currentRoundTripTime: 0.12,
    },
    {
      type: "inbound-rtp",
      kind: "audio",
      packetsReceived: 90,
      packetsLost: 10,
      jitter: 0.025,
    },
  ]), {
    roundTripTimeMs: 120,
    jitterMs: 25,
    packetLossPercent: 10,
    candidatePairConnected: true,
  });
  assert.deepEqual(voiceQualitySampleFromStats([
    {
      type: "inbound-rtp",
      kind: "audio",
      packetsReceived: -1,
      packetsLost: Number.NaN,
    },
  ]), {
    roundTripTimeMs: null,
    jitterMs: null,
    packetLossPercent: null,
    candidatePairConnected: false,
  });
});

test("microphone errors map to sanitized recoverable states", () => {
  assert.deepEqual(mapVoiceMediaError({ name: "NotAllowedError", message: "raw details" }), {
    reason: "permission-denied",
    retryable: true,
  });
  assert.deepEqual(mapVoiceMediaError({ name: "NotFoundError" }), {
    reason: "device-unavailable",
    retryable: true,
  });
  assert.deepEqual(mapVoiceMediaError(new Error("device path")), {
    reason: "unknown",
    retryable: true,
  });
});

test("voice device preferences are bounded, versioned, and non-authoritative", () => {
  const entries = new Map<string, string>();
  const storage = {
    getItem(key: string) {
      return entries.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      entries.set(key, value);
    },
  };
  assert.deepEqual(readVoicePreferences(storage), DEFAULT_VOICE_PREFERENCES);
  const next = {
    ...DEFAULT_VOICE_PREFERENCES,
    pushToTalk: true,
    pushToTalkKey: { code: "KeyV", label: "V" },
    microphoneDeviceId: "device-1",
  };
  writeVoicePreferences(storage, next);
  assert.deepEqual(readVoicePreferences(storage), next);
  assert.match(entries.get(VOICE_PREFERENCES_STORAGE_KEY) ?? "", /"version":1/);

  entries.set(VOICE_PREFERENCES_STORAGE_KEY, JSON.stringify({
    version: 2,
    pushToTalk: true,
    pushToTalkKey: "KeyV",
    microphoneDeviceId: "device-1",
  }));
  assert.deepEqual(readVoicePreferences(storage), DEFAULT_VOICE_PREFERENCES);
});

test("mesh engine negotiates, sends trickle signalling, and cleans every resource", async () => {
  let stopped = 0;
  let closed = 0;
  let restarted = 0;
  const track = {
    kind: "audio",
    enabled: false,
    stop() {
      stopped += 1;
    },
  } as unknown as MediaStreamTrack;
  const stream = {
    getAudioTracks: () => [track],
    getTracks: () => [track],
  } as unknown as MediaStream;
  const senders = [{
    track,
    replaceTrack: async () => undefined,
  }] as unknown as RTCRtpSender[];

  const fakeConnection = {
    connectionState: "new" as RTCPeerConnectionState,
    signalingState: "stable" as RTCSignalingState,
    localDescription: null as RTCSessionDescription | null,
    onicecandidate: null as RTCPeerConnection["onicecandidate"],
    onnegotiationneeded: null as RTCPeerConnection["onnegotiationneeded"],
    ontrack: null as RTCPeerConnection["ontrack"],
    onconnectionstatechange: null as RTCPeerConnection["onconnectionstatechange"],
    addTrack: () => senders[0],
    getSenders: () => senders,
    createOffer: async () => ({ type: "offer" as const, sdp: "safe-test-sdp" }),
    setLocalDescription: async (description?: RTCLocalSessionDescriptionInit) => {
      fakeConnection.localDescription = (
        description ??
        { type: "answer", sdp: "safe-test-answer" }
      ) as RTCSessionDescription;
    },
    setRemoteDescription: async (description: RTCSessionDescriptionInit) => {
      fakeConnection.signalingState =
        description.type === "offer" ? "have-remote-offer" : "stable";
    },
    addIceCandidate: async () => undefined,
    restartIce: () => {
      restarted += 1;
    },
    close: () => {
      closed += 1;
      fakeConnection.connectionState = "closed";
    },
    getStats: async () => ({
      forEach(callback: (value: unknown) => void) {
        callback({
          type: "candidate-pair",
          state: "succeeded",
          nominated: true,
          currentRoundTripTime: 0.04,
        });
      },
    }),
  };
  const connection = fakeConnection as unknown as RTCPeerConnection;

  const outgoing: OutgoingVoiceSignal[] = [];
  let uuidCounter = 0;
  const uuids = [
    "6866ff04-d4f7-4923-b79c-f70dc02dc2e7",
    "5247c78a-0139-441e-b63d-552e44442de9",
    "bdcc6131-1ad7-4759-9642-40d58f5f0bbc",
    "7cc2473f-97f8-4391-908a-3e51f91cb098",
    "7f6db588-c449-4b24-9526-f1ad6d83f67f",
  ];
  const engine = new VoiceMeshEngine({
    ownSessionId,
    localStream: stream,
    iceServers: [{ urls: ["stun:stun.example.com:3478"] }],
    callbacks: {
      async sendSignal(signal) {
        outgoing.push(signal);
      },
      onRemoteStream() {},
      onPeerState() {},
      onError(code) {
        assert.fail(`unexpected mesh error: ${code}`);
      },
    },
    dependencies: {
      createPeerConnection: () => connection,
      randomUuid: () => uuids[uuidCounter++] ?? uuids.at(-1)!,
    },
  });
  engine.start([remoteSessionId]);
  assert.ok(fakeConnection.onnegotiationneeded);
  fakeConnection.onnegotiationneeded!.call(
    connection,
    new Event("negotiationneeded"),
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(outgoing[0]?.kind, "offer");
  assert.equal(outgoing[0]?.recipientSessionId, remoteSessionId);

  assert.ok(fakeConnection.onicecandidate);
  fakeConnection.onicecandidate!.call(
    connection,
    {
      candidate: {
        toJSON: () => ({
          candidate: "candidate:1 1 UDP 1 192.0.2.1 5000 typ host",
          sdpMid: "0",
          sdpMLineIndex: 0,
          usernameFragment: "fragment",
        }),
      },
    } as RTCPeerConnectionIceEvent,
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(outgoing.some((signal) => signal.kind === "ice-candidate"), true);

  engine.setCaptureEnabled(true);
  assert.equal(track.enabled, true);
  await engine.dispose();
  assert.equal(outgoing.some((signal) => signal.kind === "bye"), true);
  assert.equal(closed, 1);
  assert.equal(stopped, 1);
  assert.equal(restarted, 0);
});

test("production room voice stays optional, explicit, lazy, and separate from demo", () => {
  const page = readFileSync("app/room/[code]/page.tsx", "utf8");
  const component = readFileSync("components/voice/voice-room.tsx", "utf8");
  const controller = readFileSync(
    "components/voice/use-voice-session.ts",
    "utf8",
  );
  const browserIce = readFileSync("lib/voice/browser-ice-config.ts", "utf8");

  assert.match(page, /transport === "local-demo"[\s\S]+?<RoomGame/i);
  assert.match(page, /<VoiceRoom[\s\S]+?<MultiplayerLobby/i);
  assert.match(component, /"Join voice"/i);
  assert.match(component, /onClick=\{\(\) => void joinVoice\(\)\}/i);
  assert.match(controller, /await import\(\s*"@\/lib\/voice\/media-engine"\s*\)/i);
  assert.doesNotMatch(browserIce, /server-request-auth|TURN_SHARED_SECRET|service_role/i);
  assert.doesNotMatch(
    `${component}\n${controller}`,
    /MediaRecorder|getDisplayMedia|audio_blob|recording/i,
  );
});

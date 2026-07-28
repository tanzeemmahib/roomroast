import { createAudioLevelMonitor, type AudioLevelMonitor } from "./audio-level-monitor";
import type {
  VoiceIceServer,
  VoiceSignal,
  VoiceSignalKind,
  VoiceSignalPayload,
} from "./contracts";
import { classifyVoiceQuality, type VoiceQuality } from "./quality";
import { VOICE_MAX_RECONNECT_ATTEMPTS, voiceReconnectDelayMs } from "./retry";
import { voiceQualitySampleFromStats } from "./stats";

export type VoiceMeshPeerState = {
  sessionId: string;
  connectionState: RTCPeerConnectionState;
  quality: VoiceQuality;
  speaking: boolean;
  level: number;
  reconnectAttempt: number;
};

export type OutgoingVoiceSignal = {
  recipientSessionId: string;
  messageId: string;
  correlationId: string;
  kind: VoiceSignalKind;
  payload: VoiceSignalPayload;
};

export type VoiceMeshCallbacks = {
  sendSignal(signal: OutgoingVoiceSignal): Promise<void>;
  onRemoteStream(sessionId: string, stream: MediaStream | null): void;
  onPeerState(state: VoiceMeshPeerState): void;
  onError(code: "signalling" | "ice-failed"): void;
};

type Peer = {
  sessionId: string;
  connection: RTCPeerConnection;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  settingRemoteAnswer: boolean;
  correlationId: string;
  reconnectAttempt: number;
  reconnectTimer: ReturnType<typeof globalThis.setTimeout> | null;
  monitor: AudioLevelMonitor | null;
  remoteStream: MediaStream | null;
  speaking: boolean;
  level: number;
  quality: VoiceQuality;
};

type VoiceMeshDependencies = {
  createPeerConnection?: (configuration: RTCConfiguration) => RTCPeerConnection;
  randomUuid?: () => string;
};

function descriptionPayload(description: RTCSessionDescription | RTCSessionDescriptionInit) {
  return { sdp: description.sdp ?? "" };
}

function candidatePayload(candidate: RTCIceCandidate) {
  const value = candidate.toJSON();
  return {
    candidate: value.candidate ?? "",
    sdpMid: value.sdpMid ?? null,
    sdpMLineIndex: value.sdpMLineIndex ?? null,
    usernameFragment: value.usernameFragment ?? null,
  };
}

export class VoiceMeshEngine {
  readonly #ownSessionId: string;
  readonly #callbacks: VoiceMeshCallbacks;
  readonly #iceServers: VoiceIceServer[];
  readonly #createPeerConnection: (
    configuration: RTCConfiguration,
  ) => RTCPeerConnection;
  readonly #randomUuid: () => string;
  readonly #peers = new Map<string, Peer>();
  #localStream: MediaStream;
  #statsInterval: ReturnType<typeof globalThis.setInterval> | null = null;
  #disposed = false;

  constructor(input: {
    ownSessionId: string;
    localStream: MediaStream;
    iceServers: VoiceIceServer[];
    callbacks: VoiceMeshCallbacks;
    dependencies?: VoiceMeshDependencies;
  }) {
    this.#ownSessionId = input.ownSessionId;
    this.#localStream = input.localStream;
    this.#iceServers = input.iceServers;
    this.#callbacks = input.callbacks;
    this.#createPeerConnection =
      input.dependencies?.createPeerConnection ??
      ((configuration) => new RTCPeerConnection(configuration));
    this.#randomUuid =
      input.dependencies?.randomUuid ?? (() => globalThis.crypto.randomUUID());
  }

  start(remoteSessionIds: readonly string[]) {
    if (this.#disposed) return;
    this.reconcilePeers(remoteSessionIds);
    if (!this.#statsInterval) {
      this.#statsInterval = globalThis.setInterval(() => {
        void this.#sampleStats();
      }, 5_000);
    }
  }

  reconcilePeers(remoteSessionIds: readonly string[]) {
    if (this.#disposed) return;
    const desired = new Set(
      remoteSessionIds.filter(
        (sessionId) => sessionId && sessionId !== this.#ownSessionId,
      ),
    );
    for (const sessionId of this.#peers.keys()) {
      if (!desired.has(sessionId)) this.#removePeer(sessionId);
    }
    for (const sessionId of desired) {
      if (!this.#peers.has(sessionId)) this.#addPeer(sessionId);
    }
  }

  setCaptureEnabled(enabled: boolean) {
    for (const track of this.#localStream.getAudioTracks()) {
      track.enabled = enabled;
    }
  }

  async replaceInputStream(stream: MediaStream) {
    if (this.#disposed) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    const track = stream.getAudioTracks()[0];
    if (!track) {
      stream.getTracks().forEach((item) => item.stop());
      throw new Error("VOICE_INPUT_TRACK_MISSING");
    }
    const previousStream = this.#localStream;
    this.#localStream = stream;
    await Promise.all(
      [...this.#peers.values()].map(async ({ connection }) => {
        const sender = connection
          .getSenders()
          .find((item) => item.track?.kind === "audio");
        if (sender) await sender.replaceTrack(track);
        else connection.addTrack(track, stream);
      }),
    );
    previousStream.getTracks().forEach((item) => item.stop());
  }

  async handleSignal(signal: VoiceSignal) {
    if (
      this.#disposed ||
      signal.recipientSessionId !== this.#ownSessionId
    ) {
      return;
    }
    const peer = this.#peers.get(signal.senderSessionId);
    if (!peer) return;

    try {
      if (signal.kind === "ice-candidate") {
        if (peer.ignoreOffer) return;
        await peer.connection.addIceCandidate(signal.payload as RTCIceCandidateInit);
        return;
      }
      if (signal.kind === "bye") {
        this.#removePeer(peer.sessionId);
        return;
      }
      if (signal.kind === "renegotiate" || signal.kind === "ice-restart") {
        await this.#makeOffer(peer, signal.kind === "ice-restart");
        return;
      }

      const description: RTCSessionDescriptionInit = {
        type: signal.kind,
        sdp: "sdp" in signal.payload ? signal.payload.sdp : "",
      };
      const readyForOffer =
        !peer.makingOffer &&
        (
          peer.connection.signalingState === "stable" ||
          peer.settingRemoteAnswer
        );
      const offerCollision =
        description.type === "offer" && !readyForOffer;
      peer.ignoreOffer = !peer.polite && offerCollision;
      if (peer.ignoreOffer) return;

      peer.settingRemoteAnswer = description.type === "answer";
      await peer.connection.setRemoteDescription(description);
      peer.settingRemoteAnswer = false;
      peer.correlationId = signal.correlationId;
      if (description.type === "offer") {
        await peer.connection.setLocalDescription();
        const local = peer.connection.localDescription;
        if (local?.type === "answer" && local.sdp) {
          await this.#send(peer, "answer", descriptionPayload(local));
        }
      }
    } catch {
      peer.settingRemoteAnswer = false;
      this.#callbacks.onError("signalling");
    }
  }

  restartAllConnections() {
    for (const peer of this.#peers.values()) {
      this.#scheduleReconnect(peer, 1);
    }
  }

  async dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    if (this.#statsInterval) {
      globalThis.clearInterval(this.#statsInterval);
      this.#statsInterval = null;
    }
    const peers = [...this.#peers.values()];
    await Promise.all(
      peers.map((peer) =>
        this.#send(peer, "bye", {}).catch(() => undefined),
      ),
    );
    for (const peer of peers) this.#removePeer(peer.sessionId);
    this.#localStream.getTracks().forEach((track) => track.stop());
  }

  #addPeer(sessionId: string) {
    const connection = this.#createPeerConnection({
      iceServers: this.#iceServers,
      bundlePolicy: "max-bundle",
      rtcpMuxPolicy: "require",
    });
    const peer: Peer = {
      sessionId,
      connection,
      polite: this.#ownSessionId.localeCompare(sessionId) > 0,
      makingOffer: false,
      ignoreOffer: false,
      settingRemoteAnswer: false,
      correlationId: this.#randomUuid(),
      reconnectAttempt: 0,
      reconnectTimer: null,
      monitor: null,
      remoteStream: null,
      speaking: false,
      level: 0,
      quality: "unknown",
    };
    this.#peers.set(sessionId, peer);
    for (const track of this.#localStream.getAudioTracks()) {
      connection.addTrack(track, this.#localStream);
    }

    connection.onicecandidate = (event) => {
      if (!event.candidate) return;
      void this.#send(peer, "ice-candidate", candidatePayload(event.candidate))
        .catch(() => this.#callbacks.onError("signalling"));
    };
    connection.onnegotiationneeded = () => {
      void this.#makeOffer(peer, false);
    };
    connection.ontrack = (event) => {
      if (this.#disposed) return;
      const stream = event.streams[0] ?? peer.remoteStream ?? new MediaStream();
      if (!event.streams[0] && !stream.getTracks().includes(event.track)) {
        stream.addTrack(event.track);
      }
      peer.remoteStream = stream;
      peer.monitor?.stop();
      peer.monitor = createAudioLevelMonitor(stream, (snapshot) => {
        peer.speaking = snapshot.speaking;
        peer.level = snapshot.smoothedLevel;
        this.#publishPeer(peer);
      });
      this.#callbacks.onRemoteStream(sessionId, stream);
    };
    connection.onconnectionstatechange = () => {
      this.#handleConnectionState(peer);
    };
    this.#publishPeer(peer);
  }

  #removePeer(sessionId: string) {
    const peer = this.#peers.get(sessionId);
    if (!peer) return;
    this.#peers.delete(sessionId);
    if (peer.reconnectTimer) {
      globalThis.clearTimeout(peer.reconnectTimer);
      peer.reconnectTimer = null;
    }
    peer.monitor?.stop();
    peer.connection.onicecandidate = null;
    peer.connection.onnegotiationneeded = null;
    peer.connection.ontrack = null;
    peer.connection.onconnectionstatechange = null;
    peer.connection.close();
    this.#callbacks.onRemoteStream(sessionId, null);
  }

  async #makeOffer(peer: Peer, iceRestart: boolean) {
    if (
      this.#disposed ||
      peer.makingOffer ||
      peer.connection.signalingState === "closed"
    ) {
      return;
    }
    try {
      peer.makingOffer = true;
      peer.correlationId = this.#randomUuid();
      const offer = await peer.connection.createOffer({ iceRestart });
      if (peer.connection.signalingState !== "stable") return;
      await peer.connection.setLocalDescription(offer);
      const local = peer.connection.localDescription;
      if (local?.type === "offer" && local.sdp) {
        await this.#send(peer, "offer", descriptionPayload(local));
      }
    } catch {
      this.#callbacks.onError("signalling");
    } finally {
      peer.makingOffer = false;
    }
  }

  #send(
    peer: Peer,
    kind: VoiceSignalKind,
    payload: VoiceSignalPayload,
  ) {
    return this.#callbacks.sendSignal({
      recipientSessionId: peer.sessionId,
      messageId: this.#randomUuid(),
      correlationId: peer.correlationId,
      kind,
      payload,
    });
  }

  #handleConnectionState(peer: Peer) {
    const state = peer.connection.connectionState;
    if (state === "connected") {
      if (peer.reconnectTimer) globalThis.clearTimeout(peer.reconnectTimer);
      peer.reconnectTimer = null;
      peer.reconnectAttempt = 0;
      peer.quality = "good";
    } else if (state === "disconnected") {
      peer.quality = "reconnecting";
      this.#scheduleReconnect(peer, 1);
    } else if (state === "failed") {
      peer.quality = "reconnecting";
      this.#scheduleReconnect(peer, Math.max(1, peer.reconnectAttempt + 1));
    } else if (state === "closed") {
      this.#removePeer(peer.sessionId);
      return;
    }
    this.#publishPeer(peer);
  }

  #scheduleReconnect(peer: Peer, attempt: number) {
    if (
      this.#disposed ||
      peer.reconnectTimer ||
      attempt > VOICE_MAX_RECONNECT_ATTEMPTS
    ) {
      if (attempt > VOICE_MAX_RECONNECT_ATTEMPTS) {
        this.#callbacks.onError("ice-failed");
      }
      return;
    }
    const delay = voiceReconnectDelayMs(attempt, 0.5);
    if (delay === null) return;
    peer.reconnectAttempt = attempt;
    peer.reconnectTimer = globalThis.setTimeout(() => {
      peer.reconnectTimer = null;
      if (
        this.#disposed ||
        peer.connection.connectionState === "connected" ||
        peer.connection.connectionState === "closed"
      ) {
        return;
      }
      try {
        peer.connection.restartIce();
      } catch {
        this.#callbacks.onError("ice-failed");
      }
      void this.#send(peer, "ice-restart", {})
        .then(() => this.#makeOffer(peer, true))
        .catch(() => this.#callbacks.onError("signalling"));
      this.#scheduleReconnect(peer, attempt + 1);
      this.#publishPeer(peer);
    }, delay);
  }

  async #sampleStats() {
    await Promise.all(
      [...this.#peers.values()].map(async (peer) => {
        if (peer.connection.connectionState === "closed") return;
        try {
          const report = await peer.connection.getStats();
          const records: Record<string, unknown>[] = [];
          report.forEach((record) => records.push(record as Record<string, unknown>));
          peer.quality = classifyVoiceQuality(
            voiceQualitySampleFromStats(records),
            peer.reconnectAttempt > 0,
          );
          this.#publishPeer(peer);
        } catch {
          // Stats are advisory and must never affect gameplay or media cleanup.
        }
      }),
    );
  }

  #publishPeer(peer: Peer) {
    this.#callbacks.onPeerState({
      sessionId: peer.sessionId,
      connectionState: peer.connection.connectionState,
      quality: peer.quality,
      speaking: peer.speaking,
      level: peer.level,
      reconnectAttempt: peer.reconnectAttempt,
    });
  }
}

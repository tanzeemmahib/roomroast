"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { browserLobbyRealtimeTransport } from "@/lib/multiplayer/browser-lobby-realtime";
import { voiceFailureCategory } from "@/lib/analytics/categories";
import { recordBrowserTelemetry } from "@/lib/analytics/browser-telemetry";
import {
  createCoalescedLobbyRefresh,
  createLobbyRealtimeController,
  type CoalescedLobbyRefresh,
} from "@/lib/multiplayer/lobby-realtime";
import { createAudioLevelMonitor, type AudioLevelMonitor } from "@/lib/voice/audio-level-monitor";
import { browserVoiceClient } from "@/lib/voice/browser-client";
import { fetchVoiceIceConfiguration } from "@/lib/voice/browser-ice-config";
import { browserVoiceSignallingTransport } from "@/lib/voice/browser-signalling";
import { voiceErrorMessage } from "@/lib/voice/client";
import type {
  VoiceClientResult,
  VoiceParticipant,
  VoiceState,
} from "@/lib/voice/contracts";
import type {
  VoiceMeshEngine,
  VoiceMeshPeerState,
} from "@/lib/voice/media-engine";
import {
  listVoiceMicrophones,
  mapVoiceMediaError,
  requestVoiceMicrophone,
} from "@/lib/voice/media-devices";
import {
  subscribeToVoiceSignals,
  type VoiceSignalSubscription,
} from "@/lib/voice/realtime";

export type VoiceUiPhase =
  | "loading"
  | "idle"
  | "requesting-permission"
  | "joining"
  | "connected"
  | "degraded"
  | "reconnecting"
  | "leaving"
  | "failed";

export type VoiceRemoteMedia = {
  participant: VoiceParticipant;
  stream: MediaStream | null;
  peer: VoiceMeshPeerState | null;
};

function mediaFailureMessage(reason: ReturnType<typeof mapVoiceMediaError>["reason"]) {
  switch (reason) {
    case "permission-denied":
      return "Microphone permission was denied. Allow access in browser settings, then retry.";
    case "device-unavailable":
      return "No usable microphone is available. Choose another device and retry.";
    default:
      return "The microphone could not be started. Gameplay is unaffected.";
  }
}

function activeRemoteSessionIds(state: VoiceState, ownSessionId: string) {
  return state.participants
    .filter(
      (participant) =>
        participant.voiceSessionId !== ownSessionId &&
        participant.status !== "joining",
    )
    .map((participant) => participant.voiceSessionId);
}

export function useVoiceSession(roomCode: string) {
  const [serverState, setServerState] = useState<VoiceState | null>(null);
  const [phase, setPhase] = useState<VoiceUiPhase>("loading");
  const [error, setError] = useState("");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [peerStates, setPeerStates] = useState<
    Record<string, VoiceMeshPeerState>
  >({});
  const peerStatesRef = useRef<Record<string, VoiceMeshPeerState>>({});
  const [remoteStreams, setRemoteStreams] = useState<
    Record<string, MediaStream>
  >({});
  const [localLevel, setLocalLevel] = useState(0);
  const [localSpeaking, setLocalSpeaking] = useState(false);
  const mountedRef = useRef(false);
  const engineRef = useRef<VoiceMeshEngine | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localMonitorRef = useRef<AudioLevelMonitor | null>(null);
  const signalSubscriptionRef = useRef<VoiceSignalSubscription | null>(null);
  const heartbeatRef = useRef<ReturnType<typeof globalThis.setInterval> | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const operationRef = useRef(false);
  const stateRef = useRef<VoiceState | null>(null);
  const refreshRef = useRef<
    CoalescedLobbyRefresh<
      VoiceClientResult<VoiceState>
    > | null
  >(null);

  const commitState = useCallback((state: VoiceState) => {
    stateRef.current = state;
    if (!mountedRef.current) return;
    setServerState(state);
    const sessionId = sessionIdRef.current;
    if (sessionId && state.session?.id === sessionId) {
      engineRef.current?.reconcilePeers(
        activeRemoteSessionIds(state, sessionId),
      );
    }
  }, []);

  const refresh = useCallback(async () => {
    const result = await browserVoiceClient.getState(roomCode);
    if (result.ok) commitState(result.data);
    else if (mountedRef.current && !stateRef.current) {
      setPhase("failed");
      setError(voiceErrorMessage(result.error));
    }
    return result;
  }, [commitState, roomCode]);

  const stopHeartbeat = useCallback(() => {
    if (!heartbeatRef.current) return;
    globalThis.clearInterval(heartbeatRef.current);
    heartbeatRef.current = null;
  }, []);

  const stopMedia = useCallback(async (notifyServer: boolean) => {
    const sessionId = sessionIdRef.current;
    sessionIdRef.current = null;
    stopHeartbeat();
    signalSubscriptionRef.current?.unsubscribe();
    signalSubscriptionRef.current = null;
    localMonitorRef.current?.stop();
    localMonitorRef.current = null;
    const engine = engineRef.current;
    engineRef.current = null;
    if (engine) await engine.dispose();
    else {
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
    }
    localStreamRef.current = null;
    if (notifyServer && sessionId) {
      void browserVoiceClient.leave({
        roomCode,
        voiceSessionId: sessionId,
      });
    }
    if (mountedRef.current) {
      setPeerStates({});
      peerStatesRef.current = {};
      setRemoteStreams({});
      setLocalLevel(0);
      setLocalSpeaking(false);
    }
  }, [roomCode, stopHeartbeat]);

  useEffect(() => {
    mountedRef.current = true;
    const coordinator = createCoalescedLobbyRefresh({
      refresh: () => browserVoiceClient.getState(roomCode),
      onResult(result) {
        if (result.ok) {
          commitState(result.data);
          setPhase((current) => current === "loading" ? "idle" : current);
        } else if (!stateRef.current) {
          setPhase("failed");
          setError(voiceErrorMessage(result.error));
        }
      },
    });
    refreshRef.current = coordinator;
    const realtime = createLobbyRealtimeController({
      roomCode,
      transport: browserLobbyRealtimeTransport,
      requestRefresh: () => coordinator.request(),
    });
    void coordinator.request();

    return () => {
      mountedRef.current = false;
      realtime?.dispose();
      coordinator.dispose();
      if (refreshRef.current === coordinator) refreshRef.current = null;
      void stopMedia(true);
    };
  }, [commitState, roomCode, stopMedia]);

  useEffect(() => {
    const sessionId = sessionIdRef.current;
    if (!sessionId || !engineRef.current || !serverState) return;
    if (
      !serverState.enabled ||
      serverState.restricted ||
      serverState.session?.id !== sessionId
    ) {
      void stopMedia(false).then(() => {
        if (!mountedRef.current) return;
        setPhase("failed");
        setError(
          serverState.restricted
            ? "The host removed you from voice. Gameplay is unaffected."
            : "The voice session ended. You can continue playing normally.",
        );
      });
    }
  }, [serverState, stopMedia]);

  const heartbeat = useCallback(async () => {
    const sessionId = sessionIdRef.current;
    if (!sessionId) return;
    const peers = Object.values(peerStatesRef.current);
    const connectionState = peers.some(
      (peer) =>
        peer.connectionState === "failed" ||
        peer.connectionState === "disconnected",
    )
      ? "reconnecting"
      : peers.some((peer) => peer.quality === "poor" || peer.quality === "fair")
        ? "degraded"
        : "active";
    const result = await browserVoiceClient.heartbeat({
      roomCode,
      voiceSessionId: sessionId,
      connectionState,
    });
    if (!mountedRef.current) return;
    if (result.ok) {
      commitState(result.data);
      setPhase(
        connectionState === "active"
          ? "connected"
          : connectionState,
      );
    } else if (
      result.error.code === "ROOMROAST_VOICE_SESSION_INVALID" ||
      result.error.code === "ROOMROAST_VOICE_SESSION_EXPIRED" ||
      result.error.code === "ROOMROAST_VOICE_RESTRICTED"
    ) {
      await stopMedia(false);
      setPhase("failed");
      setError(voiceErrorMessage(result.error));
    } else {
      setPhase("degraded");
      setError(voiceErrorMessage(result.error));
    }
  }, [commitState, roomCode, stopMedia]);

  const startHeartbeat = useCallback(() => {
    stopHeartbeat();
    heartbeatRef.current = globalThis.setInterval(() => {
      void heartbeat();
    }, 15_000);
  }, [heartbeat, stopHeartbeat]);

  const join = useCallback(async (deviceId?: string) => {
    if (operationRef.current || engineRef.current) return;
    operationRef.current = true;
    setError("");
    setPhase("requesting-permission");
    const media = await requestVoiceMicrophone(deviceId);
    if (!media.ok) {
      void recordBrowserTelemetry({
        eventType: media.error.reason === "permission-denied"
          ? "voice.permission.denied"
          : "voice.join.failed",
        category: media.error.reason === "permission-denied"
          ? "denied"
          : media.error.reason === "device-unavailable"
            ? "unsupported"
            : "unknown",
        roomCode,
      });
      if (mountedRef.current) {
        setPhase("failed");
        setError(mediaFailureMessage(media.error.reason));
      }
      operationRef.current = false;
      return;
    }
    localStreamRef.current = media.stream;
    if (!mountedRef.current) {
      media.stream.getTracks().forEach((track) => track.stop());
      operationRef.current = false;
      return;
    }
    setPhase("joining");

    const joined = await browserVoiceClient.join({
      roomCode,
      clientInstanceId: globalThis.crypto.randomUUID(),
    });
    const sessionId = joined.ok ? joined.data.session?.id : null;
    if (!joined.ok || !sessionId) {
      void recordBrowserTelemetry({
        eventType: "voice.join.failed",
        category: joined.ok
          ? "unknown"
          : voiceFailureCategory(joined.error.code),
        roomCode,
      });
      media.stream.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
      if (mountedRef.current) {
        setPhase("failed");
        setError(
          joined.ok
            ? "The server did not create a valid voice session."
            : voiceErrorMessage(joined.error),
        );
      }
      operationRef.current = false;
      return;
    }
    sessionIdRef.current = sessionId;
    commitState(joined.data);

    const ice = await fetchVoiceIceConfiguration(roomCode, sessionId);
    if (!ice.ok) {
      void recordBrowserTelemetry({
        eventType: "voice.join.failed",
        category: voiceFailureCategory(ice.error.code),
        roomCode,
      });
      await stopMedia(true);
      if (mountedRef.current) {
        setPhase("failed");
        setError(voiceErrorMessage(ice.error));
      }
      operationRef.current = false;
      return;
    }

    try {
      const { VoiceMeshEngine: MeshEngine } = await import(
        "@/lib/voice/media-engine"
      );
      const engine = new MeshEngine({
        ownSessionId: sessionId,
        localStream: media.stream,
        iceServers: ice.data.iceServers,
        callbacks: {
          async sendSignal(signal) {
            const currentSessionId = sessionIdRef.current;
            if (!currentSessionId) throw new Error("VOICE_SESSION_ENDED");
            const result = await browserVoiceClient.sendSignal({
              roomCode,
              voiceSessionId: currentSessionId,
              ...signal,
            });
            if (!result.ok) throw new Error(result.error.code);
          },
          onRemoteStream(remoteSessionId, stream) {
            if (!mountedRef.current) return;
            setRemoteStreams((current) => {
              const next = { ...current };
              if (stream) next[remoteSessionId] = stream;
              else delete next[remoteSessionId];
              return next;
            });
          },
          onPeerState(peer) {
            if (!mountedRef.current) return;
            setPeerStates((current) => {
              const next = { ...current, [peer.sessionId]: peer };
              peerStatesRef.current = next;
              return next;
            });
          },
          onError(code) {
            if (!mountedRef.current) return;
            setPhase(code === "ice-failed" ? "reconnecting" : "degraded");
            setError(
              code === "ice-failed"
                ? "Voice is reconnecting. Gameplay is unaffected."
                : "Voice signalling is degraded. Gameplay is unaffected.",
            );
          },
        },
      });
      engineRef.current = engine;
      signalSubscriptionRef.current = subscribeToVoiceSignals(
        browserVoiceSignallingTransport,
        sessionId,
        {
          onSignal(signal) {
            void engine.handleSignal(signal);
          },
          onStatus(status) {
            if (!mountedRef.current || status === "subscribed") return;
            setPhase(status === "error" ? "degraded" : "reconnecting");
            engine.restartAllConnections();
          },
        },
      );
      engine.start(activeRemoteSessionIds(joined.data, sessionId));

      const pending = await browserVoiceClient.getPendingSignals(
        roomCode,
        sessionId,
      );
      if (pending.ok) {
        for (const signal of pending.data) await engine.handleSignal(signal);
      }

      const activated = await browserVoiceClient.activate({
        roomCode,
        voiceSessionId: sessionId,
      });
      if (!activated.ok) throw new Error(activated.error.code);
      commitState(activated.data);

      localMonitorRef.current = createAudioLevelMonitor(
        media.stream,
        (snapshot) => {
          if (!mountedRef.current) return;
          setLocalLevel(snapshot.smoothedLevel);
          setLocalSpeaking(snapshot.speaking);
        },
      );
      setDevices(await listVoiceMicrophones());
      if (mountedRef.current) {
        setPhase("connected");
        setError(
          ice.data.turnConfigured
            ? ""
            : "Development voice is using STUN only; relay coverage is unavailable.",
        );
      }
      startHeartbeat();
    } catch {
      void recordBrowserTelemetry({
        eventType: "voice.join.failed",
        category: "network",
        roomCode,
      });
      await stopMedia(true);
      if (mountedRef.current) {
        setPhase("failed");
        setError("Voice could not connect. Gameplay is unaffected.");
      }
    } finally {
      operationRef.current = false;
    }
  }, [commitState, roomCode, startHeartbeat, stopMedia]);

  const leave = useCallback(async () => {
    if (operationRef.current || !sessionIdRef.current) return;
    operationRef.current = true;
    if (mountedRef.current) setPhase("leaving");
    const sessionId = sessionIdRef.current;
    await stopMedia(false);
    const result = await browserVoiceClient.leave({
      roomCode,
      voiceSessionId: sessionId,
    });
    if (mountedRef.current) {
      if (result.ok) commitState(result.data);
      setPhase("idle");
      setError(result.ok ? "" : voiceErrorMessage(result.error));
    }
    operationRef.current = false;
  }, [commitState, roomCode, stopMedia]);

  const setEnabled = useCallback(async (enabled: boolean) => {
    const result = await browserVoiceClient.setEnabled(roomCode, enabled);
    if (result.ok) {
      commitState(result.data);
      if (!enabled) await stopMedia(false);
    } else if (mountedRef.current) {
      setError(voiceErrorMessage(result.error));
    }
  }, [commitState, roomCode, stopMedia]);

  const moderate = useCallback(async (
    targetPlayerId: string,
    action: "mute" | "unmute" | "remove" | "restore",
  ) => {
    const result = await browserVoiceClient.moderate(
      roomCode,
      targetPlayerId,
      action,
    );
    if (result.ok) commitState(result.data);
    else if (mountedRef.current) setError(voiceErrorMessage(result.error));
  }, [commitState, roomCode]);

  const switchMicrophone = useCallback(async (deviceId: string) => {
    const engine = engineRef.current;
    if (!engine) return false;
    const media = await requestVoiceMicrophone(deviceId || undefined);
    if (!media.ok) {
      if (mountedRef.current) setError(mediaFailureMessage(media.error.reason));
      return false;
    }
    try {
      localMonitorRef.current?.stop();
      await engine.replaceInputStream(media.stream);
      localStreamRef.current = media.stream;
      localMonitorRef.current = createAudioLevelMonitor(
        media.stream,
        (snapshot) => {
          if (!mountedRef.current) return;
          setLocalLevel(snapshot.smoothedLevel);
          setLocalSpeaking(snapshot.speaking);
        },
      );
      setDevices(await listVoiceMicrophones());
      return true;
    } catch {
      media.stream.getTracks().forEach((track) => track.stop());
      if (mountedRef.current) {
        setError("The selected microphone could not be activated.");
      }
      return false;
    }
  }, []);

  const setCaptureEnabled = useCallback((enabled: boolean) => {
    engineRef.current?.setCaptureEnabled(enabled);
  }, []);

  const remoteMedia: VoiceRemoteMedia[] = (serverState?.participants ?? [])
    .filter((participant) => !participant.isSelf)
    .map((participant) => ({
      participant,
      stream: remoteStreams[participant.voiceSessionId] ?? null,
      peer: peerStates[participant.voiceSessionId] ?? null,
    }));
  const self = serverState?.participants.find(
    (participant) => participant.isSelf,
  ) ?? null;

  return {
    serverState,
    phase,
    error,
    devices,
    remoteMedia,
    self,
    localLevel,
    localSpeaking,
    refresh,
    join,
    leave,
    setEnabled,
    moderate,
    switchMicrophone,
    setCaptureEnabled,
  };
}

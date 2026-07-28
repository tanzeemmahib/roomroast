import type { VoiceSignal } from "./contracts";
import { parseVoiceSignalRow } from "./validation";

export type VoiceSignalSubscription = {
  unsubscribe(): void;
};

export type VoiceSignallingTransport = {
  subscribe(input: {
    channelName: string;
    event: "INSERT";
    schema: "public";
    table: "roomroast_voice_signals";
    filter: string;
    onPayload(value: unknown): void;
    onStatus(status: string): void;
  }): VoiceSignalSubscription;
};

export type VoiceSignalListener = {
  onSignal(signal: VoiceSignal): void;
  onStatus(status: "subscribed" | "disconnected" | "error"): void;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function mapRealtimeStatus(status: string): "subscribed" | "disconnected" | "error" {
  if (status === "SUBSCRIBED") return "subscribed";
  if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") return "error";
  return "disconnected";
}

export function subscribeToVoiceSignals(
  transport: VoiceSignallingTransport | null,
  voiceSessionId: string,
  listener: VoiceSignalListener,
): VoiceSignalSubscription {
  if (!transport || !UUID_PATTERN.test(voiceSessionId)) {
    listener.onStatus("error");
    return { unsubscribe() {} };
  }

  let active = true;
  const highestSequenceBySender = new Map<string, number>();
  const subscription = transport.subscribe({
    channelName: `roomroast:voice:${voiceSessionId}`,
    event: "INSERT",
    schema: "public",
    table: "roomroast_voice_signals",
    filter: `recipient_session_id=eq.${voiceSessionId}`,
    onPayload(value) {
      if (!active) return;
      const signal = parseVoiceSignalRow(value);
      if (
        !signal ||
        signal.recipientSessionId !== voiceSessionId ||
        Date.parse(signal.expiresAt) <= Date.now()
      ) {
        return;
      }
      const previousSequence = highestSequenceBySender.get(signal.senderSessionId) ?? 0;
      if (signal.serverSequence <= previousSequence) return;
      highestSequenceBySender.set(signal.senderSessionId, signal.serverSequence);
      listener.onSignal(signal);
    },
    onStatus(status) {
      if (active) listener.onStatus(mapRealtimeStatus(status));
    },
  });

  return {
    unsubscribe() {
      if (!active) return;
      active = false;
      highestSequenceBySender.clear();
      subscription.unsubscribe();
    },
  };
}

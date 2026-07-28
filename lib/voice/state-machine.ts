export type VoiceConnectionState =
  | { kind: "unavailable"; reason: "unsupported" | "configuration-missing" }
  | { kind: "idle" }
  | { kind: "requesting-permission" }
  | { kind: "ready"; sessionId: string }
  | { kind: "joining"; sessionId: string }
  | { kind: "connected"; sessionId: string }
  | { kind: "reconnecting"; sessionId: string; attempt: number }
  | { kind: "degraded"; sessionId: string; reason: "quality" | "ice" | "signalling" }
  | { kind: "failed"; reason: VoiceFailureReason; retryable: boolean }
  | { kind: "leaving"; sessionId: string };

export type VoiceFailureReason =
  | "permission-denied"
  | "device-unavailable"
  | "voice-full"
  | "restricted"
  | "authorization"
  | "signalling"
  | "ice-failed"
  | "unknown";

export type VoiceStateEvent =
  | { type: "permission-requested" }
  | { type: "permission-granted"; sessionId: string }
  | { type: "join-started" }
  | { type: "joined" }
  | { type: "quality-degraded"; reason: "quality" | "ice" | "signalling" }
  | { type: "quality-restored" }
  | { type: "reconnect-started"; attempt: number }
  | { type: "reconnected" }
  | { type: "failed"; reason: VoiceFailureReason; retryable: boolean }
  | { type: "leave-started" }
  | { type: "left" }
  | { type: "reset" };

export type VoiceTransitionResult =
  | { ok: true; state: VoiceConnectionState }
  | { ok: false; state: VoiceConnectionState; error: "VOICE_INVALID_STATE_TRANSITION" };

function sessionIdFor(state: VoiceConnectionState) {
  return "sessionId" in state ? state.sessionId : null;
}

export function transitionVoiceState(
  state: VoiceConnectionState,
  event: VoiceStateEvent,
): VoiceTransitionResult {
  let next: VoiceConnectionState | null = null;

  switch (event.type) {
    case "permission-requested":
      if (state.kind === "idle" || state.kind === "failed") next = { kind: "requesting-permission" };
      break;
    case "permission-granted":
      if (state.kind === "requesting-permission") next = { kind: "ready", sessionId: event.sessionId };
      break;
    case "join-started":
      if (state.kind === "ready") next = { kind: "joining", sessionId: state.sessionId };
      break;
    case "joined":
      if (state.kind === "joining" || state.kind === "reconnecting") {
        next = { kind: "connected", sessionId: state.sessionId };
      }
      break;
    case "quality-degraded": {
      const sessionId = sessionIdFor(state);
      if (sessionId && (state.kind === "connected" || state.kind === "reconnecting")) {
        next = { kind: "degraded", sessionId, reason: event.reason };
      }
      break;
    }
    case "quality-restored":
      if (state.kind === "degraded") next = { kind: "connected", sessionId: state.sessionId };
      break;
    case "reconnect-started": {
      const sessionId = sessionIdFor(state);
      if (
        sessionId &&
        (state.kind === "connected" || state.kind === "degraded" || state.kind === "reconnecting")
      ) {
        next = { kind: "reconnecting", sessionId, attempt: event.attempt };
      }
      break;
    }
    case "reconnected":
      if (state.kind === "reconnecting" || state.kind === "degraded") {
        next = { kind: "connected", sessionId: state.sessionId };
      }
      break;
    case "failed":
      if (state.kind !== "unavailable" && state.kind !== "leaving") {
        next = { kind: "failed", reason: event.reason, retryable: event.retryable };
      }
      break;
    case "leave-started": {
      const sessionId = sessionIdFor(state);
      if (sessionId && state.kind !== "leaving") next = { kind: "leaving", sessionId };
      break;
    }
    case "left":
      if (state.kind === "leaving") next = { kind: "idle" };
      break;
    case "reset":
      if (state.kind === "failed") next = { kind: "idle" };
      break;
  }

  return next
    ? { ok: true, state: next }
    : { ok: false, state, error: "VOICE_INVALID_STATE_TRANSITION" };
}

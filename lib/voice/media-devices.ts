import type { VoiceFailureReason } from "./state-machine";

export type VoiceMediaFailure = {
  reason: VoiceFailureReason;
  retryable: boolean;
};

export function isVoiceMediaSupported() {
  return Boolean(
    typeof globalThis.navigator !== "undefined" &&
      typeof globalThis.navigator.mediaDevices?.getUserMedia === "function" &&
      "RTCPeerConnection" in globalThis &&
      "MediaStream" in globalThis,
  );
}

export function mapVoiceMediaError(error: unknown): VoiceMediaFailure {
  const name =
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    typeof error.name === "string"
      ? error.name
      : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return { reason: "permission-denied", retryable: true };
    case "NotFoundError":
    case "OverconstrainedError":
    case "NotReadableError":
    case "AbortError":
      return { reason: "device-unavailable", retryable: true };
    default:
      return { reason: "unknown", retryable: true };
  }
}

export async function requestVoiceMicrophone(deviceId?: string) {
  if (!isVoiceMediaSupported()) {
    return {
      ok: false as const,
      error: { reason: "device-unavailable", retryable: false } as VoiceMediaFailure,
    };
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        channelCount: { ideal: 1 },
        echoCancellation: { ideal: true },
        noiseSuppression: { ideal: true },
        autoGainControl: { ideal: true },
      },
      video: false,
    });
    const track = stream.getAudioTracks()[0];
    if (!track) {
      stream.getTracks().forEach((item) => item.stop());
      return {
        ok: false as const,
        error: {
          reason: "device-unavailable",
          retryable: true,
        } as VoiceMediaFailure,
      };
    }
    return { ok: true as const, stream, track };
  } catch (error) {
    return { ok: false as const, error: mapVoiceMediaError(error) };
  }
}

export async function listVoiceMicrophones(): Promise<MediaDeviceInfo[]> {
  if (!globalThis.navigator?.mediaDevices?.enumerateDevices) return [];
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((device) => device.kind === "audioinput");
  } catch {
    return [];
  }
}

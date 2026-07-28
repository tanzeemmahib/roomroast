import { supabase } from "../supabase";
import type { VoiceClientResult, VoiceIceConfiguration } from "./contracts";
import { parseVoiceIceConfiguration } from "./validation";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;

export async function fetchVoiceIceConfiguration(
  roomCode: string,
  voiceSessionId: string,
): Promise<VoiceClientResult<VoiceIceConfiguration>> {
  const code = roomCode.toUpperCase().replace(/[\s-]+/g, "");
  if (!ROOM_CODE_PATTERN.test(code) || !UUID_PATTERN.test(voiceSessionId)) {
    return {
      ok: false,
      error: { code: "VOICE_INVALID_REQUEST", retryable: false },
    };
  }
  if (!supabase) {
    return {
      ok: false,
      error: { code: "VOICE_CONFIGURATION_MISSING", retryable: false },
    };
  }
  try {
    const { data, error } = await supabase.auth.getSession();
    const accessToken = data.session?.access_token;
    if (error || !accessToken) {
      return {
        ok: false,
        error: { code: "VOICE_AUTH_REQUIRED", retryable: false },
      };
    }
    const response = await fetch("/api/voice/ice-config", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ roomCode: code, voiceSessionId }),
      cache: "no-store",
    });
    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        error: { code: "VOICE_AUTH_REQUIRED", retryable: false },
      };
    }
    if (!response.ok) {
      return {
        ok: false,
        error: { code: "VOICE_NETWORK_ERROR", retryable: response.status >= 500 },
      };
    }
    const parsed = parseVoiceIceConfiguration(await response.json());
    if (!parsed) {
      return {
        ok: false,
        error: { code: "VOICE_MALFORMED_RESPONSE", retryable: true },
      };
    }
    return { ok: true, data: parsed };
  } catch {
    return {
      ok: false,
      error: { code: "VOICE_NETWORK_ERROR", retryable: true },
    };
  }
}

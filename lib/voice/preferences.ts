import {
  DEFAULT_PUSH_TO_TALK_KEY,
  type PushToTalkKey,
} from "./push-to-talk";

export const VOICE_PREFERENCES_STORAGE_KEY =
  "roomroast:voice-preferences:v1";

export const PUSH_TO_TALK_KEYS: readonly PushToTalkKey[] = [
  DEFAULT_PUSH_TO_TALK_KEY,
  { code: "KeyV", label: "V" },
  { code: "KeyT", label: "T" },
  { code: "CapsLock", label: "Caps Lock" },
] as const;

export type VoicePreferences = {
  pushToTalk: boolean;
  pushToTalkKey: PushToTalkKey;
  microphoneDeviceId: string | null;
};

export const DEFAULT_VOICE_PREFERENCES: VoicePreferences = {
  pushToTalk: false,
  pushToTalkKey: DEFAULT_PUSH_TO_TALK_KEY,
  microphoneDeviceId: null,
};

export function parseVoicePreferences(value: unknown): VoicePreferences | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (
    Object.keys(record).length !== 4 ||
    record.version !== 1 ||
    typeof record.pushToTalk !== "boolean" ||
    typeof record.pushToTalkKey !== "string" ||
    (
      record.microphoneDeviceId !== null &&
      (
        typeof record.microphoneDeviceId !== "string" ||
        record.microphoneDeviceId.length > 256
      )
    )
  ) {
    return null;
  }
  const key = PUSH_TO_TALK_KEYS.find(
    (candidate) => candidate.code === record.pushToTalkKey,
  );
  if (!key) return null;
  return {
    pushToTalk: record.pushToTalk,
    pushToTalkKey: key,
    microphoneDeviceId: record.microphoneDeviceId as string | null,
  };
}

export function readVoicePreferences(
  storage: Pick<Storage, "getItem"> | null,
): VoicePreferences {
  if (!storage) return DEFAULT_VOICE_PREFERENCES;
  try {
    const raw = storage.getItem(VOICE_PREFERENCES_STORAGE_KEY);
    if (!raw) return DEFAULT_VOICE_PREFERENCES;
    return parseVoicePreferences(JSON.parse(raw)) ??
      DEFAULT_VOICE_PREFERENCES;
  } catch {
    return DEFAULT_VOICE_PREFERENCES;
  }
}

export function writeVoicePreferences(
  storage: Pick<Storage, "setItem"> | null,
  preferences: VoicePreferences,
) {
  if (!storage) return;
  try {
    storage.setItem(
      VOICE_PREFERENCES_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        pushToTalk: preferences.pushToTalk,
        pushToTalkKey: preferences.pushToTalkKey.code,
        microphoneDeviceId: preferences.microphoneDeviceId,
      }),
    );
  } catch {
    // Device preferences are non-authoritative and may be unavailable.
  }
}

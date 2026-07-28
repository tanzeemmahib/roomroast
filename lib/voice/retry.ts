export const VOICE_MAX_RECONNECT_ATTEMPTS = 5;

export function voiceReconnectDelayMs(attempt: number, jitterUnit = 0.5) {
  if (!Number.isInteger(attempt) || attempt < 1 || attempt > VOICE_MAX_RECONNECT_ATTEMPTS) return null;
  const boundedJitter = Math.min(1, Math.max(0, jitterUnit));
  const base = Math.min(8_000, 500 * (2 ** (attempt - 1)));
  return Math.round(base * (0.8 + boundedJitter * 0.4));
}

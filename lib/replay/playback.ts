import type { ReplayEvent } from "./contracts";

export const REPLAY_SPEEDS = [0.5, 1, 1.5, 2] as const;
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];

export function replayStepDelayMs(
  current: ReplayEvent | null,
  next: ReplayEvent,
  speed: ReplaySpeed,
  reducedMotion: boolean,
) {
  if (reducedMotion || !current) return Math.round(500 / speed);
  const elapsed =
    Date.parse(next.serverTimestamp) - Date.parse(current.serverTimestamp);
  const bounded = Math.min(2_500, Math.max(180, elapsed));
  return Math.round(bounded / speed);
}

export function clampReplayCursor(cursor: number, eventCount: number) {
  if (!Number.isFinite(cursor) || !Number.isSafeInteger(eventCount) || eventCount < 0) {
    return 0;
  }
  return Math.min(eventCount, Math.max(0, Math.round(cursor)));
}

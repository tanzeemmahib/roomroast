export const INTRO_STORAGE_KEY = "roomroast:intro-complete";
export const INTRO_MIN_DURATION_MS = 800;
export const INTRO_MAX_DURATION_MS = 1600;
export const INTRO_EXIT_DELAY_MS = 120;
export const INTRO_EXIT_ANIMATION_MS = 280;
export const INTRO_MAX_VISUAL_DURATION_MS =
  INTRO_MAX_DURATION_MS + INTRO_EXIT_DELAY_MS + INTRO_EXIT_ANIMATION_MS;

export type IntroStorage = Pick<Storage, "getItem" | "setItem">;

export function hasCompletedIntro(storage?: IntroStorage | null) {
  if (!storage) return false;
  try {
    return storage.getItem(INTRO_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function markIntroComplete(storage?: IntroStorage | null) {
  if (!storage) return false;
  try {
    storage.setItem(INTRO_STORAGE_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

export function shouldFinishIntro({
  elapsedMs,
  assetsReady,
  minDurationMs = INTRO_MIN_DURATION_MS,
  maxDurationMs = INTRO_MAX_DURATION_MS,
}: {
  elapsedMs: number;
  assetsReady: boolean;
  minDurationMs?: number;
  maxDurationMs?: number;
}) {
  return elapsedMs >= maxDurationMs || (assetsReady && elapsedMs >= minDurationMs);
}

export function introProgressTarget(elapsedMs: number, maxDurationMs = INTRO_MAX_DURATION_MS) {
  const safeElapsed = Math.max(0, elapsedMs);
  const safeMaximum = Math.max(1, maxDurationMs);
  return Math.min(94, 18 + (safeElapsed / safeMaximum) * 76);
}

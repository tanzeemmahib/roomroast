export const INTRO_STORAGE_KEY = "roomroast:intro-complete";
export const INTRO_FACT_STORAGE_KEY = "roomroast:intro-fact";
export const INTRO_MIN_DURATION_MS = 900;
export const INTRO_MAX_DURATION_MS = 2100;
export const INTRO_HARD_TIMEOUT_MS = 2600;
export const INTRO_EXIT_DELAY_MS = 420;
export const INTRO_EXIT_ANIMATION_MS = 360;
export const INTRO_MAX_VISUAL_DURATION_MS =
  INTRO_HARD_TIMEOUT_MS + INTRO_EXIT_DELAY_MS + INTRO_EXIT_ANIMATION_MS;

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

export function shouldReplayIntro(search: string, development: boolean) {
  if (!development) return false;
  return new URLSearchParams(search).get("replayIntro") === "1";
}

export function getIntroFactIndex(storage: IntroStorage | null | undefined, factCount: number, seed = new Date().toISOString().slice(0, 10)) {
  const safeCount = Math.max(1, Math.floor(factCount));
  try {
    const stored = Number(storage?.getItem(INTRO_FACT_STORAGE_KEY));
    if (Number.isInteger(stored) && stored >= 0 && stored < safeCount) return stored;
    const checksum = Array.from(seed).reduce((total, character) => total + character.charCodeAt(0), 0);
    const index = checksum % safeCount;
    storage?.setItem(INTRO_FACT_STORAGE_KEY, String(index));
    return index;
  } catch {
    return 0;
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

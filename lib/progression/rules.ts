export const XP_AWARDS = {
  match_completed: 100,
  match_win: 50,
  reliable_player: 25,
  host_completed: 25,
} as const;

export type XpReason = keyof typeof XP_AWARDS;

export function levelForXp(totalXp: number) {
  if (!Number.isSafeInteger(totalXp) || totalXp < 0) return 1;
  return Math.floor(Math.sqrt(totalXp / 100)) + 1;
}

export function xpThresholdForLevel(level: number) {
  if (!Number.isSafeInteger(level) || level <= 1) return 0;
  return (level - 1) ** 2 * 100;
}

export function xpProgress(totalXp: number) {
  const level = levelForXp(totalXp);
  const currentThreshold = xpThresholdForLevel(level);
  const nextThreshold = xpThresholdForLevel(level + 1);
  return {
    level,
    currentThreshold,
    nextThreshold,
    progress: nextThreshold === currentThreshold
      ? 0
      : (totalXp - currentThreshold) / (nextThreshold - currentThreshold),
  };
}

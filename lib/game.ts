import type { GameMode, Player } from "./types";
export { feedbackMessage } from "./roasts";

export type WildTwist = {
  id: "double-trouble" | "jester-round" | "last-laugh";
  label: string;
  description: string;
};

export function wildTwistFor(questionIndex = 0, totalQuestions = 1): WildTwist {
  if (questionIndex >= Math.max(0, totalQuestions - 1)) {
    return {
      id: "last-laugh",
      label: "Last Laugh",
      description: "Final round comeback bonus is live.",
    };
  }
  if (questionIndex % 3 === 1) {
    return {
      id: "double-trouble",
      label: "Double Trouble",
      description: "This round is worth 2x points.",
    };
  }
  return {
    id: "jester-round",
    label: "Jester Round",
    description: "A school-safe twist adds bonus chaos.",
  };
}

export function calculateScore({
  correct,
  responseMs,
  timeLimitMs,
  streak,
  mode,
  rank,
  playerCount,
  questionIndex = 0,
  totalQuestions = 1,
}: {
  correct: boolean;
  responseMs: number;
  timeLimitMs: number;
  streak: number;
  mode: GameMode;
  rank: number;
  playerCount: number;
  questionIndex?: number;
  totalQuestions?: number;
}) {
  if (!correct) return 0;
  const speedRatio = Math.max(0, 1 - responseMs / timeLimitMs);
  const speedMax = mode === "speed" ? 700 : mode === "survival" ? 440 : 350;
  const speedBonus = Math.round(speedRatio * speedMax);
  const streakBonus = Math.min(streak, 5) * (mode === "friendly" || mode === "wild" || mode === "guard" ? 110 : mode === "chaos" ? 125 : 90);
  const comebackBonus = mode === "comeback" && playerCount > 1
    ? Math.round((rank / (playerCount - 1)) * 350)
    : 0;
  let score = 650 + speedBonus + streakBonus + comebackBonus;

  if (mode === "teams") score += Math.round(Math.min(streak, 4) * 70);
  if (mode === "survival") score += 120;
  if (mode === "guard") score += 80;

  if (mode === "wild" || mode === "chaos") {
    const twist = wildTwistFor(questionIndex, totalQuestions);
    if (twist.id === "jester-round") score += 160;
    if (twist.id === "last-laugh" && playerCount > 1) score += Math.round((rank / (playerCount - 1)) * 480);
    if (twist.id === "double-trouble") score *= 2;
    if (mode === "chaos") score += 90 + ((questionIndex % 4) * 35);
  }

  return Math.round(score);
}

export function sortPlayers(players: Player[]) {
  return [...players].sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt);
}

export function playerBadge(player: Player, rank: number) {
  if (rank === 0) return { icon: "👑", label: "Roast Royalty" };
  if (player.bestStreak >= 4) return { icon: "🔥", label: "Streak Freak" };
  if (player.correctCount >= 6) return { icon: "🧠", label: "Brain Trust" };
  if (player.totalResponseMs > 0 && player.totalResponseMs / Math.max(1, player.correctCount) < 5000) return { icon: "⚡", label: "Quick Draw" };
  return { icon: "🫡", label: "Good Sport" };
}

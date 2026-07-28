import { isRfc3339Timestamp } from "../runtime/timestamp";

export const ACHIEVEMENT_CODES = [
  "first_game",
  "first_win",
  "quick_thinker",
  "perfect_match",
  "social_host",
  "reliable_player",
  "voice_debut",
] as const;
export type AchievementCode = (typeof ACHIEVEMENT_CODES)[number];

export type ProgressionAchievement = {
  code: AchievementCode;
  version: 1;
  title: string;
  description: string;
  icon: string;
  unlockedAt: string;
};

export type ProgressionMatch = {
  matchId: string;
  quizTitle: string;
  rank: number;
  score: number;
  correctCount: number;
  totalQuestions: number;
  isHost: boolean;
  completedAt: string;
};

export type ProgressionProfile = {
  publicId: string;
  displayName: string;
  avatarId: string;
  publicProfile: boolean;
  totalXp: number;
  level: number;
  gamesCompleted: number;
  wins: number;
  totalScore: number;
  correctAnswers: number;
  achievements: ProgressionAchievement[];
  recentMatches: ProgressionMatch[];
};

export type LeaderboardMetric = "wins" | "total_score" | "games_completed";
export type LeaderboardPeriod = "all_time" | "weekly";

export type ProgressionLeaderboardEntry = {
  rank: number;
  publicId: string;
  displayName: string;
  avatarId: string;
  level: number;
  gamesCompleted: number;
  wins: number;
  totalScore: number;
  metricValue: number;
};

export type ProgressionLeaderboard = {
  metric: LeaderboardMetric;
  period: LeaderboardPeriod;
  periodStartedAt: string | null;
  entries: ProgressionLeaderboardEntry[];
  nextAfterRank: number | null;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const AVATAR_IDS = new Set([
  "blaze",
  "brain",
  "bot",
  "frog",
  "ghost",
  "rocket",
  "tiger",
  "alien",
]);
const achievementCodes = new Set<string>(ACHIEVEMENT_CODES);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]) {
  const actual = Object.keys(value);
  return actual.length === keys.length &&
    actual.every((key) => keys.includes(key));
}

function isCount(value: unknown, maximum = 9_000_000_000_000_000): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= maximum
  );
}

function isDisplayName(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length >= 2 &&
    value.length <= 18 &&
    !/[\u0000-\u001f\u007f]/.test(value)
  );
}

function parseAchievement(value: unknown): ProgressionAchievement | null {
  if (!isRecord(value) || !exactKeys(value, [
    "code",
    "version",
    "title",
    "description",
    "icon",
    "unlockedAt",
  ])) return null;
  if (
    typeof value.code !== "string" ||
    !achievementCodes.has(value.code) ||
    value.version !== 1 ||
    typeof value.title !== "string" ||
    value.title.length < 2 ||
    value.title.length > 40 ||
    typeof value.description !== "string" ||
    value.description.length < 5 ||
    value.description.length > 160 ||
    typeof value.icon !== "string" ||
    value.icon.length < 1 ||
    value.icon.length > 8 ||
    !isRfc3339Timestamp(value.unlockedAt)
  ) return null;
  return value as ProgressionAchievement;
}

function parseMatch(value: unknown): ProgressionMatch | null {
  if (!isRecord(value) || !exactKeys(value, [
    "matchId",
    "quizTitle",
    "rank",
    "score",
    "correctCount",
    "totalQuestions",
    "isHost",
    "completedAt",
  ])) return null;
  if (
    !UUID_PATTERN.test(String(value.matchId)) ||
    typeof value.quizTitle !== "string" ||
    value.quizTitle.trim().length < 1 ||
    value.quizTitle.length > 120 ||
    !isCount(value.rank, 20) ||
    value.rank < 1 ||
    !isCount(value.score, 10_000_000) ||
    !isCount(value.correctCount, 10_000) ||
    !isCount(value.totalQuestions, 10_000) ||
    value.totalQuestions < 2 ||
    value.correctCount > value.totalQuestions ||
    typeof value.isHost !== "boolean" ||
    !isRfc3339Timestamp(value.completedAt)
  ) return null;
  return value as ProgressionMatch;
}

export function parseProgressionProfile(
  value: unknown,
): ProgressionProfile | null {
  if (!isRecord(value) || !exactKeys(value, [
    "publicId",
    "displayName",
    "avatarId",
    "publicProfile",
    "totalXp",
    "level",
    "gamesCompleted",
    "wins",
    "totalScore",
    "correctAnswers",
    "achievements",
    "recentMatches",
  ])) return null;
  if (
    !UUID_PATTERN.test(String(value.publicId)) ||
    !isDisplayName(value.displayName) ||
    typeof value.avatarId !== "string" ||
    !AVATAR_IDS.has(value.avatarId) ||
    typeof value.publicProfile !== "boolean" ||
    !isCount(value.totalXp) ||
    !isCount(value.level, 10_000) ||
    value.level < 1 ||
    !isCount(value.gamesCompleted, 1_000_000_000) ||
    !isCount(value.wins, 1_000_000_000) ||
    value.wins > value.gamesCompleted ||
    !isCount(value.totalScore) ||
    !isCount(value.correctAnswers) ||
    !Array.isArray(value.achievements) ||
    value.achievements.length > ACHIEVEMENT_CODES.length ||
    !Array.isArray(value.recentMatches) ||
    value.recentMatches.length > 20
  ) return null;
  const achievements = value.achievements.map(parseAchievement);
  const matches = value.recentMatches.map(parseMatch);
  if (
    achievements.some((achievement) => achievement === null) ||
    matches.some((match) => match === null) ||
    new Set(achievements.map((achievement) => achievement?.code)).size !==
      achievements.length
  ) return null;
  return {
    ...value,
    achievements: achievements as ProgressionAchievement[],
    recentMatches: matches as ProgressionMatch[],
  } as ProgressionProfile;
}

function parseLeaderboardEntry(
  value: unknown,
): ProgressionLeaderboardEntry | null {
  if (!isRecord(value) || !exactKeys(value, [
    "rank",
    "publicId",
    "displayName",
    "avatarId",
    "level",
    "gamesCompleted",
    "wins",
    "totalScore",
    "metricValue",
  ])) return null;
  if (
    !isCount(value.rank, 1_000_000) ||
    value.rank < 1 ||
    !UUID_PATTERN.test(String(value.publicId)) ||
    !isDisplayName(value.displayName) ||
    typeof value.avatarId !== "string" ||
    !AVATAR_IDS.has(value.avatarId) ||
    !isCount(value.level, 10_000) ||
    value.level < 1 ||
    !isCount(value.gamesCompleted, 1_000_000_000) ||
    !isCount(value.wins, 1_000_000_000) ||
    value.wins > value.gamesCompleted ||
    !isCount(value.totalScore) ||
    !isCount(value.metricValue)
  ) return null;
  return value as ProgressionLeaderboardEntry;
}

export function parseProgressionLeaderboard(
  value: unknown,
): ProgressionLeaderboard | null {
  if (!isRecord(value) || !exactKeys(value, [
    "metric",
    "period",
    "periodStartedAt",
    "entries",
    "nextAfterRank",
  ])) return null;
  if (
    value.metric !== "wins" &&
    value.metric !== "total_score" &&
    value.metric !== "games_completed"
  ) return null;
  if (value.period !== "all_time" && value.period !== "weekly") return null;
  if (
    (value.periodStartedAt !== null &&
      !isRfc3339Timestamp(value.periodStartedAt)) ||
    (value.period === "weekly" && value.periodStartedAt === null) ||
    (value.period === "all_time" && value.periodStartedAt !== null) ||
    !Array.isArray(value.entries) ||
    value.entries.length > 50 ||
    (value.nextAfterRank !== null &&
      !isCount(value.nextAfterRank, 1_000_000))
  ) return null;
  const entries = value.entries.map(parseLeaderboardEntry);
  if (entries.some((entry) => entry === null)) return null;
  for (let index = 1; index < entries.length; index += 1) {
    if (entries[index]!.rank <= entries[index - 1]!.rank) return null;
  }
  return { ...value, entries } as ProgressionLeaderboard;
}

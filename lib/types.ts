import type { RoomTheme } from "@/lib/theme";

export type Difficulty = "Easy" | "Medium" | "Hard";
export type GameMode =
  | "classic"
  | "speed"
  | "comeback"
  | "friendly"
  | "wild"
  | "teams"
  | "survival"
  | "guard"
  | "chaos";
export type BotOption = 0 | 1 | 2 | 3 | "auto";
export type RoastIntensity = "mild" | "medium" | "spicy";
export const ROOM_PHASES = ["lobby", "question", "paused", "reveal", "leaderboard", "final"] as const;
export type RoomPhase = (typeof ROOM_PHASES)[number];

export type QuizQuestion = {
  id: string;
  prompt: string;
  choices: [string, string, string, string];
  correctIndex: number;
  explanation?: string;
  timeLimit: number;
};

export type Quiz = {
  id: string;
  title: string;
  description: string;
  category: string;
  difficulty: Difficulty;
  emoji: string;
  accent: string;
  builtIn?: boolean;
  questions: QuizQuestion[];
  updatedAt?: number;
};

export type Avatar = {
  id: string;
  emoji: string;
  label: string;
  color: string;
};

export type PlayerAnswer = {
  choiceIndex: number;
  answeredAt: number;
  responseMs: number;
};

export type Player = {
  id: string;
  nickname: string;
  avatarId: string;
  bot?: boolean;
  ready?: boolean;
  score: number;
  streak: number;
  bestStreak: number;
  correctCount: number;
  totalResponseMs: number;
  lastGain: number;
  lastMessage: string;
  joinedAt: number;
};

export type RoomSettings = {
  quizId: string;
  theme: RoomTheme;
  timePerQuestion: number;
  maxPlayers: number;
  mode: GameMode;
  roastIntensity: RoastIntensity;
  roastGuard: boolean;
  showCorrectAnswer: "immediate" | "after-all";
  allowLateJoin: boolean;
  botOption: BotOption;
};

export type GameRoom = {
  code: string;
  demo?: boolean;
  hostId: string;
  createdAt: number;
  updatedAt: number;
  settings: RoomSettings;
  phase: RoomPhase;
  previousPhase?: RoomPhase;
  currentQuestion: number;
  questionStartedAt: number | null;
  pausedRemainingMs?: number;
  players: Player[];
  answers: Record<string, PlayerAnswer>;
  resultSaved?: boolean;
};

export type GameResult = {
  id: string;
  roomCode?: string;
  quizId?: string;
  quizTitle: string;
  completedAt: number;
  score?: number;
  totalQuestions?: number;
  percentage?: number;
  rankTitle?: string;
  players?: Pick<Player, "nickname" | "avatarId" | "score" | "correctCount" | "bestStreak">[];
};

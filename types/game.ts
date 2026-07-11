export type {
  GameMode,
  GameResult,
  GameRoom as Room,
  Player,
  PlayerAnswer as Answer,
  Quiz,
  QuizQuestion as Question,
  RoomPhase,
  RoomSettings,
} from "@/lib/types";

export type Modifier = {
  id: string;
  label: string;
  description: string;
};

export type PowerCard = {
  id: string;
  label: string;
  effect: string;
};

export type RoundResult = {
  playerId: string;
  correct: boolean;
  scoreDelta: number;
  streak: number;
};

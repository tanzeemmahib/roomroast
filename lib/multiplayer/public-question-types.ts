import type { GameRoom, Player, PlayerAnswer, RoomPhase, RoomSettings } from "../types";

export type RoomroastPublicQuestionMedia = {
  kind: "image" | "audio" | "video";
  url: string;
  alt?: string;
};

/** Participant-safe question data. Answer-key fields are forbidden by type. */
export type RoomroastPublicQuestion = {
  roomId: string;
  questionIndex: number;
  prompt: string;
  choices: [string, string, string, string];
  timeLimit: number;
  media: RoomroastPublicQuestionMedia | null;
};

/** Server-only question data. This type must never enter participant payloads. */
export type RoomroastPrivateQuestion = {
  roomId: string;
  questionIndex: number;
  correctAnswerIndex: number;
  explanation: string | null;
  scoringMetadata: Readonly<Record<string, unknown>>;
};

/** Returned only after the reveal RPC authorizes this exact room and question. */
export type RoomroastRevealedAnswer = Pick<
  RoomroastPrivateQuestion,
  "roomId" | "questionIndex" | "correctAnswerIndex" | "explanation"
>;

/**
 * Remote participant projection. It intentionally omits the shared answer map;
 * participants receive only their own answer plus an aggregate answer count.
 */
export type ParticipantReadableRoom = Pick<
  GameRoom,
  | "code"
  | "createdAt"
  | "updatedAt"
  | "currentQuestion"
  | "questionStartedAt"
  | "pausedRemainingMs"
  | "resultSaved"
> & {
  quizId: string;
  quizTitle: string;
  phase: RoomPhase;
  settings: RoomSettings;
  players: Player[];
  answerCount: number;
  myAnswer: PlayerAnswer | null;
  currentQuestionData: RoomroastPublicQuestion | null;
  revealedAnswer: RoomroastRevealedAnswer | null;
};

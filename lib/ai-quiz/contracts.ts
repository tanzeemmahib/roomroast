import type { Difficulty } from "../types";

export const AI_QUIZ_DIFFICULTIES = ["Easy", "Medium", "Hard"] as const satisfies readonly Difficulty[];
export const AI_QUIZ_TONES = ["Chill", "Spicy", "Menace", "Teacher Mode"] as const;

export type AIQuizTone = (typeof AI_QUIZ_TONES)[number];

export type AIQuizGenerationRequest = {
  topic: string;
  questionCount: number;
  difficulty: Difficulty;
  tone: AIQuizTone;
  category?: string;
  audience?: string;
  customGuidance?: string;
};

export type AIQuizQuestion = {
  id: string;
  questionText: string;
  choices: [string, string, string, string];
  answerIndex: number;
  explanation: string;
  category: string;
  difficulty: Difficulty;
};

export type AIQuizDraft = {
  title: string;
  description: string;
  questions: AIQuizQuestion[];
};

export type AIQuizErrorCode =
  | "AI_QUIZ_UNAUTHORIZED"
  | "AI_QUIZ_INVALID_REQUEST"
  | "AI_QUIZ_CONFIGURATION"
  | "AI_QUIZ_RATE_LIMITED"
  | "AI_QUIZ_TIMEOUT"
  | "AI_QUIZ_ABORTED"
  | "AI_QUIZ_PROVIDER_ERROR"
  | "AI_QUIZ_INVALID_OUTPUT"
  | "AI_QUIZ_INTERNAL_ERROR";

export type AIQuizGenerationResponse =
  | { ok: true; quiz: AIQuizDraft; source: "openai" | "development-mock" }
  | {
      ok: false;
      error: {
        code: AIQuizErrorCode;
        message: string;
        retryable: boolean;
        retryAfterSeconds?: number;
      };
    };

export const AI_QUIZ_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "description", "questions"],
  properties: {
    title: { type: "string", minLength: 3, maxLength: 100 },
    description: { type: "string", minLength: 1, maxLength: 240 },
    questions: {
      type: "array",
      minItems: 1,
      maxItems: 20,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "questionText", "choices", "answerIndex", "explanation", "category", "difficulty"],
        properties: {
          id: { type: "string", minLength: 1, maxLength: 64 },
          questionText: { type: "string", minLength: 10, maxLength: 280 },
          choices: {
            type: "array",
            minItems: 4,
            maxItems: 4,
            items: { type: "string", minLength: 1, maxLength: 120 },
          },
          answerIndex: { type: "integer", minimum: 0, maximum: 3 },
          explanation: { type: "string", minLength: 5, maxLength: 300 },
          category: { type: "string", minLength: 2, maxLength: 60 },
          difficulty: { type: "string", enum: AI_QUIZ_DIFFICULTIES },
        },
      },
    },
  },
} as const;

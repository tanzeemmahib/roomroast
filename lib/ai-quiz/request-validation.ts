import {
  AI_QUIZ_DIFFICULTIES,
  AI_QUIZ_TONES,
  type AIQuizGenerationRequest,
} from "./contracts";

export const AI_QUIZ_REQUEST_LIMITS = {
  bodyBytes: 8_192,
  topic: 120,
  category: 60,
  audience: 80,
  customGuidance: 500,
  minQuestions: 1,
  maxQuestions: 20,
} as const;

type RequestValidationResult =
  | { ok: true; value: AIQuizGenerationRequest }
  | { ok: false; message: string };

const knownKeys = new Set([
  "topic",
  "questionCount",
  "difficulty",
  "tone",
  "category",
  "audience",
  "customGuidance",
]);

const categoryPattern = /^[\p{L}\p{N}][\p{L}\p{N} &+/'().,\-]{0,59}$/u;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanRequiredString(value: unknown, maxLength: number) {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().replace(/\s+/g, " ");
  if (!cleaned || cleaned.length > maxLength || /[\u0000-\u001f\u007f]/u.test(cleaned)) return null;
  return cleaned;
}

function cleanOptionalString(value: unknown, maxLength: number) {
  if (value === undefined) return undefined;
  return cleanRequiredString(value, maxLength);
}

export function validateAIQuizGenerationRequest(value: unknown): RequestValidationResult {
  if (!isPlainObject(value)) return { ok: false, message: "The request body must be a JSON object." };
  if (Object.keys(value).some((key) => !knownKeys.has(key))) {
    return { ok: false, message: "The request contains unsupported fields." };
  }

  const topic = cleanRequiredString(value.topic, AI_QUIZ_REQUEST_LIMITS.topic);
  const category = cleanOptionalString(value.category, AI_QUIZ_REQUEST_LIMITS.category);
  const audience = cleanOptionalString(value.audience, AI_QUIZ_REQUEST_LIMITS.audience);
  const customGuidance = cleanOptionalString(value.customGuidance, AI_QUIZ_REQUEST_LIMITS.customGuidance);

  if (!topic) return { ok: false, message: "Enter a topic between 1 and 120 characters." };
  if (
    !Number.isInteger(value.questionCount)
    || (value.questionCount as number) < AI_QUIZ_REQUEST_LIMITS.minQuestions
    || (value.questionCount as number) > AI_QUIZ_REQUEST_LIMITS.maxQuestions
  ) {
    return { ok: false, message: "Question count must be an integer from 1 through 20." };
  }
  if (!AI_QUIZ_DIFFICULTIES.includes(value.difficulty as (typeof AI_QUIZ_DIFFICULTIES)[number])) {
    return { ok: false, message: "Choose a supported difficulty." };
  }
  if (!AI_QUIZ_TONES.includes(value.tone as (typeof AI_QUIZ_TONES)[number])) {
    return { ok: false, message: "Choose a supported quiz tone." };
  }
  if (value.category !== undefined && (!category || !categoryPattern.test(category))) {
    return { ok: false, message: "Category contains unsupported characters or is too long." };
  }
  if (value.audience !== undefined && !audience) {
    return { ok: false, message: "Audience or grade level is too long or malformed." };
  }
  if (value.customGuidance !== undefined && !customGuidance) {
    return { ok: false, message: "Custom guidance is too long or malformed." };
  }

  return {
    ok: true,
    value: {
      topic,
      questionCount: value.questionCount as number,
      difficulty: value.difficulty as AIQuizGenerationRequest["difficulty"],
      tone: value.tone as AIQuizGenerationRequest["tone"],
      ...(category ? { category } : {}),
      ...(audience ? { audience } : {}),
      ...(customGuidance ? { customGuidance } : {}),
    },
  };
}

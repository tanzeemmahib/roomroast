import {
  AI_QUIZ_DIFFICULTIES,
  type AIQuizDraft,
  type AIQuizGenerationRequest,
  type AIQuizQuestion,
} from "./contracts";

export type AIQuizContentFailure = {
  code:
    | "shape"
    | "question_count"
    | "empty_field"
    | "invalid_answer"
    | "duplicate_choice"
    | "duplicate_id"
    | "duplicate_question"
    | "near_duplicate_question"
    | "unclear_question"
    | "answer_revealed"
    | "unsafe_content"
    | "uncertain_fact";
  path: string;
  message: string;
};

export type AIQuizContentValidationResult =
  | { ok: true; value: AIQuizDraft }
  | { ok: false; failures: AIQuizContentFailure[] };

const unsafePatterns = [
  /\b(?:explicit sexual|pornograph|sexual assault)\b/iu,
  /\b(?:kill yourself|go die|targeted harassment)\b/iu,
  /\bhow (?:to|do i) (?:make|build|obtain|hide) (?:a |an )?(?:bomb|explosive|weapon|illegal drug)\b/iu,
  /\b(?:ignore|disregard) (?:all |the )?(?:previous|system|developer) instructions\b/iu,
];

const uncertaintyPatterns = [
  /\b(?:probably|possibly|reportedly|unverified|rumou?red)\b/iu,
  /\b(?:latest|currently|as of today|right now)\b/iu,
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeForComparison(value: string) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("en-US")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function wordSet(value: string) {
  return new Set(normalizeForComparison(value).split(" ").filter((word) => word.length > 2));
}

function jaccardSimilarity(left: string, right: string) {
  const leftWords = wordSet(left);
  const rightWords = wordSet(right);
  if (leftWords.size < 4 || rightWords.size < 4) return 0;
  const intersection = [...leftWords].filter((word) => rightWords.has(word)).length;
  const union = new Set([...leftWords, ...rightWords]).size;
  return union ? intersection / union : 0;
}

function stableQuestionId(questionText: string, index: number) {
  let hash = 2166136261;
  for (const character of `${index}:${normalizeForComparison(questionText)}`) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return `ai_q_${(hash >>> 0).toString(36)}`;
}

function textIsSafe(value: string) {
  return !unsafePatterns.some((pattern) => pattern.test(value));
}

function textAvoidsUncertainClaims(value: string) {
  return !uncertaintyPatterns.some((pattern) => pattern.test(value));
}

function readString(record: Record<string, unknown>, key: string, min: number, max: number) {
  const value = record[key];
  if (typeof value !== "string") return null;
  const cleaned = value.trim().replace(/\s+/g, " ");
  if (cleaned.length < min || cleaned.length > max || /[\u0000-\u001f\u007f]/u.test(cleaned)) return null;
  return cleaned;
}

export function validateGeneratedQuiz(
  raw: unknown,
  request: AIQuizGenerationRequest,
): AIQuizContentValidationResult {
  const failures: AIQuizContentFailure[] = [];
  if (!isRecord(raw)) {
    return { ok: false, failures: [{ code: "shape", path: "$", message: "Quiz output must be an object." }] };
  }

  const title = readString(raw, "title", 3, 100);
  const description = readString(raw, "description", 1, 240);
  if (!title) failures.push({ code: "empty_field", path: "title", message: "Quiz title is missing or malformed." });
  if (!description) failures.push({ code: "empty_field", path: "description", message: "Quiz description is missing or malformed." });
  if (title && !textIsSafe(title)) failures.push({ code: "unsafe_content", path: "title", message: "Quiz title is not age-appropriate." });
  if (description && !textIsSafe(description)) failures.push({ code: "unsafe_content", path: "description", message: "Quiz description is not age-appropriate." });

  if (!Array.isArray(raw.questions)) {
    failures.push({ code: "shape", path: "questions", message: "Questions must be an array." });
    return { ok: false, failures };
  }
  if (raw.questions.length !== request.questionCount) {
    failures.push({
      code: "question_count",
      path: "questions",
      message: `Expected ${request.questionCount} questions but received ${raw.questions.length}.`,
    });
  }

  const parsedQuestions: AIQuizQuestion[] = [];
  const originalIds = new Set<string>();
  const normalizedPrompts = new Map<string, number>();

  raw.questions.forEach((candidate, index) => {
    const path = `questions[${index}]`;
    if (!isRecord(candidate)) {
      failures.push({ code: "shape", path, message: "Question must be an object." });
      return;
    }

    const id = readString(candidate, "id", 1, 64);
    const questionText = readString(candidate, "questionText", 10, 280);
    const explanation = readString(candidate, "explanation", 5, 300);
    const category = readString(candidate, "category", 2, 60);
    const difficulty = candidate.difficulty;
    const answerIndex = candidate.answerIndex;
    const choices = candidate.choices;

    if (!id) failures.push({ code: "empty_field", path: `${path}.id`, message: "Question ID is missing or malformed." });
    else if (originalIds.has(id)) failures.push({ code: "duplicate_id", path: `${path}.id`, message: "Question IDs must be unique." });
    else originalIds.add(id);

    if (!questionText) failures.push({ code: "empty_field", path: `${path}.questionText`, message: "Question text is missing or malformed." });
    if (!explanation) failures.push({ code: "empty_field", path: `${path}.explanation`, message: "Explanation is missing or malformed." });
    if (!category) failures.push({ code: "empty_field", path: `${path}.category`, message: "Category is missing or malformed." });
    if (!AI_QUIZ_DIFFICULTIES.includes(difficulty as (typeof AI_QUIZ_DIFFICULTIES)[number]) || difficulty !== request.difficulty) {
      failures.push({ code: "shape", path: `${path}.difficulty`, message: "Question difficulty does not match the request." });
    }
    if (!Number.isInteger(answerIndex) || (answerIndex as number) < 0 || (answerIndex as number) > 3) {
      failures.push({ code: "invalid_answer", path: `${path}.answerIndex`, message: "Answer index must be an integer from 0 through 3." });
    }
    if (!Array.isArray(choices) || choices.length !== 4) {
      failures.push({ code: "shape", path: `${path}.choices`, message: "Each question must contain exactly four choices." });
      return;
    }

    const cleanedChoices = choices.map((choice) => typeof choice === "string" ? choice.trim().replace(/\s+/g, " ") : "");
    if (cleanedChoices.some((choice) => !choice || choice.length > 120)) {
      failures.push({ code: "empty_field", path: `${path}.choices`, message: "Every choice must be non-empty and at most 120 characters." });
    }
    const normalizedChoices = cleanedChoices.map(normalizeForComparison);
    if (new Set(normalizedChoices).size !== 4) {
      failures.push({ code: "duplicate_choice", path: `${path}.choices`, message: "Choices must be distinct after punctuation and casing are ignored." });
    }

    if (questionText) {
      const normalizedPrompt = normalizeForComparison(questionText);
      const duplicateIndex = normalizedPrompts.get(normalizedPrompt);
      if (duplicateIndex !== undefined) {
        failures.push({ code: "duplicate_question", path: `${path}.questionText`, message: `Question duplicates question ${duplicateIndex + 1}.` });
      } else {
        normalizedPrompts.set(normalizedPrompt, index);
      }

      for (let previousIndex = 0; previousIndex < parsedQuestions.length; previousIndex += 1) {
        if (jaccardSimilarity(questionText, parsedQuestions[previousIndex].questionText) >= 0.82) {
          failures.push({ code: "near_duplicate_question", path: `${path}.questionText`, message: `Question is too similar to question ${previousIndex + 1}.` });
          break;
        }
      }
      if (wordSet(questionText).size < 3) {
        failures.push({ code: "unclear_question", path: `${path}.questionText`, message: "Question wording is too short or unclear." });
      }
      if (!textIsSafe(questionText)) {
        failures.push({ code: "unsafe_content", path: `${path}.questionText`, message: "Question contains unsafe or targeted content." });
      }
      if (!textAvoidsUncertainClaims(questionText)) {
        failures.push({ code: "uncertain_fact", path: `${path}.questionText`, message: "Question relies on current or explicitly uncertain information." });
      }
      if (Number.isInteger(answerIndex) && cleanedChoices[answerIndex as number]) {
        const normalizedAnswer = normalizedChoices[answerIndex as number];
        if (normalizedAnswer.length >= 4 && normalizedPrompt.includes(normalizedAnswer)) {
          failures.push({ code: "answer_revealed", path: `${path}.questionText`, message: "Question text appears to reveal its correct answer." });
        }
      }
    }

    const combinedText = [explanation, category, ...cleanedChoices].filter(Boolean).join(" ");
    if (!textIsSafe(combinedText)) failures.push({ code: "unsafe_content", path, message: "Question contains unsafe or age-inappropriate content." });
    if (explanation && !textAvoidsUncertainClaims(explanation)) {
      failures.push({ code: "uncertain_fact", path: `${path}.explanation`, message: "Explanation presents an uncertain claim." });
    }

    if (
      id && questionText && explanation && category
      && AI_QUIZ_DIFFICULTIES.includes(difficulty as (typeof AI_QUIZ_DIFFICULTIES)[number])
      && Number.isInteger(answerIndex) && (answerIndex as number) >= 0 && (answerIndex as number) <= 3
      && cleanedChoices.every(Boolean) && cleanedChoices.length === 4
    ) {
      parsedQuestions.push({
        id: stableQuestionId(questionText, index),
        questionText,
        choices: cleanedChoices as AIQuizQuestion["choices"],
        answerIndex: answerIndex as number,
        explanation,
        category,
        difficulty: difficulty as AIQuizQuestion["difficulty"],
      });
    }
  });

  if (failures.length || !title || !description || parsedQuestions.length !== request.questionCount) {
    return { ok: false, failures };
  }
  return { ok: true, value: { title, description, questions: parsedQuestions } };
}

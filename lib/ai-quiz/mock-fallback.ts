import { generateMockQuiz } from "../quiz-generator";

import type { AIQuizDraft, AIQuizGenerationRequest } from "./contracts";

export function generateDevelopmentMockDraft(request: AIQuizGenerationRequest): AIQuizDraft {
  const mock = generateMockQuiz({
    topic: request.topic,
    difficulty: request.difficulty,
    questionCount: request.questionCount,
    tone: request.tone,
  });
  return {
    title: mock.title,
    description: mock.description,
    questions: mock.questions.map((question) => ({
      id: question.id,
      questionText: question.prompt,
      choices: question.choices,
      answerIndex: question.correctIndex,
      explanation: question.explanation?.trim() || "Review the correct choice before using this development draft.",
      category: request.category || mock.category,
      difficulty: request.difficulty,
    })),
  };
}

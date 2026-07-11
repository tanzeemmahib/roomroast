import { DEMO_QUIZZES } from "@/lib/quiz-data";

export const SEEDED_QUESTIONS = DEMO_QUIZZES.flatMap((quiz) =>
  quiz.questions.map((question) => ({
    ...question,
    quizId: quiz.id,
    category: quiz.category,
    difficulty: quiz.difficulty,
  })),
);

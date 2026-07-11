import { QuizRunner } from "@/components/quiz-runner";

export default async function PlayQuizPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <QuizRunner quizId={id} />;
}

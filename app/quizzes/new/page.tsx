import { QuizEditor } from "@/components/quiz-editor";

export default async function NewQuizPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const params = await searchParams;
  return <QuizEditor mode={params.mode === "ai" ? "ai" : "manual"} />;
}

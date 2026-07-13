import { handleAIQuizGenerationRequest } from "@/lib/ai-quiz/http-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleAIQuizGenerationRequest(request);
}

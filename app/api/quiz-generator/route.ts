import { handleAuthenticatedAIQuizGenerationRequest } from "@/lib/ai-quiz/authenticated-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleAuthenticatedAIQuizGenerationRequest(request);
}

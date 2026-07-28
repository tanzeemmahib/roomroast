import { handleAIGameMasterWorkerRequest } from "@/lib/ai-game-master/worker-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleAIGameMasterWorkerRequest(request);
}

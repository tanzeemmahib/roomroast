import { handleVoiceIceConfigRequest } from "@/lib/voice/ice-config-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleVoiceIceConfigRequest(request);
}

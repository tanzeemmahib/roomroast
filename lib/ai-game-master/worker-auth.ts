import { createHash, timingSafeEqual } from "node:crypto";

type WorkerEnvironment = {
  ROOMROAST_AI_WORKER_SECRET?: string;
};

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

export function authenticateAIGameMasterWorker(
  request: Request,
  environment: WorkerEnvironment = {
    ROOMROAST_AI_WORKER_SECRET: process.env.ROOMROAST_AI_WORKER_SECRET,
  },
) {
  const expected = environment.ROOMROAST_AI_WORKER_SECRET;
  const provided = request.headers.get("x-roomroast-worker-secret");
  if (
    !expected ||
    expected.length < 32 ||
    expected.length > 512 ||
    !provided ||
    provided.length < 32 ||
    provided.length > 512
  ) return false;
  return timingSafeEqual(digest(expected), digest(provided));
}

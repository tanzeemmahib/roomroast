import type { AIGameMasterProvider } from "./provider";
import { createOpenAIGameMasterProvider } from "./provider";
import { processOneAIGameMasterJob } from "./processor";
import {
  createDefaultAIGameMasterRepository,
  type AIGameMasterRepository,
} from "./repository";
import { authenticateAIGameMasterWorker } from "./worker-auth";

type WorkerEnvironment = {
  ROOMROAST_AI_GM_ENABLED?: string;
  ROOMROAST_AI_GM_MODEL?: string;
  OPENAI_API_KEY?: string;
};

type WorkerHandlerDependencies = {
  env?: WorkerEnvironment;
  authenticateWorker?: (request: Request) => boolean;
  repositoryFactory?: () => AIGameMasterRepository | null;
  providerFactory?: () => AIGameMasterProvider;
  workerIdFactory?: () => string;
  now?: () => number;
};

const DEFAULT_MODEL = "gpt-5.6-terra";
const SUPPORTED_MODELS = new Set([DEFAULT_MODEL]);

function json(
  body: {
    ok: boolean;
    status:
      | "unauthorized"
      | "disabled"
      | "invalid_request"
      | "unavailable"
      | "idle"
      | "produced"
      | "retry_scheduled"
      | "fallback"
      | "failed";
  },
  status: number,
) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function hasRequestBody(request: Request) {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > 0) return true;
  if (!request.body) return false;
  const reader = request.body.getReader();
  try {
    const first = await reader.read();
    if (!first.done && first.value.byteLength > 0) {
      await reader.cancel().catch(() => undefined);
      return true;
    }
    return false;
  } catch {
    return true;
  } finally {
    reader.releaseLock();
  }
}

export async function handleAIGameMasterWorkerRequest(
  request: Request,
  dependencies: WorkerHandlerDependencies = {},
) {
  const env = dependencies.env ?? process.env;
  const authenticate = dependencies.authenticateWorker ??
    ((input: Request) => authenticateAIGameMasterWorker(input));
  if (!authenticate(request)) {
    return json({ ok: false, status: "unauthorized" }, 401);
  }
  if (await hasRequestBody(request)) {
    return json({ ok: false, status: "invalid_request" }, 400);
  }
  if (env.ROOMROAST_AI_GM_ENABLED !== "true") {
    return json({ ok: false, status: "disabled" }, 404);
  }

  const model = env.ROOMROAST_AI_GM_MODEL?.trim() || DEFAULT_MODEL;
  const apiKey = env.OPENAI_API_KEY;
  if (
    !SUPPORTED_MODELS.has(model) ||
    !apiKey ||
    apiKey.length < 20 ||
    apiKey.length > 512 ||
    /\s/.test(apiKey)
  ) {
    return json({ ok: false, status: "unavailable" }, 503);
  }
  const repository = (dependencies.repositoryFactory ??
    createDefaultAIGameMasterRepository)();
  if (!repository) {
    return json({ ok: false, status: "unavailable" }, 503);
  }

  const providerFactory = dependencies.providerFactory ??
    (() => createOpenAIGameMasterProvider({ apiKey, model }));
  const result = await processOneAIGameMasterJob({
    repository,
    providerFactory,
    workerId: dependencies.workerIdFactory?.() ?? crypto.randomUUID(),
    signal: request.signal,
    now: dependencies.now,
  });
  if (result.status === "failed") {
    return json({ ok: false, status: "failed" }, 503);
  }
  return json({ ok: true, status: result.status }, 200);
}

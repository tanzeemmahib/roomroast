import type {
  AIQuizErrorCode,
  AIQuizGenerationResponse,
  AIQuizGenerationRequest,
} from "./contracts";
import { validateGeneratedQuiz } from "./content-validation";
import { generateValidatedQuizDraft } from "./generation-service";
import { generateDevelopmentMockDraft } from "./mock-fallback";
import {
  createOpenAIQuizProvider,
  QuizProviderError,
  type QuizGenerationProvider,
} from "./openai-provider";
import {
  InMemoryQuizGenerationRateLimiter,
  rateLimitKeyForRequest,
  rateLimitKeyForUser,
  type QuizGenerationRateLimiter,
} from "./rate-limit";
import { AI_QUIZ_REQUEST_LIMITS, validateAIQuizGenerationRequest } from "./request-validation";

type RuntimeEnvironment = {
  OPENAI_API_KEY?: string;
  OPENAI_QUIZ_MODEL?: string;
  AI_QUIZ_MOCK_FALLBACK?: string;
  NODE_ENV?: string;
  VERCEL?: string;
};

type HandlerDependencies = {
  env?: RuntimeEnvironment;
  limiter?: QuizGenerationRateLimiter;
  providerFactory?: (configuration: { apiKey: string; model: string }) => QuizGenerationProvider;
  mockGenerator?: (request: AIQuizGenerationRequest) => ReturnType<typeof generateDevelopmentMockDraft>;
};

export type AIQuizRequestContext = {
  authenticatedUserId: string;
};

const defaultLimiter = new InMemoryQuizGenerationRateLimiter();
const DEFAULT_QUIZ_MODEL = "gpt-5.6-terra";
const SUPPORTED_QUIZ_MODELS = new Set([DEFAULT_QUIZ_MODEL]);

function responseHeaders(extra?: HeadersInit) {
  return {
    "Cache-Control": "no-store, max-age=0",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    ...extra,
  };
}

function successResponse(body: Extract<AIQuizGenerationResponse, { ok: true }>) {
  return Response.json(body, { status: 200, headers: responseHeaders() });
}

function errorResponse(
  status: number,
  code: AIQuizErrorCode,
  message: string,
  retryable: boolean,
  retryAfterSeconds?: number,
) {
  const body: AIQuizGenerationResponse = {
    ok: false,
    error: {
      code,
      message,
      retryable,
      ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
    },
  };
  return Response.json(body, {
    status,
    headers: responseHeaders(retryAfterSeconds ? { "Retry-After": String(retryAfterSeconds) } : undefined),
  });
}

function providerErrorResponse(error: QuizProviderError) {
  if (error.kind === "rate_limit") {
    return errorResponse(429, "AI_QUIZ_RATE_LIMITED", "Quiz generation is busy right now. Wait a moment and try again.", true, 30);
  }
  if (error.kind === "timeout") {
    return errorResponse(504, "AI_QUIZ_TIMEOUT", "Quiz generation took too long. Please try again.", true);
  }
  if (error.kind === "aborted") {
    return errorResponse(499, "AI_QUIZ_ABORTED", "Quiz generation was canceled.", true);
  }
  if (error.kind === "invalid_output") {
    return errorResponse(422, "AI_QUIZ_INVALID_OUTPUT", "The generated draft could not be validated. Try a clearer topic.", true);
  }
  return errorResponse(502, "AI_QUIZ_PROVIDER_ERROR", "Quiz generation is temporarily unavailable. Please try again.", true);
}

async function readBoundedRequestBody(request: Request) {
  if (!request.body) return { ok: true as const, text: "" };

  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let byteLength = 0;
  let text = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      byteLength += chunk.value.byteLength;
      if (byteLength > AI_QUIZ_REQUEST_LIMITS.bodyBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false as const, tooLarge: true as const };
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
    return { ok: true as const, text };
  } catch {
    return { ok: false as const, tooLarge: false as const };
  } finally {
    reader.releaseLock();
  }
}

function explicitDevelopmentFallbackEnabled(env: RuntimeEnvironment) {
  return env.NODE_ENV !== "production" && env.AI_QUIZ_MOCK_FALLBACK === "true";
}

function developmentMockResponse(
  request: AIQuizGenerationRequest,
  mockGenerator: NonNullable<HandlerDependencies["mockGenerator"]>,
) {
  const validation = validateGeneratedQuiz(mockGenerator(request), request);
  if (!validation.ok) {
    return errorResponse(500, "AI_QUIZ_INTERNAL_ERROR", "The development fallback could not create a valid draft.", false);
  }
  return successResponse({ ok: true, quiz: validation.value, source: "development-mock" });
}

export async function handleAIQuizGenerationRequest(
  request: Request,
  context: AIQuizRequestContext,
  dependencies: HandlerDependencies = {},
) {
  if (!context.authenticatedUserId || context.authenticatedUserId.length > 128) {
    return errorResponse(401, "AI_QUIZ_UNAUTHORIZED", "Sign in to generate a quiz.", false);
  }
  if (request.method !== "POST") {
    return errorResponse(405, "AI_QUIZ_INVALID_REQUEST", "Only POST requests are supported.", false);
  }
  if (!request.headers.get("content-type")?.toLocaleLowerCase().startsWith("application/json")) {
    return errorResponse(415, "AI_QUIZ_INVALID_REQUEST", "Content-Type must be application/json.", false);
  }
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(contentLength) && contentLength > AI_QUIZ_REQUEST_LIMITS.bodyBytes) {
    return errorResponse(413, "AI_QUIZ_INVALID_REQUEST", "The quiz request is too large.", false);
  }

  let body: unknown;
  try {
    const bodyResult = await readBoundedRequestBody(request);
    if (!bodyResult.ok && bodyResult.tooLarge) {
      return errorResponse(413, "AI_QUIZ_INVALID_REQUEST", "The quiz request is too large.", false);
    }
    if (!bodyResult.ok) throw new Error("Invalid request body.");
    body = JSON.parse(bodyResult.text) as unknown;
  } catch {
    if (request.signal.aborted) return errorResponse(499, "AI_QUIZ_ABORTED", "Quiz generation was canceled.", true);
    return errorResponse(400, "AI_QUIZ_INVALID_REQUEST", "The request body is not valid JSON.", false);
  }

  const validation = validateAIQuizGenerationRequest(body);
  if (!validation.ok) return errorResponse(400, "AI_QUIZ_INVALID_REQUEST", validation.message, false);

  const env = dependencies.env ?? process.env;
  if (env.NODE_ENV === "production" && env.VERCEL !== "1") {
    return errorResponse(503, "AI_QUIZ_CONFIGURATION", "AI quiz rate limiting is not configured for this deployment.", false);
  }
  const limiter = dependencies.limiter ?? defaultLimiter;
  const userRateLimit = limiter.consume(rateLimitKeyForUser(context.authenticatedUserId));
  if (!userRateLimit.allowed) {
    return errorResponse(
      429,
      "AI_QUIZ_RATE_LIMITED",
      "Too many quiz-generation requests. Wait before trying again.",
      true,
      userRateLimit.retryAfterSeconds,
    );
  }
  const requestRateLimit = limiter.consume(rateLimitKeyForRequest(request, env.VERCEL === "1"));
  if (!requestRateLimit.allowed) {
    return errorResponse(
      429,
      "AI_QUIZ_RATE_LIMITED",
      "Too many quiz-generation requests. Wait before trying again.",
      true,
      requestRateLimit.retryAfterSeconds,
    );
  }

  const fallbackEnabled = explicitDevelopmentFallbackEnabled(env);
  const mockGenerator = dependencies.mockGenerator ?? generateDevelopmentMockDraft;
  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    if (fallbackEnabled) return developmentMockResponse(validation.value, mockGenerator);
    return errorResponse(503, "AI_QUIZ_CONFIGURATION", "AI quiz generation is not configured.", false);
  }

  const model = env.OPENAI_QUIZ_MODEL?.trim() || DEFAULT_QUIZ_MODEL;
  if (!SUPPORTED_QUIZ_MODELS.has(model)) {
    return errorResponse(503, "AI_QUIZ_CONFIGURATION", "AI quiz generation is not configured for the requested model.", false);
  }

  try {
    const provider = (dependencies.providerFactory ?? createOpenAIQuizProvider)({
      apiKey,
      model,
    });
    const quiz = await generateValidatedQuizDraft({ request: validation.value, provider, signal: request.signal });
    return successResponse({ ok: true, quiz, source: "openai" });
  } catch (error) {
    if (fallbackEnabled) return developmentMockResponse(validation.value, mockGenerator);
    if (error instanceof QuizProviderError) return providerErrorResponse(error);
    return errorResponse(500, "AI_QUIZ_INTERNAL_ERROR", "Quiz generation could not be completed.", true);
  }
}

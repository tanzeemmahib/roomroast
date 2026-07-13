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
  type QuizGenerationRateLimiter,
} from "./rate-limit";
import { AI_QUIZ_REQUEST_LIMITS, validateAIQuizGenerationRequest } from "./request-validation";

type RuntimeEnvironment = {
  OPENAI_API_KEY?: string;
  OPENAI_QUIZ_MODEL?: string;
  AI_QUIZ_MOCK_FALLBACK?: string;
  NODE_ENV?: string;
};

type HandlerDependencies = {
  env?: RuntimeEnvironment;
  limiter?: QuizGenerationRateLimiter;
  providerFactory?: (configuration: { apiKey: string; model: string }) => QuizGenerationProvider;
  mockGenerator?: (request: AIQuizGenerationRequest) => ReturnType<typeof generateDevelopmentMockDraft>;
};

const defaultLimiter = new InMemoryQuizGenerationRateLimiter();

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
    return errorResponse(429, "AI_QUIZ_RATE_LIMITED", "Quiz generation is busy right now. Wait a moment and try again.", true);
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

export async function handleAIQuizGenerationRequest(request: Request, dependencies: HandlerDependencies = {}) {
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
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > AI_QUIZ_REQUEST_LIMITS.bodyBytes) {
      return errorResponse(413, "AI_QUIZ_INVALID_REQUEST", "The quiz request is too large.", false);
    }
    body = JSON.parse(text) as unknown;
  } catch {
    if (request.signal.aborted) return errorResponse(499, "AI_QUIZ_ABORTED", "Quiz generation was canceled.", true);
    return errorResponse(400, "AI_QUIZ_INVALID_REQUEST", "The request body is not valid JSON.", false);
  }

  const validation = validateAIQuizGenerationRequest(body);
  if (!validation.ok) return errorResponse(400, "AI_QUIZ_INVALID_REQUEST", validation.message, false);

  const limiter = dependencies.limiter ?? defaultLimiter;
  const rateLimit = limiter.consume(rateLimitKeyForRequest(request));
  if (!rateLimit.allowed) {
    return errorResponse(
      429,
      "AI_QUIZ_RATE_LIMITED",
      "Too many quiz-generation requests. Wait before trying again.",
      true,
      rateLimit.retryAfterSeconds,
    );
  }

  const env = dependencies.env ?? process.env;
  const fallbackEnabled = explicitDevelopmentFallbackEnabled(env);
  const mockGenerator = dependencies.mockGenerator ?? generateDevelopmentMockDraft;
  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    if (fallbackEnabled) return developmentMockResponse(validation.value, mockGenerator);
    return errorResponse(503, "AI_QUIZ_CONFIGURATION", "AI quiz generation is not configured.", false);
  }

  try {
    const provider = (dependencies.providerFactory ?? createOpenAIQuizProvider)({
      apiKey,
      model: env.OPENAI_QUIZ_MODEL?.trim() || "gpt-5.6-terra",
    });
    const quiz = await generateValidatedQuizDraft({ request: validation.value, provider, signal: request.signal });
    return successResponse({ ok: true, quiz, source: "openai" });
  } catch (error) {
    if (fallbackEnabled) return developmentMockResponse(validation.value, mockGenerator);
    if (error instanceof QuizProviderError) return providerErrorResponse(error);
    return errorResponse(500, "AI_QUIZ_INTERNAL_ERROR", "Quiz generation could not be completed.", true);
  }
}

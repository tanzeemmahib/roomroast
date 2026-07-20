import type { AIQuizGenerationResponse } from "./contracts";
import {
  handleAIQuizGenerationRequest,
  type AIQuizRequestContext,
} from "./http-handler";
import { authenticateAIQuizRequest } from "./request-auth";

type AuthenticatedHandlerDependencies = {
  authenticateRequest?: (request: Request) => Promise<string | null>;
  handleRequest?: (request: Request, context: AIQuizRequestContext) => Promise<Response>;
};

function unauthorizedResponse() {
  const body: AIQuizGenerationResponse = {
    ok: false,
    error: {
      code: "AI_QUIZ_UNAUTHORIZED",
      message: "Sign in to generate a quiz.",
      retryable: false,
    },
  };
  return Response.json(body, {
    status: 401,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function handleAuthenticatedAIQuizGenerationRequest(
  request: Request,
  dependencies: AuthenticatedHandlerDependencies = {},
) {
  const authenticate = dependencies.authenticateRequest ?? authenticateAIQuizRequest;
  const handle = dependencies.handleRequest ?? handleAIQuizGenerationRequest;
  let authenticatedUserId: string | null = null;
  try {
    authenticatedUserId = await authenticate(request);
  } catch {
    // Authentication failures intentionally share one non-sensitive response.
  }
  if (!authenticatedUserId) return unauthorizedResponse();
  return handle(request, { authenticatedUserId });
}

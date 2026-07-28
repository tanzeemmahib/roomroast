import {
  authenticateServerRequest,
  bearerAccessToken,
  type ServerRequestAuthDependencies,
} from "../auth/server-request-auth";

export { bearerAccessToken };
type RequestAuthDependencies = ServerRequestAuthDependencies;

export async function authenticateAIQuizRequest(
  request: Request,
  dependencies: RequestAuthDependencies = {},
) {
  const verified = await authenticateServerRequest(request, dependencies);
  return verified?.userId ?? null;
}

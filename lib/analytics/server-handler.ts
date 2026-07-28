import {
  authenticateServerRequest,
  type VerifiedServerRequest,
} from "../auth/server-request-auth";
import { dateRangeIsValid } from "./metric-definitions";
import {
  parseAnalyticsDashboard,
  type AnalyticsApiResponse,
} from "./contracts";
import { consumeAnalyticsAdminRateLimit } from "./admin-rate-limit";

type HandlerDependencies = {
  authenticateRequest?: (
    request: Request,
  ) => Promise<VerifiedServerRequest | null>;
  isAdmin?: (verifiedUserId: string) => boolean;
  loadDashboard?: (range: {
    from: string;
    to: string;
  }) => Promise<unknown>;
  consumeRateLimit?: (
    verifiedUserId: string,
  ) => { allowed: boolean; retryAfterSeconds: number };
  now?: () => Date;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function adminAllowlist() {
  const raw = process.env.ROOMROAST_ANALYTICS_ADMIN_USER_IDS;
  if (!raw) return new Set<string>();
  const entries = raw.split(",").map((entry) => entry.trim()).filter(Boolean);
  if (
    entries.length > 50 ||
    entries.some((entry) => !UUID_PATTERN.test(entry))
  ) return new Set<string>();
  return new Set(entries);
}

function response(
  body: AnalyticsApiResponse,
  status: number,
  extraHeaders: Record<string, string> = {},
) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

function errorResponse(
  code: Extract<AnalyticsApiResponse, { ok: false }>["error"]["code"],
  status: number,
  message: string,
  retryable: boolean,
  headers?: Record<string, string>,
) {
  return response({
    ok: false,
    error: { code, message, retryable },
  }, status, headers);
}

function parseRange(request: Request, now: Date) {
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return null;
  }
  const defaultTo = now;
  const defaultFrom = new Date(defaultTo.getTime() - 30 * 24 * 60 * 60 * 1000);
  const fromText = url.searchParams.get("from");
  const toText = url.searchParams.get("to");
  const from = fromText ? new Date(fromText) : defaultFrom;
  const to = toText ? new Date(toText) : defaultTo;
  if (!dateRangeIsValid(from, to, now)) return null;
  return { from: from.toISOString(), to: to.toISOString() };
}

export async function handleAnalyticsDashboardRequest(
  request: Request,
  dependencies: HandlerDependencies = {},
) {
  const authenticate = dependencies.authenticateRequest ??
    authenticateServerRequest;
  const verified = await authenticate(request);
  if (!verified) {
    return errorResponse(
      "ANALYTICS_UNAUTHORIZED",
      401,
      "Sign in to access analytics.",
      false,
    );
  }

  const isAdmin = dependencies.isAdmin ??
    ((userId: string) => adminAllowlist().has(userId));
  if (!isAdmin(verified.userId)) {
    return errorResponse(
      "ANALYTICS_FORBIDDEN",
      403,
      "Analytics access is restricted.",
      false,
    );
  }

  const limit = (dependencies.consumeRateLimit ??
    consumeAnalyticsAdminRateLimit)(verified.userId);
  if (!limit.allowed) {
    return errorResponse(
      "ANALYTICS_UNAVAILABLE",
      429,
      "Analytics is temporarily rate limited.",
      true,
      { "Retry-After": String(limit.retryAfterSeconds) },
    );
  }

  const range = parseRange(request, dependencies.now?.() ?? new Date());
  if (!range) {
    return errorResponse(
      "ANALYTICS_INVALID_RANGE",
      400,
      "Choose a valid date range of at most 366 days.",
      false,
    );
  }

  try {
    const loadDashboard = dependencies.loadDashboard;
    if (!loadDashboard) {
      return errorResponse(
        "ANALYTICS_UNAVAILABLE",
        503,
        "Analytics is not available right now.",
        true,
      );
    }
    const data = parseAnalyticsDashboard(await loadDashboard(range));
    if (!data) {
      return errorResponse(
        "ANALYTICS_UNAVAILABLE",
        503,
        "Analytics is not available right now.",
        true,
      );
    }
    return response({ ok: true, data }, 200);
  } catch {
    return errorResponse(
      "ANALYTICS_UNAVAILABLE",
      503,
      "Analytics is not available right now.",
      true,
    );
  }
}

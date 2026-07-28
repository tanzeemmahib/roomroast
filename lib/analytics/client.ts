import {
  parseAnalyticsApiResponse,
  type AnalyticsApiResponse,
  type AnalyticsDashboard,
} from "./contracts";
import { dateRangeIsValid } from "./metric-definitions";

export type AnalyticsClientError =
  Extract<AnalyticsApiResponse, { ok: false }>["error"];

export type AnalyticsClientResult =
  | { ok: true; data: AnalyticsDashboard }
  | { ok: false; error: AnalyticsClientError };

export type AnalyticsHttpAdapter = {
  getAccessToken(): Promise<{ accessToken: string | null; error: unknown }>;
  fetch(input: string, init: RequestInit): Promise<Response>;
};

const MAX_RESPONSE_BYTES = 1_000_000;

export function createAnalyticsClient(adapter: AnalyticsHttpAdapter | null) {
  return {
    async getDashboard(input: {
      from: Date;
      to: Date;
    }): Promise<AnalyticsClientResult> {
      if (!adapter) {
        return {
          ok: false,
          error: {
            code: "ANALYTICS_UNAVAILABLE",
            message: "Analytics requires the production service.",
            retryable: false,
          },
        };
      }
      if (!dateRangeIsValid(input.from, input.to, new Date())) {
        return {
          ok: false,
          error: {
            code: "ANALYTICS_INVALID_RANGE",
            message: "Choose a valid date range of at most 366 days.",
            retryable: false,
          },
        };
      }
      try {
        const auth = await adapter.getAccessToken();
        if (auth.error || !auth.accessToken) {
          return {
            ok: false,
            error: {
              code: "ANALYTICS_UNAUTHORIZED",
              message: "Sign in to access analytics.",
              retryable: false,
            },
          };
        }
        const query = new URLSearchParams({
          from: input.from.toISOString(),
          to: input.to.toISOString(),
        });
        const response = await adapter.fetch(
          `/api/internal/analytics?${query.toString()}`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${auth.accessToken}`,
              Accept: "application/json",
            },
            cache: "no-store",
          },
        );
        const length = Number(response.headers.get("content-length"));
        if (Number.isFinite(length) && length > MAX_RESPONSE_BYTES) {
          throw new Error("analytics response too large");
        }
        const raw = await response.text();
        if (new TextEncoder().encode(raw).byteLength > MAX_RESPONSE_BYTES) {
          throw new Error("analytics response too large");
        }
        const parsed = parseAnalyticsApiResponse(JSON.parse(raw) as unknown);
        if (!parsed) throw new Error("malformed analytics response");
        return parsed;
      } catch {
        return {
          ok: false,
          error: {
            code: "ANALYTICS_UNAVAILABLE",
            message: "Analytics is not available right now.",
            retryable: true,
          },
        };
      }
    },
  };
}

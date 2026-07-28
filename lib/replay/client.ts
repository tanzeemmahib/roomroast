import {
  parseReplayPage,
  parseReplayShareResponse,
  parseReplaySummaryPage,
  type ReplayPage,
  type ReplayShareResponse,
  type ReplaySummaryPage,
} from "./contracts";

export type ReplayClientErrorCode =
  | "REPLAY_CONFIGURATION_MISSING"
  | "REPLAY_AUTH_REQUIRED"
  | "REPLAY_INVALID_REQUEST"
  | "REPLAY_UNAVAILABLE"
  | "REPLAY_FORBIDDEN"
  | "REPLAY_TOO_LARGE"
  | "REPLAY_MALFORMED_RESPONSE"
  | "REPLAY_NETWORK_ERROR";

export type ReplayClientError = {
  code: ReplayClientErrorCode;
  retryable: boolean;
};

export type ReplayClientResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ReplayClientError };

export type ReplayRpcAdapter = {
  getAuthenticatedUserId(): Promise<{ userId: string | null; error: unknown }>;
  rpc(name: string, args: object): Promise<{ data: unknown; error: unknown }>;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_CLIENT_EVENTS = 10_000;

function providerErrorText(error: unknown) {
  return typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
    ? error.message
    : "";
}

function mapProviderError(error: unknown): ReplayClientError {
  const text = providerErrorText(error);
  if (text.includes("ROOMROAST_AUTH_REQUIRED")) {
    return { code: "REPLAY_AUTH_REQUIRED", retryable: false };
  }
  if (text.includes("ROOMROAST_NOT_HOST")) {
    return { code: "REPLAY_FORBIDDEN", retryable: false };
  }
  if (text.includes("ROOMROAST_REPLAY_UNAVAILABLE")) {
    return { code: "REPLAY_UNAVAILABLE", retryable: false };
  }
  if (text.includes("ROOMROAST_INVALID_REPLAY_REQUEST")) {
    return { code: "REPLAY_INVALID_REQUEST", retryable: false };
  }
  return { code: "REPLAY_NETWORK_ERROR", retryable: true };
}

function invalidRequest<T>(): Promise<ReplayClientResult<T>> {
  return Promise.resolve({
    ok: false,
    error: { code: "REPLAY_INVALID_REQUEST", retryable: false },
  });
}

export function createReplayClient(adapter: ReplayRpcAdapter | null) {
  async function execute<T>(
    name: string,
    args: object,
    parse: (value: unknown) => T | null,
    requireAuthentication: boolean,
  ): Promise<ReplayClientResult<T>> {
    if (!adapter) {
      return {
        ok: false,
        error: { code: "REPLAY_CONFIGURATION_MISSING", retryable: false },
      };
    }
    try {
      if (requireAuthentication) {
        const authentication = await adapter.getAuthenticatedUserId();
        if (authentication.error) {
          return {
            ok: false,
            error: { code: "REPLAY_NETWORK_ERROR", retryable: true },
          };
        }
        if (!authentication.userId) {
          return {
            ok: false,
            error: { code: "REPLAY_AUTH_REQUIRED", retryable: false },
          };
        }
      }
      const response = await adapter.rpc(name, args);
      if (response.error) {
        return { ok: false, error: mapProviderError(response.error) };
      }
      const parsed = parse(response.data);
      return parsed
        ? { ok: true, data: parsed }
        : {
            ok: false,
            error: { code: "REPLAY_MALFORMED_RESPONSE", retryable: true },
          };
    } catch {
      return {
        ok: false,
        error: { code: "REPLAY_NETWORK_ERROR", retryable: true },
      };
    }
  }

  function getPage(input: {
    matchId?: string;
    shareId?: string;
    afterSequence: number;
    limit?: number;
  }) {
    const matchId = input.matchId ?? null;
    const shareId = input.shareId ?? null;
    const limit = input.limit ?? 200;
    if (
      (matchId === null) === (shareId === null) ||
      (matchId !== null && !UUID_PATTERN.test(matchId)) ||
      (shareId !== null && !UUID_PATTERN.test(shareId)) ||
      !Number.isSafeInteger(input.afterSequence) ||
      input.afterSequence < 0 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 200
    ) return invalidRequest<ReplayPage>();

    return execute(
      "roomroast_get_replay",
      {
        p_match_id: matchId,
        p_share_id: shareId,
        p_after_sequence: input.afterSequence,
        p_limit: limit,
      },
      parseReplayPage,
      matchId !== null,
    );
  }

  async function load(input: { matchId?: string; shareId?: string }) {
    let afterSequence = 0;
    let merged: ReplayPage | null = null;
    while (true) {
      const page = await getPage({ ...input, afterSequence, limit: 200 });
      if (!page.ok) return page;
      if (!merged) {
        merged = { ...page.data, events: [...page.data.events] };
      } else {
        const current = merged as ReplayPage;
        if (
          page.data.replayId !== current.replayId ||
          page.data.quizTitle !== current.quizTitle ||
          page.data.eventCount !== current.eventCount ||
          page.data.accessMode !== current.accessMode ||
          page.data.events[0]?.serverSequence !== afterSequence + 1
        ) {
          return {
            ok: false as const,
            error: {
              code: "REPLAY_MALFORMED_RESPONSE" as const,
              retryable: true,
            },
          };
        }
        merged = {
          ...current,
          events: [...current.events, ...page.data.events],
          nextSequence: page.data.nextSequence,
          hasMore: page.data.hasMore,
          activeShareId: page.data.activeShareId,
        };
      }
      if (merged.events.length > MAX_CLIENT_EVENTS) {
        return {
          ok: false as const,
          error: { code: "REPLAY_TOO_LARGE" as const, retryable: false },
        };
      }
      if (!page.data.hasMore) return { ok: true as const, data: merged };
      if (page.data.nextSequence <= afterSequence) {
        return {
          ok: false as const,
          error: {
            code: "REPLAY_MALFORMED_RESPONSE" as const,
            retryable: true,
          },
        };
      }
      afterSequence = page.data.nextSequence;
    }
  }

  return {
    getPage,
    loadParticipant(matchId: string) {
      if (!UUID_PATTERN.test(matchId)) return invalidRequest<ReplayPage>();
      return load({ matchId });
    },
    loadPublic(shareId: string) {
      if (!UUID_PATTERN.test(shareId)) return invalidRequest<ReplayPage>();
      return load({ shareId });
    },
    listMine(before: string | null = null, limit = 20) {
      if (
        (before !== null && !Number.isFinite(Date.parse(before))) ||
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 50
      ) return invalidRequest<ReplaySummaryPage>();
      return execute(
        "roomroast_list_my_replays",
        { p_before: before, p_limit: limit },
        parseReplaySummaryPage,
        true,
      );
    },
    setShare(matchId: string, enabled: boolean) {
      if (!UUID_PATTERN.test(matchId) || typeof enabled !== "boolean") {
        return invalidRequest<ReplayShareResponse>();
      }
      return execute(
        "roomroast_set_replay_share",
        { p_match_id: matchId, p_enabled: enabled },
        parseReplayShareResponse,
        true,
      );
    },
  };
}

export type ReplayClient = ReturnType<typeof createReplayClient>;

export function replayErrorMessage(error: ReplayClientError) {
  switch (error.code) {
    case "REPLAY_AUTH_REQUIRED":
      return "Sign in with the account that played this match.";
    case "REPLAY_UNAVAILABLE":
    case "REPLAY_FORBIDDEN":
      return "This replay is unavailable or you do not have access.";
    case "REPLAY_TOO_LARGE":
      return "This replay is too large for safe browser playback.";
    case "REPLAY_CONFIGURATION_MISSING":
      return "Replays are not configured in this environment.";
    case "REPLAY_INVALID_REQUEST":
      return "That replay link is invalid.";
    case "REPLAY_MALFORMED_RESPONSE":
      return "The replay data was invalid and was not displayed.";
    case "REPLAY_NETWORK_ERROR":
      return "The replay service could not be reached. Please retry.";
  }
}

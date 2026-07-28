import {
  parseProgressionLeaderboard,
  parseProgressionProfile,
  type LeaderboardMetric,
  type LeaderboardPeriod,
  type ProgressionLeaderboard,
  type ProgressionProfile,
} from "./contracts";

export type ProgressionClientError = {
  code:
    | "PROGRESSION_CONFIGURATION_MISSING"
    | "PROGRESSION_AUTH_REQUIRED"
    | "PROGRESSION_INVALID_REQUEST"
    | "PROGRESSION_NETWORK_ERROR"
    | "PROGRESSION_REQUEST_FAILED"
    | "PROGRESSION_MALFORMED_RESPONSE"
    | "ROOMROAST_AUTH_REQUIRED"
    | "ROOMROAST_INVALID_PROFILE"
    | "ROOMROAST_PROFILE_CONFLICT"
    | "ROOMROAST_INVALID_LEADERBOARD_REQUEST";
  retryable: boolean;
};

export type ProgressionClientResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ProgressionClientError };

export type ProgressionRpcAdapter = {
  getAuthenticatedUserId(): Promise<{ userId: string | null; error: unknown }>;
  rpc(name: string, args: object): Promise<{ data: unknown; error: unknown }>;
};

const AVATAR_IDS = new Set([
  "blaze",
  "brain",
  "bot",
  "frog",
  "ghost",
  "rocket",
  "tiger",
  "alien",
]);
const providerCodes = new Set<ProgressionClientError["code"]>([
  "ROOMROAST_AUTH_REQUIRED",
  "ROOMROAST_INVALID_PROFILE",
  "ROOMROAST_PROFILE_CONFLICT",
  "ROOMROAST_INVALID_LEADERBOARD_REQUEST",
]);

function providerErrorText(error: unknown) {
  if (typeof error === "string") return error;
  return (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) ? error.message : "";
}

function mapProviderError(error: unknown): ProgressionClientError {
  const text = providerErrorText(error);
  for (const code of providerCodes) {
    if (text.includes(code)) return { code, retryable: false };
  }
  return { code: "PROGRESSION_REQUEST_FAILED", retryable: true };
}

export function createProgressionClient(adapter: ProgressionRpcAdapter | null) {
  async function execute<T>(
    rpc: string,
    args: object,
    parse: (value: unknown) => T | null,
    authenticationRequired: boolean,
  ): Promise<ProgressionClientResult<T>> {
    if (!adapter) {
      return {
        ok: false,
        error: {
          code: "PROGRESSION_CONFIGURATION_MISSING",
          retryable: false,
        },
      };
    }
    try {
      if (authenticationRequired) {
        const auth = await adapter.getAuthenticatedUserId();
        if (auth.error) {
          return {
            ok: false,
            error: { code: "PROGRESSION_NETWORK_ERROR", retryable: true },
          };
        }
        if (!auth.userId) {
          return {
            ok: false,
            error: { code: "PROGRESSION_AUTH_REQUIRED", retryable: false },
          };
        }
      }
      const result = await adapter.rpc(rpc, args);
      if (result.error) {
        return { ok: false, error: mapProviderError(result.error) };
      }
      const parsed = parse(result.data);
      return parsed
        ? { ok: true, data: parsed }
        : {
            ok: false,
            error: {
              code: "PROGRESSION_MALFORMED_RESPONSE",
              retryable: true,
            },
          };
    } catch {
      return {
        ok: false,
        error: { code: "PROGRESSION_NETWORK_ERROR", retryable: true },
      };
    }
  }

  return {
    getMyProfile(): Promise<ProgressionClientResult<ProgressionProfile>> {
      return execute(
        "roomroast_get_my_profile",
        {},
        parseProgressionProfile,
        true,
      );
    },
    updateMyProfile(input: {
      displayName: string;
      avatarId: string;
      publicProfile: boolean;
    }): Promise<ProgressionClientResult<ProgressionProfile>> {
      const displayName = input.displayName.trim();
      if (
        displayName.length < 2 ||
        displayName.length > 18 ||
        /[\u0000-\u001f\u007f]/.test(displayName) ||
        !AVATAR_IDS.has(input.avatarId) ||
        typeof input.publicProfile !== "boolean"
      ) {
        return Promise.resolve({
          ok: false,
          error: { code: "PROGRESSION_INVALID_REQUEST", retryable: false },
        });
      }
      return execute("roomroast_update_my_profile", {
        p_display_name: displayName,
        p_avatar_id: input.avatarId,
        p_public_profile: input.publicProfile,
      }, parseProgressionProfile, true);
    },
    getLeaderboard(input: {
      metric: LeaderboardMetric;
      period: LeaderboardPeriod;
      afterRank?: number;
      limit?: number;
    }): Promise<ProgressionClientResult<ProgressionLeaderboard>> {
      const afterRank = input.afterRank ?? 0;
      const limit = input.limit ?? 25;
      if (
        !["wins", "total_score", "games_completed"].includes(input.metric) ||
        !["all_time", "weekly"].includes(input.period) ||
        !Number.isSafeInteger(afterRank) ||
        afterRank < 0 ||
        afterRank > 1_000_000 ||
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 50
      ) {
        return Promise.resolve({
          ok: false,
          error: { code: "PROGRESSION_INVALID_REQUEST", retryable: false },
        });
      }
      return execute("roomroast_get_progression_leaderboard", {
        p_metric: input.metric,
        p_period: input.period,
        p_after_rank: afterRank,
        p_limit: limit,
      }, parseProgressionLeaderboard, false);
    },
  };
}

export function progressionErrorMessage(error: ProgressionClientError) {
  switch (error.code) {
    case "PROGRESSION_AUTH_REQUIRED":
    case "ROOMROAST_AUTH_REQUIRED":
      return "Sign in to view your progression.";
    case "PROGRESSION_INVALID_REQUEST":
    case "ROOMROAST_INVALID_PROFILE":
      return "Check your display name and avatar.";
    case "ROOMROAST_PROFILE_CONFLICT":
      return "That profile update conflicted with another request. Try again.";
    case "ROOMROAST_INVALID_LEADERBOARD_REQUEST":
      return "That leaderboard filter is not available.";
    case "PROGRESSION_CONFIGURATION_MISSING":
      return "Production progression requires the multiplayer service.";
    case "PROGRESSION_NETWORK_ERROR":
    case "PROGRESSION_REQUEST_FAILED":
    case "PROGRESSION_MALFORMED_RESPONSE":
      return "Progression could not be loaded. Try again.";
  }
}

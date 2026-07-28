import {
  normalizeProductionRoomCode,
  PRODUCTION_ROOM_CODE_PATTERN,
} from "../multiplayer/lifecycle-validation";
import {
  parseAIGameMasterFeed,
  parseAIGameMasterReportReceipt,
  parseAIGameMasterToggleReceipt,
  type AIGameMasterFeed,
  type AIGameMasterReportReceipt,
  type AIGameMasterToggleReceipt,
} from "./contracts";

export type AIGameMasterClientError = {
  code:
    | "AI_GM_CONFIGURATION_MISSING"
    | "AI_GM_AUTH_REQUIRED"
    | "AI_GM_INVALID_REQUEST"
    | "AI_GM_NETWORK_ERROR"
    | "AI_GM_REQUEST_FAILED"
    | "AI_GM_MALFORMED_RESPONSE"
    | "ROOMROAST_AUTH_REQUIRED"
    | "ROOMROAST_NOT_A_MEMBER"
    | "ROOMROAST_NOT_HOST"
    | "ROOMROAST_ROOM_UNAVAILABLE"
    | "ROOMROAST_ROOM_CLOSED"
    | "ROOMROAST_INVALID_AI_COMMENTARY_REQUEST"
    | "ROOMROAST_AI_COMMENTARY_NOT_FOUND";
  retryable: boolean;
};

export type AIGameMasterClientResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: AIGameMasterClientError };

export type AIGameMasterRpcAdapter = {
  getAuthenticatedUserId(): Promise<{ userId: string | null; error: unknown }>;
  rpc(name: string, args: object): Promise<{ data: unknown; error: unknown }>;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const providerCodes = new Set<AIGameMasterClientError["code"]>([
  "ROOMROAST_AUTH_REQUIRED",
  "ROOMROAST_NOT_A_MEMBER",
  "ROOMROAST_NOT_HOST",
  "ROOMROAST_ROOM_UNAVAILABLE",
  "ROOMROAST_ROOM_CLOSED",
  "ROOMROAST_INVALID_AI_COMMENTARY_REQUEST",
  "ROOMROAST_AI_COMMENTARY_NOT_FOUND",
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

function mapProviderError(error: unknown): AIGameMasterClientError {
  const text = providerErrorText(error);
  for (const code of providerCodes) {
    if (text.includes(code)) return { code, retryable: false };
  }
  return { code: "AI_GM_REQUEST_FAILED", retryable: true };
}

export function createAIGameMasterClient(
  adapter: AIGameMasterRpcAdapter | null,
) {
  async function execute<T>(
    rpc: string,
    args: object,
    parse: (value: unknown) => T | null,
  ): Promise<AIGameMasterClientResult<T>> {
    if (!adapter) {
      return {
        ok: false,
        error: { code: "AI_GM_CONFIGURATION_MISSING", retryable: false },
      };
    }
    try {
      const auth = await adapter.getAuthenticatedUserId();
      if (auth.error) {
        return {
          ok: false,
          error: { code: "AI_GM_NETWORK_ERROR", retryable: true },
        };
      }
      if (!auth.userId) {
        return {
          ok: false,
          error: { code: "AI_GM_AUTH_REQUIRED", retryable: false },
        };
      }
      const response = await adapter.rpc(rpc, args);
      if (response.error) {
        return { ok: false, error: mapProviderError(response.error) };
      }
      const parsed = parse(response.data);
      return parsed
        ? { ok: true, data: parsed }
        : {
            ok: false,
            error: { code: "AI_GM_MALFORMED_RESPONSE", retryable: true },
          };
    } catch {
      return {
        ok: false,
        error: { code: "AI_GM_NETWORK_ERROR", retryable: true },
      };
    }
  }

  function code(value: string) {
    const normalized = normalizeProductionRoomCode(value);
    return {
      normalized,
      valid: PRODUCTION_ROOM_CODE_PATTERN.test(normalized),
    };
  }

  return {
    getFeed(
      roomCode: string,
      after: string | null = null,
    ): Promise<AIGameMasterClientResult<AIGameMasterFeed>> {
      const room = code(roomCode);
      if (
        !room.valid ||
        (after !== null && !Number.isFinite(Date.parse(after)))
      ) {
        return Promise.resolve({
          ok: false,
          error: { code: "AI_GM_INVALID_REQUEST", retryable: false },
        });
      }
      return execute("roomroast_get_ai_commentary", {
        p_room_code: room.normalized,
        p_after: after,
      }, parseAIGameMasterFeed);
    },
    setEnabled(
      roomCode: string,
      enabled: boolean,
    ): Promise<AIGameMasterClientResult<AIGameMasterToggleReceipt>> {
      const room = code(roomCode);
      if (!room.valid || typeof enabled !== "boolean") {
        return Promise.resolve({
          ok: false,
          error: { code: "AI_GM_INVALID_REQUEST", retryable: false },
        });
      }
      return execute("roomroast_set_ai_commentary_enabled", {
        p_room_code: room.normalized,
        p_enabled: enabled,
      }, parseAIGameMasterToggleReceipt);
    },
    report(
      roomCode: string,
      commentaryId: string,
      reason: "harmful" | "inaccurate" | "spam" | "other" | "hide",
    ): Promise<AIGameMasterClientResult<AIGameMasterReportReceipt>> {
      const room = code(roomCode);
      if (
        !room.valid ||
        !UUID_PATTERN.test(commentaryId) ||
        !["harmful", "inaccurate", "spam", "other", "hide"].includes(reason)
      ) {
        return Promise.resolve({
          ok: false,
          error: { code: "AI_GM_INVALID_REQUEST", retryable: false },
        });
      }
      return execute("roomroast_report_ai_commentary", {
        p_room_code: room.normalized,
        p_commentary_id: commentaryId,
        p_reason: reason,
      }, parseAIGameMasterReportReceipt);
    },
  };
}

export function aiGameMasterErrorMessage(error: AIGameMasterClientError) {
  switch (error.code) {
    case "ROOMROAST_NOT_HOST":
      return "Only the room host can change Game Master settings.";
    case "ROOMROAST_NOT_A_MEMBER":
    case "AI_GM_AUTH_REQUIRED":
    case "ROOMROAST_AUTH_REQUIRED":
      return "Join this room with a verified account first.";
    case "ROOMROAST_ROOM_CLOSED":
    case "ROOMROAST_ROOM_UNAVAILABLE":
      return "Game Master commentary is unavailable for this room.";
    case "AI_GM_CONFIGURATION_MISSING":
      return "Game Master commentary requires the production service.";
    case "AI_GM_INVALID_REQUEST":
    case "ROOMROAST_INVALID_AI_COMMENTARY_REQUEST":
    case "ROOMROAST_AI_COMMENTARY_NOT_FOUND":
      return "That Game Master action is no longer available.";
    case "AI_GM_MALFORMED_RESPONSE":
    case "AI_GM_NETWORK_ERROR":
    case "AI_GM_REQUEST_FAILED":
      return "Game Master commentary could not be refreshed. Gameplay is unaffected.";
  }
}

import {
  PRODUCTION_ROOM_CODE_PATTERN,
  normalizeProductionRoomCode,
} from "../multiplayer/lifecycle-validation";
import {
  parseSpectatorLeaveResponse,
  parseSpectatorState,
  type SpectatorLeaveResponse,
  type SpectatorState,
} from "./contracts";

export type SpectatorClientErrorCode =
  | "SPECTATOR_CONFIGURATION_MISSING"
  | "SPECTATOR_AUTH_REQUIRED"
  | "SPECTATOR_INVALID_REQUEST"
  | "SPECTATOR_NETWORK_ERROR"
  | "SPECTATOR_REQUEST_FAILED"
  | "SPECTATOR_MALFORMED_RESPONSE"
  | "ROOMROAST_AUTH_REQUIRED"
  | "ROOMROAST_INVALID_CODE"
  | "ROOMROAST_INVALID_SPECTATOR_REQUEST"
  | "ROOMROAST_SPECTATOR_UNAVAILABLE"
  | "ROOMROAST_SPECTATOR_ROLE_CONFLICT"
  | "ROOMROAST_SPECTATOR_FULL"
  | "ROOMROAST_SPECTATOR_NAME_TAKEN"
  | "ROOMROAST_NOT_A_SPECTATOR";

export type SpectatorClientError = {
  code: SpectatorClientErrorCode;
  retryable: boolean;
};

export type SpectatorClientResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: SpectatorClientError };

export type SpectatorRpcAdapter = {
  getAuthenticatedUserId(): Promise<{ userId: string | null; error: unknown }>;
  rpc(name: string, args: object): Promise<{ data: unknown; error: unknown }>;
};

const providerCodes = new Set<SpectatorClientErrorCode>([
  "ROOMROAST_AUTH_REQUIRED",
  "ROOMROAST_INVALID_CODE",
  "ROOMROAST_INVALID_SPECTATOR_REQUEST",
  "ROOMROAST_SPECTATOR_UNAVAILABLE",
  "ROOMROAST_SPECTATOR_ROLE_CONFLICT",
  "ROOMROAST_SPECTATOR_FULL",
  "ROOMROAST_SPECTATOR_NAME_TAKEN",
  "ROOMROAST_NOT_A_SPECTATOR",
]);

function readProviderError(error: unknown) {
  if (typeof error === "string") return error;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) return error.message;
  return "";
}

function mapProviderError(error: unknown): SpectatorClientError {
  const text = readProviderError(error);
  for (const code of providerCodes) {
    if (text.includes(code)) {
      return {
        code,
        retryable: code === "ROOMROAST_SPECTATOR_UNAVAILABLE",
      };
    }
  }
  return { code: "SPECTATOR_REQUEST_FAILED", retryable: true };
}

function validName(value: string) {
  const name = value.trim();
  return (
    name.length >= 2 &&
    name.length <= 18 &&
    !/[\u0000-\u001f\u007f]/.test(name)
  );
}

export function createSpectatorClient(adapter: SpectatorRpcAdapter | null) {
  async function execute<T>(
    rpc: string,
    args: object,
    parse: (value: unknown) => T | null,
  ): Promise<SpectatorClientResult<T>> {
    if (!adapter) {
      return {
        ok: false,
        error: { code: "SPECTATOR_CONFIGURATION_MISSING", retryable: false },
      };
    }
    try {
      const auth = await adapter.getAuthenticatedUserId();
      if (auth.error) {
        return {
          ok: false,
          error: { code: "SPECTATOR_NETWORK_ERROR", retryable: true },
        };
      }
      if (!auth.userId) {
        return {
          ok: false,
          error: { code: "SPECTATOR_AUTH_REQUIRED", retryable: false },
        };
      }
      const response = await adapter.rpc(rpc, args);
      if (response.error) return { ok: false, error: mapProviderError(response.error) };
      const parsed = parse(response.data);
      if (!parsed) {
        return {
          ok: false,
          error: { code: "SPECTATOR_MALFORMED_RESPONSE", retryable: true },
        };
      }
      return { ok: true, data: parsed };
    } catch {
      return {
        ok: false,
        error: { code: "SPECTATOR_NETWORK_ERROR", retryable: true },
      };
    }
  }

  function validateCode(roomCode: string) {
    const code = normalizeProductionRoomCode(roomCode);
    return {
      code,
      valid: PRODUCTION_ROOM_CODE_PATTERN.test(code),
    };
  }

  return {
    join(input: {
      roomCode: string;
      clientSessionId: string;
      displayName: string;
    }): Promise<SpectatorClientResult<SpectatorState>> {
      const { code, valid } = validateCode(input.roomCode);
      const displayName = input.displayName.trim();
      if (
        !valid ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.clientSessionId) ||
        !validName(displayName)
      ) {
        return Promise.resolve({
          ok: false,
          error: { code: "SPECTATOR_INVALID_REQUEST", retryable: false },
        });
      }
      return execute("roomroast_join_spectator", {
        p_room_code: code,
        p_client_session_id: input.clientSessionId,
        p_display_name: displayName,
      }, parseSpectatorState);
    },

    getState(roomCode: string): Promise<SpectatorClientResult<SpectatorState>> {
      const { code, valid } = validateCode(roomCode);
      if (!valid) {
        return Promise.resolve({
          ok: false,
          error: { code: "SPECTATOR_INVALID_REQUEST", retryable: false },
        });
      }
      return execute(
        "roomroast_get_spectator_state",
        { p_room_code: code },
        parseSpectatorState,
      );
    },

    updateConnection(
      roomCode: string,
      connectionState: "connected" | "disconnected",
    ): Promise<SpectatorClientResult<SpectatorState>> {
      const { code, valid } = validateCode(roomCode);
      if (!valid || !["connected", "disconnected"].includes(connectionState)) {
        return Promise.resolve({
          ok: false,
          error: { code: "SPECTATOR_INVALID_REQUEST", retryable: false },
        });
      }
      return execute("roomroast_update_spectator_connection", {
        p_room_code: code,
        p_connection_state: connectionState,
      }, parseSpectatorState);
    },

    leave(roomCode: string): Promise<SpectatorClientResult<SpectatorLeaveResponse>> {
      const { code, valid } = validateCode(roomCode);
      if (!valid) {
        return Promise.resolve({
          ok: false,
          error: { code: "SPECTATOR_INVALID_REQUEST", retryable: false },
        });
      }
      return execute(
        "roomroast_leave_spectator",
        { p_room_code: code },
        parseSpectatorLeaveResponse,
      );
    },
  };
}

export type SpectatorClient = ReturnType<typeof createSpectatorClient>;

export function spectatorErrorMessage(error: SpectatorClientError) {
  switch (error.code) {
    case "SPECTATOR_AUTH_REQUIRED":
    case "ROOMROAST_AUTH_REQUIRED":
      return "Sign in with your RoomRoast account to spectate.";
    case "ROOMROAST_SPECTATOR_ROLE_CONFLICT":
      return "You are already a player in this room.";
    case "ROOMROAST_SPECTATOR_NAME_TAKEN":
      return "That spectator name is already in use.";
    case "ROOMROAST_SPECTATOR_FULL":
      return "The spectator gallery is full.";
    case "ROOMROAST_SPECTATOR_UNAVAILABLE":
      return "This room is not currently available for spectators.";
    case "ROOMROAST_NOT_A_SPECTATOR":
      return "Join the spectator gallery before opening this view.";
    case "SPECTATOR_INVALID_REQUEST":
    case "ROOMROAST_INVALID_CODE":
    case "ROOMROAST_INVALID_SPECTATOR_REQUEST":
      return "Check the room code and spectator name.";
    case "SPECTATOR_CONFIGURATION_MISSING":
      return "Spectator mode requires the production multiplayer service.";
    case "SPECTATOR_MALFORMED_RESPONSE":
      return "The server returned an invalid spectator state.";
    case "SPECTATOR_NETWORK_ERROR":
    case "SPECTATOR_REQUEST_FAILED":
      return "The spectator feed could not be reached. Try again.";
  }
}

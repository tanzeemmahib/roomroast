import {
  VOICE_RPC_ERROR_CODES,
  VOICE_SESSION_STATUSES,
  VOICE_SIGNAL_KINDS,
  type VoiceActivateInput,
  type VoiceClientError,
  type VoiceClientResult,
  type VoiceHeartbeatInput,
  type VoiceJoinInput,
  type VoiceModerationAction,
  type VoiceRpcErrorCode,
  type VoiceSendSignalInput,
  type VoiceSignalKind,
  type VoiceSignal,
  type VoiceSignalPayload,
  type VoiceSignalReceipt,
  type VoiceState,
} from "./contracts";
import {
  parseVoiceSignalPayload,
  parseVoiceSignalList,
  parseVoiceSignalReceipt,
  parseVoiceState,
} from "./validation";

export type VoiceRpcAdapter = {
  getAuthenticatedUserId(): Promise<{ userId: string | null; error: unknown }>;
  rpc(name: string, args: object): Promise<{ data: unknown; error: unknown }>;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;
const intentionalErrorCodes = new Set<string>(VOICE_RPC_ERROR_CODES);
const signalKinds = new Set<string>(VOICE_SIGNAL_KINDS);
const heartbeatStates = new Set<string>(
  VOICE_SESSION_STATUSES.filter((status) => status !== "joining"),
);

function normalizeRoomCode(value: string) {
  return value.toUpperCase().replace(/[\s-]+/g, "");
}

function isUuid(value: string) {
  return UUID_PATTERN.test(value);
}

function readProviderErrorText(error: unknown) {
  if (typeof error === "string") return error;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return "";
}

export function mapVoiceProviderError(error: unknown): VoiceClientError {
  const text = readProviderErrorText(error);
  for (const code of intentionalErrorCodes) {
    if (text.includes(code)) {
      return {
        code: code as VoiceRpcErrorCode,
        retryable:
          code === "ROOMROAST_INTERNAL_ERROR" ||
          code === "ROOMROAST_VOICE_SIGNAL_RATE_LIMITED",
      };
    }
  }
  return { code: "VOICE_NETWORK_ERROR", retryable: true };
}

function invalidRequest<T>(): Promise<VoiceClientResult<T>> {
  return Promise.resolve({
    ok: false,
    error: { code: "VOICE_INVALID_REQUEST", retryable: false },
  });
}

function isValidSignalPayload(kind: VoiceSignalKind, payload: VoiceSignalPayload) {
  return parseVoiceSignalPayload(kind, payload) !== null;
}

export function createVoiceClient(adapter: VoiceRpcAdapter | null) {
  async function execute<T>(
    name: string,
    args: object,
    validate: (value: unknown) => T | null,
  ): Promise<VoiceClientResult<T>> {
    if (!adapter) {
      return {
        ok: false,
        error: { code: "VOICE_CONFIGURATION_MISSING", retryable: false },
      };
    }

    try {
      const authentication = await adapter.getAuthenticatedUserId();
      if (authentication.error) {
        return {
          ok: false,
          error: { code: "VOICE_NETWORK_ERROR", retryable: true },
        };
      }
      if (!authentication.userId) {
        return {
          ok: false,
          error: { code: "VOICE_AUTH_REQUIRED", retryable: false },
        };
      }

      const response = await adapter.rpc(name, args);
      if (response.error) {
        return { ok: false, error: mapVoiceProviderError(response.error) };
      }
      const parsed = validate(response.data);
      if (parsed === null) {
        return {
          ok: false,
          error: { code: "VOICE_MALFORMED_RESPONSE", retryable: true },
        };
      }
      return { ok: true, data: parsed };
    } catch {
      return {
        ok: false,
        error: { code: "VOICE_NETWORK_ERROR", retryable: true },
      };
    }
  }

  function executeState(name: string, roomCode: string, args: object) {
    return execute<VoiceState>(name, args, (value) => {
      const parsed = parseVoiceState(value);
      return parsed?.roomCode === roomCode ? parsed : null;
    });
  }

  return {
    getState(roomCode: string) {
      const code = normalizeRoomCode(roomCode);
      if (!ROOM_CODE_PATTERN.test(code)) return invalidRequest<VoiceState>();
      return executeState("roomroast_get_voice_state", code, { p_room_code: code });
    },

    setEnabled(roomCode: string, enabled: boolean) {
      const code = normalizeRoomCode(roomCode);
      if (!ROOM_CODE_PATTERN.test(code) || typeof enabled !== "boolean") {
        return invalidRequest<VoiceState>();
      }
      return executeState("roomroast_set_voice_enabled", code, {
        p_room_code: code,
        p_enabled: enabled,
      });
    },

    join(input: VoiceJoinInput) {
      const code = normalizeRoomCode(input.roomCode);
      if (!ROOM_CODE_PATTERN.test(code) || !isUuid(input.clientInstanceId)) {
        return invalidRequest<VoiceState>();
      }
      return executeState("roomroast_join_voice", code, {
        p_room_code: code,
        p_client_instance_id: input.clientInstanceId,
      });
    },

    activate(input: VoiceActivateInput) {
      const code = normalizeRoomCode(input.roomCode);
      if (!ROOM_CODE_PATTERN.test(code) || !isUuid(input.voiceSessionId)) {
        return invalidRequest<VoiceState>();
      }
      return executeState("roomroast_activate_voice", code, {
        p_room_code: code,
        p_voice_session_id: input.voiceSessionId,
      });
    },

    heartbeat(input: VoiceHeartbeatInput) {
      const code = normalizeRoomCode(input.roomCode);
      if (
        !ROOM_CODE_PATTERN.test(code) ||
        !isUuid(input.voiceSessionId) ||
        !heartbeatStates.has(input.connectionState)
      ) {
        return invalidRequest<VoiceState>();
      }
      return executeState("roomroast_voice_heartbeat", code, {
        p_room_code: code,
        p_voice_session_id: input.voiceSessionId,
        p_connection_state: input.connectionState,
      });
    },

    leave(input: VoiceActivateInput) {
      const code = normalizeRoomCode(input.roomCode);
      if (!ROOM_CODE_PATTERN.test(code) || !isUuid(input.voiceSessionId)) {
        return invalidRequest<VoiceState>();
      }
      return executeState("roomroast_leave_voice", code, {
        p_room_code: code,
        p_voice_session_id: input.voiceSessionId,
      });
    },

    sendSignal(input: VoiceSendSignalInput) {
      const code = normalizeRoomCode(input.roomCode);
      if (
        !ROOM_CODE_PATTERN.test(code) ||
        !isUuid(input.voiceSessionId) ||
        !isUuid(input.recipientSessionId) ||
        input.voiceSessionId === input.recipientSessionId ||
        !isUuid(input.messageId) ||
        !isUuid(input.correlationId) ||
        !signalKinds.has(input.kind) ||
        !isValidSignalPayload(input.kind, input.payload)
      ) {
        return invalidRequest<VoiceSignalReceipt>();
      }
      return execute("roomroast_send_voice_signal", {
        p_room_code: code,
        p_voice_session_id: input.voiceSessionId,
        p_recipient_session_id: input.recipientSessionId,
        p_message_id: input.messageId,
        p_correlation_id: input.correlationId,
        p_kind: input.kind,
        p_payload: input.payload,
      }, parseVoiceSignalReceipt);
    },

    getPendingSignals(roomCode: string, voiceSessionId: string) {
      const code = normalizeRoomCode(roomCode);
      if (!ROOM_CODE_PATTERN.test(code) || !isUuid(voiceSessionId)) {
        return invalidRequest<VoiceSignal[]>();
      }
      return execute("roomroast_get_pending_voice_signals", {
        p_room_code: code,
        p_voice_session_id: voiceSessionId,
      }, parseVoiceSignalList);
    },

    moderate(
      roomCode: string,
      targetPlayerId: string,
      action: VoiceModerationAction,
    ) {
      const code = normalizeRoomCode(roomCode);
      if (
        !ROOM_CODE_PATTERN.test(code) ||
        !isUuid(targetPlayerId) ||
        !new Set<VoiceModerationAction>(["mute", "unmute", "remove", "restore"]).has(action)
      ) {
        return invalidRequest<VoiceState>();
      }
      return executeState("roomroast_moderate_voice", code, {
        p_room_code: code,
        p_target_player_id: targetPlayerId,
        p_action: action,
      });
    },
  };
}

export type VoiceClient = ReturnType<typeof createVoiceClient>;

export function voiceErrorMessage(error: VoiceClientError) {
  switch (error.code) {
    case "VOICE_CONFIGURATION_MISSING":
      return "Voice is not configured for this environment.";
    case "VOICE_AUTH_REQUIRED":
    case "ROOMROAST_AUTH_REQUIRED":
      return "Sign in again before joining voice.";
    case "VOICE_INVALID_REQUEST":
    case "ROOMROAST_VOICE_SIGNAL_INVALID":
      return "That voice request was not valid.";
    case "ROOMROAST_NOT_HOST":
      return "Only the verified room host can perform that voice action.";
    case "ROOMROAST_NOT_A_MEMBER":
    case "ROOMROAST_ROOM_UNAVAILABLE":
    case "ROOMROAST_INVALID_CODE":
      return "Your active room membership could not be verified.";
    case "ROOMROAST_VOICE_DISABLED":
      return "Voice is currently disabled by the host.";
    case "ROOMROAST_VOICE_FULL":
      return "Voice is full. Up to six people can join at once.";
    case "ROOMROAST_VOICE_RESTRICTED":
      return "The host has removed this player from voice.";
    case "ROOMROAST_VOICE_SESSION_INVALID":
    case "ROOMROAST_VOICE_SESSION_EXPIRED":
      return "Your voice session expired. Leave voice and join again.";
    case "ROOMROAST_VOICE_RECIPIENT_INVALID":
      return "That voice participant is no longer available.";
    case "ROOMROAST_VOICE_SIGNAL_RATE_LIMITED":
      return "Voice signalling is busy. Reconnecting shortly.";
    case "ROOMROAST_VOICE_MODERATION_INVALID":
      return "That moderation action is not available.";
    case "ROOMROAST_VOICE_UNAVAILABLE":
      return "Voice is unavailable for this room.";
    case "ROOMROAST_INTERNAL_ERROR":
    case "VOICE_NETWORK_ERROR":
      return "Voice could not reach the room service. Gameplay is unaffected.";
    case "VOICE_MALFORMED_RESPONSE":
      return "Voice returned an invalid response. Gameplay is unaffected.";
  }
}

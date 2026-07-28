export const VOICE_SCHEMA_VERSION = 1 as const;
export const VOICE_MAX_PARTICIPANTS = 6 as const;
export const VOICE_ICE_CONFIG_SCHEMA_VERSION = 1 as const;

export const VOICE_SESSION_STATUSES = [
  "joining",
  "active",
  "reconnecting",
  "degraded",
] as const;
export type VoiceSessionStatus = (typeof VOICE_SESSION_STATUSES)[number];

export const VOICE_SIGNAL_KINDS = [
  "offer",
  "answer",
  "ice-candidate",
  "renegotiate",
  "ice-restart",
  "bye",
] as const;
export type VoiceSignalKind = (typeof VOICE_SIGNAL_KINDS)[number];

export type VoiceDescriptionPayload = {
  sdp: string;
};

export type VoiceIceCandidatePayload = {
  candidate: string;
  sdpMid: string | null;
  sdpMLineIndex: number | null;
  usernameFragment: string | null;
};

export type VoiceControlPayload = Record<string, never>;

export type VoiceSignalPayload =
  | VoiceDescriptionPayload
  | VoiceIceCandidatePayload
  | VoiceControlPayload;

export type VoiceSignal = {
  id: string;
  schemaVersion: typeof VOICE_SCHEMA_VERSION;
  roomId: string;
  senderSessionId: string;
  recipientSessionId: string;
  kind: VoiceSignalKind;
  payload: VoiceSignalPayload;
  serverSequence: number;
  correlationId: string;
  createdAt: string;
  expiresAt: string;
};

export type VoiceParticipant = {
  playerId: string;
  voiceSessionId: string;
  nickname: string;
  avatarId: string;
  status: VoiceSessionStatus;
  hostMuted: boolean;
  isHost: boolean;
  isSelf: boolean;
};

export type VoiceOwnSession = {
  id: string;
  status: VoiceSessionStatus;
  expiresAt: string;
};

export type VoiceState = {
  roomCode: string;
  enabled: boolean;
  roomStatus: "open" | "in_progress" | "completed" | "closed";
  currentPlayerId: string;
  isHost: boolean;
  restricted: boolean;
  maxParticipants: typeof VOICE_MAX_PARTICIPANTS;
  serverNow: string;
  session: VoiceOwnSession | null;
  participants: VoiceParticipant[];
};

export type VoiceJoinInput = {
  roomCode: string;
  clientInstanceId: string;
};

export type VoiceActivateInput = {
  roomCode: string;
  voiceSessionId: string;
};

export type VoiceHeartbeatInput = {
  roomCode: string;
  voiceSessionId: string;
  connectionState: "active" | "reconnecting" | "degraded";
};

export type VoiceSendSignalInput = {
  roomCode: string;
  voiceSessionId: string;
  recipientSessionId: string;
  messageId: string;
  correlationId: string;
  kind: VoiceSignalKind;
  payload: VoiceSignalPayload;
};

export type VoiceSignalReceipt = {
  accepted: boolean;
  duplicate: boolean;
  messageId: string;
  serverSequence: number;
};

export type VoiceIceServer = {
  urls: string[];
  username?: string;
  credential?: string;
};

export type VoiceIceConfiguration = {
  schemaVersion: typeof VOICE_ICE_CONFIG_SCHEMA_VERSION;
  expiresAt: string;
  turnConfigured: boolean;
  iceServers: VoiceIceServer[];
};

export type VoiceModerationAction = "mute" | "unmute" | "remove" | "restore";

export const VOICE_RPC_ERROR_CODES = [
  "ROOMROAST_AUTH_REQUIRED",
  "ROOMROAST_INVALID_CODE",
  "ROOMROAST_ROOM_UNAVAILABLE",
  "ROOMROAST_NOT_A_MEMBER",
  "ROOMROAST_NOT_HOST",
  "ROOMROAST_VOICE_DISABLED",
  "ROOMROAST_VOICE_UNAVAILABLE",
  "ROOMROAST_VOICE_FULL",
  "ROOMROAST_VOICE_RESTRICTED",
  "ROOMROAST_VOICE_SESSION_INVALID",
  "ROOMROAST_VOICE_SESSION_EXPIRED",
  "ROOMROAST_VOICE_RECIPIENT_INVALID",
  "ROOMROAST_VOICE_SIGNAL_INVALID",
  "ROOMROAST_VOICE_SIGNAL_RATE_LIMITED",
  "ROOMROAST_VOICE_MODERATION_INVALID",
  "ROOMROAST_INTERNAL_ERROR",
] as const;
export type VoiceRpcErrorCode = (typeof VOICE_RPC_ERROR_CODES)[number];

export type VoiceClientErrorCode =
  | VoiceRpcErrorCode
  | "VOICE_CONFIGURATION_MISSING"
  | "VOICE_AUTH_REQUIRED"
  | "VOICE_INVALID_REQUEST"
  | "VOICE_NETWORK_ERROR"
  | "VOICE_MALFORMED_RESPONSE";

export type VoiceClientError = {
  code: VoiceClientErrorCode;
  retryable: boolean;
};

export type VoiceClientResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: VoiceClientError };

export type VoiceRpcMap = {
  roomroast_get_voice_state: {
    Args: { p_room_code: string };
    Returns: VoiceState;
  };
  roomroast_set_voice_enabled: {
    Args: { p_room_code: string; p_enabled: boolean };
    Returns: VoiceState;
  };
  roomroast_join_voice: {
    Args: { p_room_code: string; p_client_instance_id: string };
    Returns: VoiceState;
  };
  roomroast_activate_voice: {
    Args: { p_room_code: string; p_voice_session_id: string };
    Returns: VoiceState;
  };
  roomroast_voice_heartbeat: {
    Args: {
      p_room_code: string;
      p_voice_session_id: string;
      p_connection_state: "active" | "reconnecting" | "degraded";
    };
    Returns: VoiceState;
  };
  roomroast_leave_voice: {
    Args: { p_room_code: string; p_voice_session_id: string };
    Returns: VoiceState;
  };
  roomroast_send_voice_signal: {
    Args: {
      p_room_code: string;
      p_voice_session_id: string;
      p_recipient_session_id: string;
      p_message_id: string;
      p_correlation_id: string;
      p_kind: VoiceSignalKind;
      p_payload: VoiceSignalPayload;
    };
    Returns: VoiceSignalReceipt;
  };
  roomroast_moderate_voice: {
    Args: {
      p_room_code: string;
      p_target_player_id: string;
      p_action: VoiceModerationAction;
    };
    Returns: VoiceState;
  };
  roomroast_get_pending_voice_signals: {
    Args: { p_room_code: string; p_voice_session_id: string };
    Returns: VoiceSignal[];
  };
};

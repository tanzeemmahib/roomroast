import type { RoomPhase, RoomSettings } from "../types";
import type { MultiplayerRoomSession } from "./contracts";
import type {
  ParticipantReadableRoom,
  RoomroastPrivateQuestion,
  RoomroastPublicQuestion,
} from "./public-question-types";

export type RoomroastPublicQuestionInput = Omit<RoomroastPublicQuestion, "roomId">;
export type RoomroastPrivateQuestionInput = Omit<RoomroastPrivateQuestion, "roomId">;
export type SupabaseMultiplayerRoomSession = Extract<MultiplayerRoomSession, { transport: "supabase" }>;
export type RoomLifecycleSessionResponse = Omit<SupabaseMultiplayerRoomSession, "room"> & {
  room: Omit<ParticipantReadableRoom, "pausedRemainingMs" | "revealedAnswer"> & {
    pausedRemainingMs: number | null;
    revealedAnswer: null;
  };
};

export type CreateRoomRpcInput = {
  requestId: string;
  settings: RoomSettings;
  quizId: string;
  quizTitle: string;
  publicQuestions: RoomroastPublicQuestionInput[];
  privateQuestions: RoomroastPrivateQuestionInput[];
  hostClientSessionId: string;
};

export type LookupRoomRpcResponse = {
  code: string;
  status: RoomLifecyclePublicStatus;
  phase: RoomPhase;
  joinable: boolean;
  joinStatus: "joinable" | "full" | "closed" | "started";
  playerCount: number;
  maxPlayers: number;
};

export type JoinRoomRpcInput = {
  roomCode: string;
  clientSessionId: string;
  displayName: string;
  avatarId: string;
};

export type ReconnectPlayerRpcInput = {
  roomCode: string;
  clientSessionId: string;
};

export const ROOM_LIFECYCLE_PUBLIC_STATUSES = ["open", "in_progress", "completed", "closed"] as const;
export type RoomLifecyclePublicStatus = (typeof ROOM_LIFECYCLE_PUBLIC_STATUSES)[number];
export const ROOM_CONNECTION_STATES = ["connected", "disconnected"] as const;
export type RoomConnectionState = (typeof ROOM_CONNECTION_STATES)[number];

export type ParticipantSafeRoomSettings = RoomSettings;

export type LobbyStatePlayer = {
  id: string;
  nickname: string;
  avatarId: string | null;
  connectionState: RoomConnectionState;
  lastSeenAt: string | null;
};

export type LobbyStateRoom = {
  code: string;
  status: RoomLifecyclePublicStatus;
  phase: RoomPhase;
  settings: ParticipantSafeRoomSettings;
  hostPlayerId: string;
  players: LobbyStatePlayer[];
};

export type LobbyStateRpcResponse = {
  room: LobbyStateRoom;
};

export type StartGameRpcInput = {
  roomCode: string;
  expectedPhase: "lobby";
};

export type StartGameRpcResponse = {
  room: {
    code: string;
    status: "in_progress";
    phase: "lobby";
    updatedAt: number;
    version: number;
    activePlayerCount: number;
  };
};

export type LeaveRoomRpcInput = {
  roomCode: string;
};

export type LeaveRoomRpcResponse = {
  roomCode: string;
  playerId: string;
  leftAt: number;
  connectionState: "disconnected";
  roomStatus: RoomLifecyclePublicStatus;
  host: boolean;
  activePlayerCount: number;
};

export type UpdateConnectionRpcInput = {
  roomCode: string;
  connectionState: RoomConnectionState;
};

export type UpdateConnectionRpcResponse = {
  roomCode: string;
  roomStatus: RoomLifecyclePublicStatus;
  host: boolean;
  player: {
    id: string;
    nickname: string;
    avatarId: string;
    connectionState: RoomConnectionState;
    lastSeenAt: number;
  };
};

export const ROOM_LIFECYCLE_RPC_ERROR_CODES = [
  "ROOMROAST_AUTH_REQUIRED",
  "ROOMROAST_INVALID_CREATE_REQUEST",
  "ROOMROAST_INVALID_QUIZ",
  "ROOMROAST_CODE_GENERATION_FAILED",
  "ROOMROAST_INVALID_CODE",
  "ROOMROAST_INVALID_JOIN_REQUEST",
  "ROOMROAST_INVALID_RECONNECT_REQUEST",
  "ROOMROAST_INVALID_START_REQUEST",
  "ROOMROAST_INVALID_LEAVE_REQUEST",
  "ROOMROAST_INVALID_CONNECTION_REQUEST",
  "ROOMROAST_ROOM_UNAVAILABLE",
  "ROOMROAST_ROOM_NOT_FOUND",
  "ROOMROAST_ROOM_CLOSED",
  "ROOMROAST_ROOM_STARTED",
  "ROOMROAST_ROOM_FULL",
  "ROOMROAST_NICKNAME_TAKEN",
  "ROOMROAST_SESSION_CONFLICT",
  "ROOMROAST_NOT_A_MEMBER",
  "ROOMROAST_NOT_HOST",
  "ROOMROAST_NOT_ENOUGH_PLAYERS",
  "ROOMROAST_HOST_CANNOT_LEAVE",
  "ROOMROAST_HOST_PLAYER_UNAVAILABLE",
  "ROOMROAST_INTERNAL_ERROR",
] as const;
export type RoomLifecycleRpcErrorCode = (typeof ROOM_LIFECYCLE_RPC_ERROR_CODES)[number];

export type RoomLifecycleRpcMap = {
  roomroast_create_room: {
    Args: {
      p_request_id: string;
      p_settings: RoomSettings;
      p_quiz_id: string;
      p_quiz_title: string;
      p_public_questions: RoomroastPublicQuestionInput[];
      p_private_questions: RoomroastPrivateQuestionInput[];
      p_host_client_session_id: string;
    };
    Returns: RoomLifecycleSessionResponse;
  };
  roomroast_lookup_room: {
    Args: { p_room_code: string };
    Returns: LookupRoomRpcResponse | null;
  };
  roomroast_join_room: {
    Args: {
      p_room_code: string;
      p_client_session_id: string;
      p_display_name: string;
      p_avatar_id: string;
    };
    Returns: RoomLifecycleSessionResponse;
  };
  roomroast_reconnect_player: {
    Args: { p_room_code: string; p_client_session_id: string };
    Returns: RoomLifecycleSessionResponse | null;
  };
  roomroast_start_game: {
    Args: { p_room_code: string; p_expected_phase: "lobby" };
    Returns: StartGameRpcResponse;
  };
  roomroast_leave_room: {
    Args: { p_room_code: string };
    Returns: LeaveRoomRpcResponse;
  };
  roomroast_update_connection: {
    Args: { p_room_code: string; p_connection_state: RoomConnectionState };
    Returns: UpdateConnectionRpcResponse;
  };
  roomroast_get_lobby_state: {
    Args: { p_room_code: string };
    Returns: LobbyStateRpcResponse;
  };
};

import type { RoomSettings } from "../types";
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
  room: Omit<ParticipantReadableRoom, "revealedAnswer"> & { revealedAnswer: null };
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
  status: "open" | "in_progress" | "completed" | "closed";
  phase: string;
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

export type RoomLifecycleRpcErrorCode =
  | "ROOMROAST_AUTH_REQUIRED"
  | "ROOMROAST_INVALID_CREATE_REQUEST"
  | "ROOMROAST_INVALID_QUIZ"
  | "ROOMROAST_CODE_GENERATION_FAILED"
  | "ROOMROAST_INVALID_CODE"
  | "ROOMROAST_INVALID_JOIN_REQUEST"
  | "ROOMROAST_INVALID_RECONNECT_REQUEST"
  | "ROOMROAST_ROOM_UNAVAILABLE"
  | "ROOMROAST_ROOM_CLOSED"
  | "ROOMROAST_ROOM_STARTED"
  | "ROOMROAST_ROOM_FULL"
  | "ROOMROAST_NICKNAME_TAKEN"
  | "ROOMROAST_SESSION_CONFLICT"
  | "ROOMROAST_NOT_A_MEMBER";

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
};

import type { Quiz, RoomSettings } from "../types";
import {
  isValidPlayerAvatarId,
  normalizeProductionRoomCode,
  parseGameStateRpcResponse,
  parseLobbyStateRpcResponse,
  parseLeaveRoomRpcResponse,
  parseLookupRoomRpcResponse,
  parseRoomLifecycleSessionResponse,
  parseStartGameRpcResponse,
  parseSubmitAnswerRpcResponse,
  parseUpdateConnectionRpcResponse,
  PRODUCTION_ROOM_CODE_PATTERN,
  validateCreateRoomRpcInput,
} from "./lifecycle-validation";
import {
  ROOM_LIFECYCLE_RPC_ERROR_CODES,
  type AdvanceGameRpcInput,
  type CreateRoomRpcInput,
  type GameStateRpcResponse,
  type JoinRoomRpcInput,
  type LobbyStateRpcResponse,
  type LeaveRoomRpcInput,
  type LeaveRoomRpcResponse,
  type LookupRoomRpcResponse,
  type ReconnectPlayerRpcInput,
  type RoomConnectionState,
  type RoomLifecycleRpcErrorCode,
  type RoomLifecycleSessionResponse,
  type StartGameRpcInput,
  type StartGameRpcResponse,
  type SubmitAnswerRpcInput,
  type SubmitAnswerRpcResponse,
  type UpdateConnectionRpcInput,
  type UpdateConnectionRpcResponse,
} from "./rpc-types";

export type MultiplayerClientErrorCode =
  | RoomLifecycleRpcErrorCode
  | "MULTIPLAYER_CONFIGURATION_MISSING"
  | "MULTIPLAYER_AUTH_REQUIRED"
  | "MULTIPLAYER_INVALID_REQUEST"
  | "MULTIPLAYER_NETWORK_ERROR"
  | "MULTIPLAYER_REQUEST_FAILED"
  | "MULTIPLAYER_MALFORMED_RESPONSE"
  | "MULTIPLAYER_INVALID_SESSION";

export type MultiplayerClientError = {
  code: MultiplayerClientErrorCode;
  retryable: boolean;
};

export type MultiplayerClientResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: MultiplayerClientError };

export type MultiplayerRpcAdapter = {
  getAuthenticatedUserId(): Promise<{ userId: string | null; error: unknown }>;
  rpc(name: string, args: object): Promise<{ data: unknown; error: unknown }>;
};

type Validated<T> = { valid: true; data: T } | { valid: false };

const intentionalErrorCodes = new Set<string>(ROOM_LIFECYCLE_RPC_ERROR_CODES);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function readProviderErrorText(error: unknown) {
  if (typeof error === "string") return error;
  if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "";
}

export function mapMultiplayerProviderError(error: unknown): MultiplayerClientError {
  const text = readProviderErrorText(error);
  for (const code of intentionalErrorCodes) {
    if (text.includes(code)) {
      return {
        code: code as RoomLifecycleRpcErrorCode,
        retryable: code === "ROOMROAST_INTERNAL_ERROR" || code === "ROOMROAST_CODE_GENERATION_FAILED",
      };
    }
  }
  return { code: "MULTIPLAYER_REQUEST_FAILED", retryable: true };
}

function validValue<T>(data: T): Validated<T> {
  return { valid: true, data };
}

function invalidValue(): Validated<never> {
  return { valid: false };
}

export function createMultiplayerRoomClient(adapter: MultiplayerRpcAdapter | null) {
  async function execute<T>(
    name: string,
    args: object,
    validate: (value: unknown, authenticatedUserId: string) => Validated<T>,
  ): Promise<MultiplayerClientResult<T>> {
    if (!adapter) {
      return { ok: false, error: { code: "MULTIPLAYER_CONFIGURATION_MISSING", retryable: false } };
    }

    try {
      const auth = await adapter.getAuthenticatedUserId();
      if (auth.error) return { ok: false, error: { code: "MULTIPLAYER_NETWORK_ERROR", retryable: true } };
      if (!auth.userId) return { ok: false, error: { code: "MULTIPLAYER_AUTH_REQUIRED", retryable: false } };

      const response = await adapter.rpc(name, args);
      if (response.error) return { ok: false, error: mapMultiplayerProviderError(response.error) };
      const parsed = validate(response.data, auth.userId);
      if (!parsed.valid) {
        return { ok: false, error: { code: "MULTIPLAYER_MALFORMED_RESPONSE", retryable: true } };
      }
      return { ok: true, data: parsed.data };
    } catch {
      return { ok: false, error: { code: "MULTIPLAYER_NETWORK_ERROR", retryable: true } };
    }
  }

  function validateSession(value: unknown, authenticatedUserId: string): Validated<RoomLifecycleSessionResponse> {
    const session = parseRoomLifecycleSessionResponse(value);
    if (!session || session.actor.authUserId !== authenticatedUserId) return invalidValue();
    return validValue(session);
  }

  return {
    createRoom(input: CreateRoomRpcInput) {
      if (!validateCreateRoomRpcInput(input)) {
        return Promise.resolve<MultiplayerClientResult<RoomLifecycleSessionResponse>>({
          ok: false,
          error: { code: "MULTIPLAYER_INVALID_REQUEST", retryable: false },
        });
      }
      return execute(
        "roomroast_create_room",
        {
          p_request_id: input.requestId,
          p_settings: input.settings,
          p_quiz_id: input.quizId,
          p_quiz_title: input.quizTitle,
          p_public_questions: input.publicQuestions,
          p_private_questions: input.privateQuestions,
          p_host_client_session_id: input.hostClientSessionId,
        },
        validateSession,
      );
    },

    lookupRoom(roomCode: string) {
      const code = normalizeProductionRoomCode(roomCode);
      if (!PRODUCTION_ROOM_CODE_PATTERN.test(code)) {
        return Promise.resolve<MultiplayerClientResult<LookupRoomRpcResponse | null>>({
          ok: false,
          error: { code: "MULTIPLAYER_INVALID_REQUEST", retryable: false },
        });
      }
      return execute("roomroast_lookup_room", { p_room_code: code }, (value) => {
        if (value === null) return validValue(null);
        const parsed = parseLookupRoomRpcResponse(value);
        return parsed ? validValue(parsed) : invalidValue();
      });
    },

    joinRoom(input: JoinRoomRpcInput) {
      const code = normalizeProductionRoomCode(input.roomCode);
      const displayName = input.displayName.trim();
      if (
        !PRODUCTION_ROOM_CODE_PATTERN.test(code) ||
        input.clientSessionId.length < 8 ||
        input.clientSessionId.length > 200 ||
        displayName.length < 2 ||
        displayName.length > 18 ||
        /[\u0000-\u001f\u007f]/.test(displayName) ||
        !isValidPlayerAvatarId(input.avatarId)
      ) {
        return Promise.resolve<MultiplayerClientResult<RoomLifecycleSessionResponse>>({
          ok: false,
          error: { code: "MULTIPLAYER_INVALID_REQUEST", retryable: false },
        });
      }
      return execute(
        "roomroast_join_room",
        {
          p_room_code: code,
          p_client_session_id: input.clientSessionId,
          p_display_name: displayName,
          p_avatar_id: input.avatarId,
        },
        validateSession,
      );
    },

    reconnectPlayer(input: ReconnectPlayerRpcInput) {
      const code = normalizeProductionRoomCode(input.roomCode);
      if (
        !PRODUCTION_ROOM_CODE_PATTERN.test(code) ||
        input.clientSessionId.length < 8 ||
        input.clientSessionId.length > 200
      ) {
        return Promise.resolve<MultiplayerClientResult<RoomLifecycleSessionResponse | null>>({
          ok: false,
          error: { code: "MULTIPLAYER_INVALID_REQUEST", retryable: false },
        });
      }
      return execute("roomroast_reconnect_player", {
        p_room_code: code,
        p_client_session_id: input.clientSessionId,
      }, (value, authenticatedUserId) => {
        if (value === null) return validValue(null);
        return validateSession(value, authenticatedUserId);
      });
    },

    getLobbyState(roomCode: string) {
      const code = normalizeProductionRoomCode(roomCode);
      if (!PRODUCTION_ROOM_CODE_PATTERN.test(code)) {
        return Promise.resolve<MultiplayerClientResult<LobbyStateRpcResponse>>({
          ok: false,
          error: { code: "MULTIPLAYER_INVALID_REQUEST", retryable: false },
        });
      }
      return execute("roomroast_get_lobby_state", { p_room_code: code }, (value) => {
        const parsed = parseLobbyStateRpcResponse(value);
        return parsed ? validValue(parsed) : invalidValue();
      });
    },

    startGame(input: StartGameRpcInput) {
      const code = normalizeProductionRoomCode(input.roomCode);
      if (!PRODUCTION_ROOM_CODE_PATTERN.test(code) || input.expectedPhase !== "lobby") {
        return Promise.resolve<MultiplayerClientResult<StartGameRpcResponse>>({
          ok: false,
          error: { code: "MULTIPLAYER_INVALID_REQUEST", retryable: false },
        });
      }
      return execute("roomroast_start_game", {
        p_room_code: code,
        p_expected_phase: input.expectedPhase,
      }, (value) => {
        const parsed = parseStartGameRpcResponse(value);
        return parsed && parsed.room.code === code ? validValue(parsed) : invalidValue();
      });
    },

    getGameState(roomCode: string) {
      const code = normalizeProductionRoomCode(roomCode);
      if (!PRODUCTION_ROOM_CODE_PATTERN.test(code)) {
        return Promise.resolve<MultiplayerClientResult<GameStateRpcResponse>>({
          ok: false,
          error: { code: "MULTIPLAYER_INVALID_REQUEST", retryable: false },
        });
      }
      return execute("roomroast_get_game_state", { p_room_code: code }, (value) => {
        const parsed = parseGameStateRpcResponse(value);
        return parsed && parsed.room.code === code ? validValue(parsed) : invalidValue();
      });
    },

    submitAnswer(input: SubmitAnswerRpcInput) {
      const code = normalizeProductionRoomCode(input.roomCode);
      if (
        !PRODUCTION_ROOM_CODE_PATTERN.test(code) ||
        !uuidPattern.test(input.roundId) ||
        !Number.isSafeInteger(input.questionIndex) ||
        input.questionIndex < 0 ||
        !Number.isSafeInteger(input.choiceIndex) ||
        input.choiceIndex < 0 ||
        input.choiceIndex > 3
      ) {
        return Promise.resolve<MultiplayerClientResult<SubmitAnswerRpcResponse>>({
          ok: false,
          error: { code: "MULTIPLAYER_INVALID_REQUEST", retryable: false },
        });
      }
      return execute("roomroast_submit_answer", {
        p_room_code: code,
        p_round_id: input.roundId,
        p_question_index: input.questionIndex,
        p_choice_index: input.choiceIndex,
      }, (value) => {
        const parsed = parseSubmitAnswerRpcResponse(value);
        return parsed && parsed.roundId === input.roundId && parsed.questionIndex === input.questionIndex
          ? validValue(parsed)
          : invalidValue();
      });
    },

    advanceGame(input: AdvanceGameRpcInput) {
      const code = normalizeProductionRoomCode(input.roomCode);
      if (
        !PRODUCTION_ROOM_CODE_PATTERN.test(code) ||
        !uuidPattern.test(input.expectedRoundId) ||
        !Number.isSafeInteger(input.expectedQuestionIndex) ||
        input.expectedQuestionIndex < 0
      ) {
        return Promise.resolve<MultiplayerClientResult<GameStateRpcResponse>>({
          ok: false,
          error: { code: "MULTIPLAYER_INVALID_REQUEST", retryable: false },
        });
      }
      return execute("roomroast_advance_game", {
        p_room_code: code,
        p_expected_round_id: input.expectedRoundId,
        p_expected_question_index: input.expectedQuestionIndex,
      }, (value) => {
        const parsed = parseGameStateRpcResponse(value);
        return parsed && parsed.room.code === code ? validValue(parsed) : invalidValue();
      });
    },

    leaveRoom(input: LeaveRoomRpcInput) {
      const code = normalizeProductionRoomCode(input.roomCode);
      if (!PRODUCTION_ROOM_CODE_PATTERN.test(code)) {
        return Promise.resolve<MultiplayerClientResult<LeaveRoomRpcResponse>>({
          ok: false,
          error: { code: "MULTIPLAYER_INVALID_REQUEST", retryable: false },
        });
      }
      return execute("roomroast_leave_room", { p_room_code: code }, (value) => {
        const parsed = parseLeaveRoomRpcResponse(value);
        return parsed && parsed.roomCode === code ? validValue(parsed) : invalidValue();
      });
    },

    updateConnection(input: UpdateConnectionRpcInput) {
      const code = normalizeProductionRoomCode(input.roomCode);
      if (
        !PRODUCTION_ROOM_CODE_PATTERN.test(code) ||
        !(["connected", "disconnected"] as readonly RoomConnectionState[]).includes(input.connectionState)
      ) {
        return Promise.resolve<MultiplayerClientResult<UpdateConnectionRpcResponse>>({
          ok: false,
          error: { code: "MULTIPLAYER_INVALID_REQUEST", retryable: false },
        });
      }
      return execute("roomroast_update_connection", {
        p_room_code: code,
        p_connection_state: input.connectionState,
      }, (value) => {
        const parsed = parseUpdateConnectionRpcResponse(value);
        return parsed && parsed.roomCode === code && parsed.player.connectionState === input.connectionState
          ? validValue(parsed)
          : invalidValue();
      });
    },
  };
}

export type MultiplayerRoomClient = ReturnType<typeof createMultiplayerRoomClient>;

export function buildCreateRoomRpcInput(input: {
  quiz: Quiz;
  settings: RoomSettings;
  requestId: string;
  clientSessionId: string;
}): CreateRoomRpcInput {
  return {
    requestId: input.requestId,
    hostClientSessionId: input.clientSessionId,
    quizId: input.quiz.id,
    quizTitle: input.quiz.title,
    settings: input.settings,
    publicQuestions: input.quiz.questions.map((question, questionIndex) => ({
      questionIndex,
      prompt: question.prompt,
      choices: question.choices,
      timeLimit: input.settings.timePerQuestion,
      media: null,
    })),
    privateQuestions: input.quiz.questions.map((question, questionIndex) => ({
      questionIndex,
      correctAnswerIndex: question.correctIndex,
      explanation: question.explanation ?? null,
      scoringMetadata: {},
    })),
  };
}

export type RestoredLobby = {
  session: RoomLifecycleSessionResponse;
  lobby: LobbyStateRpcResponse;
  currentPlayerId: string;
  isHost: boolean;
};

export function reconcileLobbySession(
  session: RoomLifecycleSessionResponse,
  lobby: LobbyStateRpcResponse,
): MultiplayerClientResult<RestoredLobby> {
  const currentPlayerId = session.actor.playerId;
  if (
    !currentPlayerId ||
    session.room.code !== lobby.room.code ||
    !lobby.room.players.some((player) => player.id === currentPlayerId)
  ) {
    return { ok: false, error: { code: "MULTIPLAYER_INVALID_SESSION", retryable: false } };
  }
  return {
    ok: true,
    data: {
      session,
      lobby,
      currentPlayerId,
      isHost: lobby.room.hostPlayerId === currentPlayerId,
    },
  };
}

export async function refreshMultiplayerLobby(
  current: RestoredLobby,
  client: MultiplayerRoomClient,
): Promise<MultiplayerClientResult<RestoredLobby>> {
  const lobby = await client.getLobbyState(current.lobby.room.code);
  if (!lobby.ok) return lobby;
  return reconcileLobbySession(current.session, lobby.data);
}

export function authoritativeStartInput(current: RestoredLobby): StartGameRpcInput | null {
  const { room } = current.lobby;
  if (
    room.hostPlayerId !== current.currentPlayerId ||
    room.status !== "open" ||
    room.phase !== "lobby" ||
    room.players.length < 2
  ) {
    return null;
  }
  return { roomCode: room.code, expectedPhase: room.phase };
}

export function applyStartGameResponse(
  current: RestoredLobby,
  response: StartGameRpcResponse,
): MultiplayerClientResult<RestoredLobby> {
  if (response.room.code !== current.lobby.room.code) {
    return { ok: false, error: { code: "MULTIPLAYER_MALFORMED_RESPONSE", retryable: true } };
  }
  const lobby: LobbyStateRpcResponse = {
    room: {
      ...current.lobby.room,
      status: response.room.status,
      phase: response.room.phase,
    },
  };
  return reconcileLobbySession(current.session, lobby);
}

export function leaveResponseMatchesCurrentPlayer(
  current: RestoredLobby,
  response: LeaveRoomRpcResponse,
) {
  return response.roomCode === current.lobby.room.code && response.playerId === current.currentPlayerId;
}

const inFlightRestorations = new Map<string, Promise<MultiplayerClientResult<RestoredLobby | null>>>();

export function restoreMultiplayerLobby(
  input: { roomCode: string; clientSessionId: string; authenticatedUserId: string },
  client: MultiplayerRoomClient,
) {
  const code = normalizeProductionRoomCode(input.roomCode);
  const key = `${input.authenticatedUserId}:${code}:${input.clientSessionId}`;
  const existing = inFlightRestorations.get(key);
  if (existing) return existing;

  const restoration = (async (): Promise<MultiplayerClientResult<RestoredLobby | null>> => {
    const reconnect = await client.reconnectPlayer({ roomCode: code, clientSessionId: input.clientSessionId });
    if (!reconnect.ok) return reconnect;
    if (!reconnect.data) return { ok: true, data: null };

    const lobby = await client.getLobbyState(code);
    if (!lobby.ok) return lobby;
    return reconcileLobbySession(reconnect.data, lobby.data);
  })().finally(() => inFlightRestorations.delete(key));

  inFlightRestorations.set(key, restoration);
  return restoration;
}

export function lobbyPlayerRole(playerId: string, currentPlayerId: string, hostPlayerId: string) {
  if (playerId === hostPlayerId && playerId === currentPlayerId) return "host-current" as const;
  if (playerId === hostPlayerId) return "host" as const;
  if (playerId === currentPlayerId) return "current" as const;
  return "player" as const;
}

export const START_GAME_INTENTIONAL_ERRORS = [
  "ROOMROAST_AUTH_REQUIRED",
  "ROOMROAST_INVALID_START_REQUEST",
  "ROOMROAST_ROOM_UNAVAILABLE",
  "ROOMROAST_NOT_A_MEMBER",
  "ROOMROAST_NOT_HOST",
  "ROOMROAST_ROOM_CLOSED",
  "ROOMROAST_ROOM_STARTED",
  "ROOMROAST_NOT_ENOUGH_PLAYERS",
  "ROOMROAST_INTERNAL_ERROR",
] as const satisfies readonly RoomLifecycleRpcErrorCode[];

export const LEAVE_ROOM_INTENTIONAL_ERRORS = [
  "ROOMROAST_AUTH_REQUIRED",
  "ROOMROAST_INVALID_LEAVE_REQUEST",
  "ROOMROAST_ROOM_UNAVAILABLE",
  "ROOMROAST_NOT_A_MEMBER",
  "ROOMROAST_HOST_CANNOT_LEAVE",
  "ROOMROAST_INTERNAL_ERROR",
] as const satisfies readonly RoomLifecycleRpcErrorCode[];

export const UPDATE_CONNECTION_INTENTIONAL_ERRORS = [
  "ROOMROAST_AUTH_REQUIRED",
  "ROOMROAST_INVALID_CONNECTION_REQUEST",
  "ROOMROAST_ROOM_UNAVAILABLE",
  "ROOMROAST_NOT_A_MEMBER",
  "ROOMROAST_INTERNAL_ERROR",
] as const satisfies readonly RoomLifecycleRpcErrorCode[];

export function startGameErrorMessage(error: MultiplayerClientError) {
  switch (error.code) {
    case "ROOMROAST_NOT_HOST":
      return "Only the verified room host can start this room.";
    case "ROOMROAST_NOT_ENOUGH_PLAYERS":
      return "At least two ready players are required to start.";
    case "ROOMROAST_ROOM_STARTED":
      return "This room has already been started.";
    case "ROOMROAST_ROOM_CLOSED":
      return "This room is closed and cannot be started.";
    default:
      return multiplayerErrorMessage(error);
  }
}

export function leaveRoomErrorMessage(error: MultiplayerClientError) {
  switch (error.code) {
    case "ROOMROAST_HOST_CANNOT_LEAVE":
      return "The host cannot leave while other players are active or after the room has started.";
    case "ROOMROAST_NOT_A_MEMBER":
      return "Your active room membership could not be confirmed.";
    default:
      return multiplayerErrorMessage(error);
  }
}

export function multiplayerErrorMessage(error: MultiplayerClientError) {
  switch (error.code) {
    case "MULTIPLAYER_CONFIGURATION_MISSING":
      return "Real multiplayer is not configured on this device.";
    case "MULTIPLAYER_AUTH_REQUIRED":
    case "ROOMROAST_AUTH_REQUIRED":
      return "Sign in with your RoomRoast account to use real multiplayer.";
    case "MULTIPLAYER_INVALID_REQUEST":
    case "ROOMROAST_INVALID_CODE":
    case "ROOMROAST_INVALID_CREATE_REQUEST":
    case "ROOMROAST_INVALID_JOIN_REQUEST":
    case "ROOMROAST_INVALID_RECONNECT_REQUEST":
      return "Check the room details and try again.";
    case "ROOMROAST_INVALID_QUIZ":
      return "This quiz could not be prepared for multiplayer.";
    case "ROOMROAST_ROOM_UNAVAILABLE":
    case "ROOMROAST_ROOM_NOT_FOUND":
      return "That room is unavailable or has expired.";
    case "ROOMROAST_ROOM_FULL":
      return "That room is already full.";
    case "ROOMROAST_ROOM_CLOSED":
      return "That room is closed.";
    case "ROOMROAST_ROOM_STARTED":
      return "That room has already started.";
    case "ROOMROAST_NICKNAME_TAKEN":
      return "That display name is already in the room.";
    case "ROOMROAST_SESSION_CONFLICT":
      return "This browser session conflicts with another player in the room.";
    case "ROOMROAST_NOT_A_MEMBER":
    case "MULTIPLAYER_INVALID_SESSION":
      return "Your room membership could not be restored. Join the room again.";
    case "ROOMROAST_HOST_PLAYER_UNAVAILABLE":
      return "The authoritative host could not be restored for this room.";
    case "ROOMROAST_INVALID_ANSWER":
      return "That answer choice is not valid for the active question.";
    case "ROOMROAST_STALE_ROUND":
      return "The round changed before that action arrived. The latest game state will be loaded.";
    case "ROOMROAST_ROUND_NOT_ACCEPTING":
    case "ROOMROAST_ANSWER_LATE":
      return "This round is no longer accepting answers.";
    case "ROOMROAST_NOT_ELIGIBLE":
      return "You were not an eligible player when this round began.";
    case "ROOMROAST_INVALID_ADVANCE_REQUEST":
    case "ROOMROAST_ROUND_NOT_READY":
      return "The current round is not ready to advance.";
    case "ROOMROAST_GAME_COMPLETED":
      return "This game has already reached its final leaderboard.";
    case "ROOMROAST_GAME_NOT_STARTED":
      return "This room is still waiting for the verified host to start the game.";
    case "MULTIPLAYER_MALFORMED_RESPONSE":
      return "The room returned an invalid response. Please retry.";
    case "MULTIPLAYER_NETWORK_ERROR":
      return "The room could not be reached. Check your connection and retry.";
    case "ROOMROAST_CODE_GENERATION_FAILED":
    case "ROOMROAST_INTERNAL_ERROR":
    case "MULTIPLAYER_REQUEST_FAILED":
      return "RoomRoast could not complete that request. Please retry.";
    case "ROOMROAST_INVALID_START_REQUEST":
    case "ROOMROAST_INVALID_LEAVE_REQUEST":
    case "ROOMROAST_INVALID_CONNECTION_REQUEST":
    case "ROOMROAST_NOT_HOST":
    case "ROOMROAST_NOT_ENOUGH_PLAYERS":
    case "ROOMROAST_HOST_CANNOT_LEAVE":
      return "That room action is not available right now.";
  }
}

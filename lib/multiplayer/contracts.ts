import { LANDING_DEMO_CODE, normalizeRoomCode } from "../room-code";
import type { GameRoom, RoomPhase } from "../types";
import type { GameReactionEvent, ReactionId } from "../reactions/reaction-types";
import type { ParticipantReadableRoom } from "./public-question-types";
import type {
  CreateRoomRpcInput,
  JoinRoomRpcInput,
  LeaveRoomRpcResponse,
  LookupRoomRpcResponse,
  ReconnectPlayerRpcInput,
  RoomConnectionState,
  StartGameRpcResponse,
  UpdateConnectionRpcResponse,
} from "./rpc-types";

export type RoomTransportKind = "local-demo" | "supabase";
export type MultiplayerConnectionState = "connecting" | "live" | "reconnecting" | "offline" | "error";

export type MultiplayerActor = {
  authUserId: string | null;
  clientSessionId: string;
  playerId: string | null;
  isHost: boolean;
};

export type MultiplayerRoomSession =
  | {
      room: GameRoom;
      actor: MultiplayerActor;
      transport: "local-demo";
    }
  | {
      room: ParticipantReadableRoom;
      actor: MultiplayerActor;
      transport: "supabase";
    };

export type MultiplayerSubscription = {
  unsubscribe(): void;
};

export type MultiplayerMutationResult = {
  room: ParticipantReadableRoom;
};

export type SubmitAnswerResult = MultiplayerMutationResult & {
  accepted: boolean;
  duplicate: boolean;
};

export type LocalDemoRoute = {
  code?: string;
  explicitlyLocalDemo?: boolean;
};

/** Fixed and explicitly-created demo rooms always retain the local transport. */
export function roomTransportKindFor({ code, explicitlyLocalDemo = false }: LocalDemoRoute): RoomTransportKind {
  if (explicitlyLocalDemo) return "local-demo";
  return code && normalizeRoomCode(code) === LANDING_DEMO_CODE ? "local-demo" : "supabase";
}

export interface MultiplayerTransport {
  readonly kind: RoomTransportKind;

  createRoom(input: CreateRoomRpcInput): Promise<MultiplayerRoomSession>;

  lookupRoom(code: string): Promise<LookupRoomRpcResponse | null>;

  joinRoom(input: JoinRoomRpcInput): Promise<MultiplayerRoomSession>;

  reconnectPlayer(input: ReconnectPlayerRpcInput): Promise<MultiplayerRoomSession | null>;

  subscribeToRoom(input: {
    code: string;
    actor: MultiplayerActor;
    onRoom(room: ParticipantReadableRoom): void;
    onConnection(state: MultiplayerConnectionState): void;
    onError(error: Error): void;
  }): Promise<MultiplayerSubscription>;

  startGame(input: { code: string; expectedPhase: "lobby" }): Promise<StartGameRpcResponse>;

  submitAnswer(input: {
    code: string;
    playerId: string;
    questionIndex: number;
    choiceIndex: number;
  }): Promise<SubmitAnswerResult>;

  finalizeRound(input: {
    code: string;
    expectedQuestionIndex: number;
    reason: "timer" | "all-answered" | "manual";
  }): Promise<MultiplayerMutationResult>;

  advancePhase(input: {
    code: string;
    expectedPhase: RoomPhase;
    targetPhase: RoomPhase;
    nextQuestionIndex?: number;
  }): Promise<MultiplayerMutationResult>;

  sendReaction(input: {
    code: string;
    questionIndex: number;
    reactionId: ReactionId;
  }): Promise<void>;

  subscribeToReactions(input: {
    code: string;
    questionIndex: number;
    onReaction(event: GameReactionEvent): void;
    onError(error: Error): void;
  }): Promise<MultiplayerSubscription>;

  leaveRoom(input: { code: string }): Promise<LeaveRoomRpcResponse>;

  updateConnectionState(input: {
    code: string;
    state: RoomConnectionState;
  }): Promise<UpdateConnectionRpcResponse>;
}

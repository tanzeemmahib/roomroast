export type { GameRoom, Player, RoomPhase, RoomSettings } from "@/lib/types";

export type RoomEvent = {
  id: string;
  roomCode: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: number;
};

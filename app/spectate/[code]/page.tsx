import type { Metadata } from "next";

import { GameMasterRoom } from "@/components/ai-game-master/game-master-room";
import { SpectatorRoom } from "@/components/spectator/spectator-room";
import { normalizeProductionRoomCode } from "@/lib/multiplayer/lifecycle-validation";

export const metadata: Metadata = {
  title: "Live Spectator",
  description: "Watch a RoomRoast multiplayer match in read-only mode.",
};

export default async function SpectatorRoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const normalizedCode = normalizeProductionRoomCode(code);
  return (
    <GameMasterRoom code={normalizedCode}>
      <SpectatorRoom code={normalizedCode} />
    </GameMasterRoom>
  );
}

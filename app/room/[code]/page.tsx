import { RoomGame } from "@/components/room-game";
import { MultiplayerLobby } from "@/components/multiplayer-lobby";
import { roomTransportKindFor } from "@/lib/multiplayer/contracts";

export default async function RoomPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ demo?: string }>;
}) {
  const { code } = await params;
  const query = await searchParams;
  const normalizedCode = code.toUpperCase();
  const transport = roomTransportKindFor({
    code: normalizedCode,
    explicitlyLocalDemo: query.demo === "1",
  });
  return transport === "local-demo"
    ? <RoomGame code={normalizedCode} />
    : <MultiplayerLobby code={normalizedCode} />;
}

import type { Metadata } from "next";

import { ReplayLibrary } from "@/components/replay/replay-library";

export const metadata: Metadata = {
  title: "Your Replays",
  description: "Review completed RoomRoast multiplayer matches.",
};

export default function ReplaysPage() {
  return <ReplayLibrary />;
}

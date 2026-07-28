import type { Metadata } from "next";
import { Suspense } from "react";

import { SpectatorJoin } from "@/components/spectator/spectator-join";

export const metadata: Metadata = {
  title: "Spectate a Match",
  description: "Join a live RoomRoast match as an authorized spectator.",
};

export default function SpectatePage() {
  return (
    <Suspense fallback={null}>
      <SpectatorJoin />
    </Suspense>
  );
}

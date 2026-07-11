import type { Metadata } from "next";
import { LeaderboardPage } from "@/components/account/leaderboard-page";

export const metadata: Metadata = { title: "Leaderboard · RoomRoast", description: "RoomRoast scores and recent winners." };

export default function LeaderboardRoute() {
  return <LeaderboardPage />;
}

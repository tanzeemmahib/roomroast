import type { Metadata } from "next";
import { LeaderboardPage } from "@/components/account/leaderboard-page";

export const metadata: Metadata = {
  title: "Leaderboards",
  description: "Review verified multiplayer rankings or locally saved demo results.",
};

export default function LeaderboardRoute() { return <LeaderboardPage />; }

import type { Metadata } from "next";
import { LeaderboardPage } from "@/components/account/leaderboard-page";

export const metadata: Metadata = { title: "Saved results", description: "Review RoomRoast scoreboards stored on this device." };

export default function LeaderboardRoute() { return <LeaderboardPage />; }

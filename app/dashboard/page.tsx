import type { Metadata } from "next";
import { AccountDashboard } from "@/components/auth/account-dashboard";

export const metadata: Metadata = { title: "Dashboard", description: "Host games, create quizzes, and review saved RoomRoast activity." };

export default function DashboardPage() { return <AccountDashboard />; }

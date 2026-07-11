import type { Metadata } from "next";
import { AccountDashboard } from "@/components/auth/account-dashboard";

export const metadata: Metadata = { title: "Dashboard · RoomRoast", description: "Your RoomRoast app hub." };

export default function DashboardPage() {
  return <AccountDashboard />;
}

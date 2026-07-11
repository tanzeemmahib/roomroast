import type { Metadata } from "next";
import { AccountDashboard } from "@/components/auth/account-dashboard";

export const metadata: Metadata = { title: "My arena · RoomRoast", description: "Manage your RoomRoast profile and quizzes." };

export default function AccountPage() { return <AccountDashboard />; }

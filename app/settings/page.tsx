import type { Metadata } from "next";
import { SettingsPage } from "@/components/account/settings-page";

export const metadata: Metadata = { title: "Settings", description: "Manage supported RoomRoast preferences on this device." };

export default function SettingsRoute() { return <SettingsPage />; }

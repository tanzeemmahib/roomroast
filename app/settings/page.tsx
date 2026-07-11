import type { Metadata } from "next";
import { SettingsPage } from "@/components/account/settings-page";

export const metadata: Metadata = { title: "Settings · RoomRoast", description: "RoomRoast account and local app settings." };

export default function SettingsRoute() {
  return <SettingsPage />;
}

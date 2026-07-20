import type { Metadata } from "next";
import { ProfilePage } from "@/components/account/profile-page";

export const metadata: Metadata = { title: "Profile", description: "Review your RoomRoast identity and saved activity." };

export default function ProfileRoute() { return <ProfilePage />; }

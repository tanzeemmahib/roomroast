import type { Metadata } from "next";
import { ProfilePage } from "@/components/account/profile-page";

export const metadata: Metadata = { title: "Profile · RoomRoast", description: "RoomRoast profile, XP, and badges." };

export default function ProfileRoute() {
  return <ProfilePage />;
}

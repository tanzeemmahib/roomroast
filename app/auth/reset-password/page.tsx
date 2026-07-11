import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { AuthShell } from "@/components/auth/auth-shell";

export const metadata: Metadata = { title: "Choose a new password · RoomRoast", description: "Secure your RoomRoast account with a new password." };

export default function ResetPasswordPage() {
  return <AuthShell><AuthCard eyebrow="Secure reset" title="Choose a new password." subtitle="Lock in something strong, memorable, and worthy of the arena."><ResetPasswordForm /></AuthCard></AuthShell>;
}

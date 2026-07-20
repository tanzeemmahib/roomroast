import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { AuthShell } from "@/components/auth/auth-shell";

export const metadata: Metadata = { title: "Choose a new password", description: "Secure your RoomRoast account with a new password." };

export default function ResetPasswordPage() {
  return <AuthShell><AuthCard eyebrow="Secure reset" title="Choose a new password." subtitle="Use a strong password you do not use anywhere else."><ResetPasswordForm /></AuthCard></AuthShell>;
}

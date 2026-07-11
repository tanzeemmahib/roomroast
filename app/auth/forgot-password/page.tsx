import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { AuthShell } from "@/components/auth/auth-shell";

export const metadata: Metadata = { title: "Reset password · RoomRoast", description: "Get a secure RoomRoast password reset link." };

export default function ForgotPasswordPage() {
  return <AuthShell><AuthCard eyebrow="Comeback route" title="Forgot your password?" subtitle="No roast. We’ll send a secure reset link and get you back in the room."><ForgotPasswordForm /></AuthCard></AuthShell>;
}

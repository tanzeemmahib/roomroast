import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { AuthShell } from "@/components/auth/auth-shell";

export const metadata: Metadata = { title: "Reset password", description: "Request a secure RoomRoast password reset link." };

export default function ForgotPasswordPage() {
  return <AuthShell><AuthCard eyebrow="Password recovery" title="Reset your password." subtitle="Enter your account email and we will send a secure reset link."><ForgotPasswordForm /></AuthCard></AuthShell>;
}

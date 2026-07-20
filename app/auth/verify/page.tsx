import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { AuthShell } from "@/components/auth/auth-shell";
import { VerificationState } from "@/components/auth/verification-state";

export const metadata: Metadata = { title: "Verify email", description: "Verify your email to finish creating a RoomRoast account." };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const { email } = await searchParams;
  return <AuthShell><AuthCard eyebrow="Email verification" title="Check your inbox." subtitle="Open the verification link to finish setting up your account."><VerificationState email={email} /></AuthCard></AuthShell>;
}

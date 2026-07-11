import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { AuthShell } from "@/components/auth/auth-shell";
import { VerificationState } from "@/components/auth/verification-state";

export const metadata: Metadata = { title: "Verify email · RoomRoast", description: "Verify your email to unlock RoomRoast." };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const { email } = await searchParams;
  return <AuthShell><AuthCard eyebrow="One last spark" title="Check your email." subtitle="We sent a verification link so you can enter the RoomRoast arena."><VerificationState email={email} /></AuthCard></AuthShell>;
}

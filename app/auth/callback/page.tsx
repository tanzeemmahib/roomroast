import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { CallbackHandler } from "@/components/auth/callback-handler";
import { AuthShell } from "@/components/auth/auth-shell";

export const metadata: Metadata = { title: "Entering the arena · RoomRoast" };

export default async function CallbackPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <AuthShell><AuthCard eyebrow="Secure handoff" title="Almost there." subtitle="We’re finishing the sign-in handshake."><CallbackHandler next={next} /></AuthCard></AuthShell>;
}

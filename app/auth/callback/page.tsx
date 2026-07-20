import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { CallbackHandler } from "@/components/auth/callback-handler";
import { AuthShell } from "@/components/auth/auth-shell";

export const metadata: Metadata = { title: "Finishing sign-in" };

export default async function CallbackPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <AuthShell><AuthCard eyebrow="Secure handoff" title="Almost there." subtitle="We are finishing the authentication request."><CallbackHandler next={next} /></AuthCard></AuthShell>;
}

import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { LoginForm } from "@/components/auth/login-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { safeRedirectPath } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in", description: "Sign in to host games and manage your RoomRoast quizzes." };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  const params = await searchParams;
  return (
    <AuthShell>
      <AuthCard eyebrow="Account access" title="Welcome back." subtitle="Sign in to host a game, keep building quizzes, and review your saved results.">
        <LoginForm next={safeRedirectPath(params.next)} resetComplete={params.reset === "1"} />
      </AuthCard>
    </AuthShell>
  );
}

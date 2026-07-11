import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { LoginForm } from "@/components/auth/login-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { safeRedirectPath } from "@/lib/auth";

export const metadata: Metadata = { title: "Login · RoomRoast", description: "Sign into your RoomRoast arena." };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  const params = await searchParams;
  return (
    <AuthShell>
      <AuthCard eyebrow="Arena access" title="Welcome back, roaster." subtitle="Jump back into live quizzes, quick answers, and friendly fire.">
        <LoginForm next={safeRedirectPath(params.next)} resetComplete={params.reset === "1"} />
      </AuthCard>
    </AuthShell>
  );
}

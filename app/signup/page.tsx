import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";

export const metadata: Metadata = { title: "Sign up · RoomRoast", description: "Create your RoomRoast profile." };

export default function SignupPage() {
  return (
    <AuthShell>
      <AuthCard eyebrow="Player pass" title="Create your RoomRoast account." subtitle="Build quizzes, host rooms, and save your best chaos." size="wide">
        <SignupForm />
      </AuthCard>
    </AuthShell>
  );
}

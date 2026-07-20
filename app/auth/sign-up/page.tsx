import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";

export const metadata: Metadata = { title: "Create account", description: "Create a RoomRoast account for hosting and quiz creation." };

export default function SignupPage() {
  return <AuthShell><AuthCard eyebrow="Create account" title="Bring your own rivalry." subtitle="Create an account to build quizzes, host rooms, and return to saved results." size="wide"><SignupForm /></AuthCard></AuthShell>;
}

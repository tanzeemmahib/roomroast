import Link from "next/link";
import type { ReactNode } from "react";
import { AuthBackground } from "@/components/auth/auth-background";
import { AuthOrbitVisual } from "@/components/auth/auth-orbit-visual";
import { Icons } from "@/components/ui/icons";

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="auth-shell">
      <a className="sr-only focus:not-sr-only auth-skip" href="#auth-form">Skip to account form</a>
      <AuthBackground />
      <Link href="/" className="auth-home-link"><Icons.ArrowLeft size={17} /> Lobby</Link>
      <div className="auth-layout">
        <AuthOrbitVisual />
        <section className="auth-form-panel" id="auth-form">{children}</section>
      </div>
    </main>
  );
}

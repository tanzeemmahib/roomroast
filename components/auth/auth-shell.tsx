import Link from "next/link";
import type { ReactNode } from "react";
import { AuthBackground } from "@/components/auth/auth-background";
import { AuthOrbitVisual } from "@/components/auth/auth-orbit-visual";
import { Icons } from "@/components/ui/icons";
import styles from "./auth.module.css";

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className={styles.shell}>
      <a className={styles.skipLink} href="#auth-form">Skip to account form</a>
      <AuthBackground />
      <Link href="/" className={styles.homeLink}><Icons.ArrowLeft size={17} /> Home</Link>
      <div className={styles.layout}>
        <AuthOrbitVisual />
        <section className={styles.formPanel} id="auth-form" aria-label="Account access">{children}</section>
      </div>
    </main>
  );
}

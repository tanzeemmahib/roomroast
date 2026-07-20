"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { PageShell } from "@/components/page-shell";
import { Icons } from "@/components/ui/icons";
import styles from "./account.module.css";

const accountLinks = [
  { href: "/dashboard", label: "Dashboard", icon: Icons.Home, matches: ["/dashboard", "/account"] },
  { href: "/profile", label: "Profile", icon: Icons.User, matches: ["/profile"] },
  { href: "/leaderboard", label: "Results", icon: Icons.Trophy, matches: ["/leaderboard"] },
  { href: "/settings", label: "Settings", icon: Icons.Sliders, matches: ["/settings"] },
] as const;

export function AccountShell({ children, wide = true }: { children: ReactNode; wide?: boolean }) {
  const pathname = usePathname();

  return (
    <PageShell wide={wide}>
      <nav className={styles.sectionNav} aria-label="Account sections">
        {accountLinks.map(({ href, label, icon: Icon, matches }) => {
          const active = matches.some((match) => pathname === match);
          return <Link key={href} href={href} className={active ? styles.activeNav : undefined} aria-current={active ? "page" : undefined}><Icon size={17} />{label}</Link>;
        })}
      </nav>
      {children}
    </PageShell>
  );
}

export function AccountLoading({ label = "Loading account" }: { label?: string }) {
  return (
    <AccountShell>
      <div className={styles.loading} role="status" aria-label={label}>
        <span className="sr-only">{label}</span>
        <div className={styles.loadingHeader} aria-hidden="true" />
        <div className={styles.loadingCard} aria-hidden="true" />
        <div className={styles.loadingRow} aria-hidden="true" />
      </div>
    </AccountShell>
  );
}

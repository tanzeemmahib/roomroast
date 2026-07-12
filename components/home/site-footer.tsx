import Link from "next/link";
import { LogoArt } from "@/components/ui/logo-art";
import styles from "./site-footer.module.css";

const productLinks = [
  ["Quiz Sets", "/quizzes"],
  ["Host", "/host"],
  ["Join", "/join"],
  ["Modes", "/modes"],
  ["Leaderboard", "/leaderboard"],
] as const;

export function SiteFooter() {
  return (
    <footer className={styles.footer} aria-label="RoomRoast footer">
      <div className={styles.inner}>
        <div className={styles.brand}>
          <Link href="/" aria-label="RoomRoast home"><LogoArt className={styles.logo} /></Link>
          <p>Fast social games with friendly fire built in.</p>
        </div>
        <nav className={styles.links} aria-label="Footer navigation">
          {productLinks.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}
        </nav>
        <nav className={styles.account} aria-label="Account navigation">
          <Link href="/login">Login</Link>
          <Link href="/account">Account</Link>
        </nav>
        <div className={styles.meta}>
          <small>© 2026 RoomRoast. All rights reserved.</small>
          <span><i /> Friendly fire systems online</span>
        </div>
      </div>
    </footer>
  );
}

import type { ReactNode } from "react";
import { RoomRoastLogo } from "@/components/brand/roomroast-logo";
import styles from "./auth.module.css";

export function AuthCard({ eyebrow, title, subtitle, children, footer, size = "default" }: { eyebrow: string; title: string; subtitle: string; children: ReactNode; footer?: ReactNode; size?: "default" | "wide" }) {
  return (
    <article className={`${styles.card} ${size === "wide" ? styles.cardWide : ""}`}>
      <RoomRoastLogo className={styles.cardLogo} alt="RoomRoast" preload />
      <header className={styles.cardHeader}>
        <span className={styles.eyebrow}>{eyebrow}</span>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </header>
      {children}
      {footer && <footer>{footer}</footer>}
    </article>
  );
}

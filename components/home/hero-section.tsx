"use client";

import Link from "next/link";
import { HOME_CTA_ROUTES } from "@/lib/home-contract";
import { HeroVisual } from "@/components/home/hero-visual";
import { Icons } from "@/components/ui/icons";
import styles from "@/components/home/hero.module.css";

const trustSignals = ["No downloads", "One room code", "School-safe roasts"] as const;

export function HeroSection() {
  return (
    <section className={styles.heroSection} aria-labelledby="roomroast-hero-title">
      <div className={styles.heroCopy}>
        <span className={styles.eyebrow}>
          <span className={styles.liveDot} aria-hidden="true" />
          Party quiz arena
        </span>

        <h1 id="roomroast-hero-title" className={styles.heroTitle}>
          <span className={styles.titleLine}>QUIZ HARD.</span>
          <span className={styles.titleLine}><span className={styles.roastWord}>ROAST</span> SMART.</span>
        </h1>

        <p className={styles.heroDescription}>
          Pick a quiz. Invite the room. Let the scoreboard get personal—with school-safe roasts built in.
        </p>

        <div className={styles.heroActions}>
          <Link href={HOME_CTA_ROUTES.host} className={`${styles.heroButton} ${styles.primaryButton}`}>
            <Icons.Flame size={19} />
            Host a game
            <Icons.ArrowRight size={18} className={styles.buttonArrow} />
          </Link>
          <Link href={HOME_CTA_ROUTES.join} className={`${styles.heroButton} ${styles.secondaryButton}`}>
            <Icons.Scan size={19} />
            Join with code
          </Link>
        </div>

        <Link href={`${HOME_CTA_ROUTES.join}?code=RR-482`} className={styles.demoCode} aria-label="Try demo room code RR-482">
          <span>Try demo code</span>
          <b>RR-482</b>
          <Icons.ArrowRight size={14} />
        </Link>

        <div className={styles.trustRow} aria-label="RoomRoast highlights">
          {trustSignals.map((signal) => (
            <span key={signal}>
              <Icons.Check size={14} />
              {signal}
            </span>
          ))}
        </div>
      </div>

      <HeroVisual />
    </section>
  );
}

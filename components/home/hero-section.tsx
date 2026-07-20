import Link from "next/link";
import { HOME_CTA_ROUTES } from "@/lib/home-contract";
import { HeroVisual } from "@/components/home/hero-visual";
import { Icons } from "@/components/ui/icons";
import styles from "@/components/home/hero.module.css";

const trustSignals = ["No downloads", "One room code", "Roast Guard included"] as const;

export function HeroSection() {
  return (
    <section className={styles.heroSection} aria-labelledby="roomroast-hero-title">
      <div className={styles.heroCopy}>
        <span className={styles.eyebrow}>
          <span className={styles.liveDot} aria-hidden="true" />
          Live quizzes. Loud reactions. Real rivalries.
        </span>

        <h1 id="roomroast-hero-title" className={styles.heroTitle}>
          <span>Turn any room</span>
          <span>into a <em>rivalry.</em></span>
        </h1>

        <p className={styles.heroDescription}>
          Host a live quiz, bring everyone in from their phones, and watch fast answers turn into reactions, score swings, and friendly chaos.
        </p>

        <div className={styles.heroActions}>
          <Link href={HOME_CTA_ROUTES.host} className={`${styles.heroButton} ${styles.primaryButton}`}>
            <Icons.Flame size={19} />
            Host a game
            <Icons.ArrowRight size={18} aria-hidden="true" />
          </Link>
          <Link href={HOME_CTA_ROUTES.join} className={`${styles.heroButton} ${styles.secondaryButton}`}>
            <Icons.Scan size={19} />
            Enter room code
          </Link>
        </div>

        <Link href="/modes" className={styles.tertiaryLink}>
          Explore game modes <Icons.ArrowRight size={15} />
        </Link>

        <div className={styles.trustRow} aria-label="RoomRoast product highlights">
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

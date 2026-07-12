import Link from "next/link";
import { Icons } from "@/components/ui/icons";
import { HOME_CTA_ROUTES } from "@/lib/home-contract";
import { HeroVisual } from "./hero-visual";
import styles from "./homepage.module.css";

export function HeroSection() {
  return (
    <section className={styles.hero} aria-labelledby="roomroast-hero-title">
      <div className={styles.heroCopy}>
        <span className={styles.eyebrow}><Icons.Sparkles size={14} /> The social game with bite</span>
        <h1 id="roomroast-hero-title">Know your friends.<br /><em>Roast them better.</em></h1>
        <p>
          RoomRoast turns your group chat into a live party game of quick questions,
          anonymous answers, voting, and beautifully timed friendly fire.
        </p>
        <div className={styles.buttonRow}>
          <Link className={`${styles.button} ${styles.buttonPrimary}`} href={HOME_CTA_ROUTES.host}>
            Host a game <Icons.ArrowRight size={18} />
          </Link>
          <Link className={`${styles.button} ${styles.buttonSecondary}`} href={HOME_CTA_ROUTES.join}>
            Join with a code
          </Link>
        </div>
        <div className={styles.heroNote}>
          <span><Icons.Check size={14} /> Browser-based</span>
          <span><Icons.Check size={14} /> No download</span>
          <span><Icons.Check size={14} /> Built for groups</span>
        </div>
      </div>
      <HeroVisual />
    </section>
  );
}

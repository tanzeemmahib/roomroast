import type { Metadata } from "next";
import { MascotReaction } from "@/components/reactions/mascot-reaction";
import { ModesBoard } from "@/components/modes/modes-board";
import { PageShell } from "@/components/page-shell";
import styles from "./modes.module.css";

export const metadata: Metadata = {
  title: "Game modes",
  description: "Compare the RoomRoast modes that are ready now, in scoring beta, or still in the lab.",
};

export default function ModesPage() {
  return (
    <PageShell wide>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}>Mode select · capability map</span>
          <h1>
            Pick the rules.
            <span>Own the room.</span>
          </h1>
          <p>
            Every mode uses the same reliable room and scoring foundation. The labels below show what is fully playable today, what is a scoring beta, and what is still a mechanics preview.
          </p>
          <dl className={styles.readinessSummary} aria-label="Mode readiness summary">
            <div>
              <dt>Core loops</dt>
              <dd>3 ready</dd>
            </div>
            <div>
              <dt>Scoring betas</dt>
              <dd>3 playable</dd>
            </div>
            <div>
              <dt>Lab previews</dt>
              <dd>3 partial</dd>
            </div>
          </dl>
        </div>
        <div className={styles.heroArt} aria-hidden="true">
          <span className={styles.artGlow} />
          <span className={styles.artLabel}>Choose wisely</span>
          <MascotReaction reaction="celebration" decorative className={styles.reaction} sizes="240px" />
        </div>
      </header>
      <ModesBoard />
    </PageShell>
  );
}

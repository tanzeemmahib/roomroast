import Image from "next/image";
import { Icons } from "@/components/ui/icons";
import { HERO_PREVIEW_CARD_IDS } from "@/lib/home-contract";
import styles from "./homepage.module.css";

export { HERO_PREVIEW_CARD_IDS } from "@/lib/home-contract";

const gameModes = [
  {
    id: HERO_PREVIEW_CARD_IDS[0],
    title: "Quiz Hard",
    label: "Fast questions",
    detail: "Race the clock and climb the room.",
    Icon: Icons.Zap,
  },
  {
    id: HERO_PREVIEW_CARD_IDS[1],
    title: "Roast Smart",
    label: "Personal prompts",
    detail: "Friendly fire, tuned to your group.",
    Icon: Icons.Brain,
  },
  {
    id: HERO_PREVIEW_CARD_IDS[2],
    title: "Wild Mode",
    label: "Zero chill",
    detail: "Anonymous answers. Loud reveals.",
    Icon: Icons.Flame,
  },
] as const;

export const HERO_PREVIEW_CARDS = gameModes;

export function HeroVisual() {
  return (
    <div className={styles.heroVisual} aria-label="RoomRoast game modes and jester mascot">
      <div className={styles.modeStack}>
        {gameModes.map(({ id, title, label, detail, Icon }, index) => (
          <article className={styles.modeCard} key={id}>
            <span className={styles.modeIcon} aria-hidden="true"><Icon size={20} /></span>
            <div>
              <span className={styles.cardLabel}>{label}</span>
              <h2>{title}</h2>
              <p>{detail}</p>
            </div>
            <span className={styles.modeIndex} aria-hidden="true">0{index + 1}</span>
          </article>
        ))}
      </div>

      <div className={styles.mascotWrap} aria-hidden="true">
        <span className={styles.mascotAccent} />
        <Image
          src="/roomroast-jester-mascot-clean.png"
          alt=""
          width={1024}
          height={1024}
          preload
          sizes="(max-width: 720px) 260px, (max-width: 1100px) 340px, 390px"
          className={styles.mascot}
        />
      </div>
    </div>
  );
}

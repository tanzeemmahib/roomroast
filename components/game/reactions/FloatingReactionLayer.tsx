import Image from "next/image";
import { REACTION_BY_ID } from "@/lib/reactions/reaction-config";
import type { DisplayedReaction } from "@/lib/reactions/reaction-types";
import styles from "./reactions.module.css";

export function FloatingReactionLayer({ reactions }: { reactions: DisplayedReaction[] }) {
  return (
    <div className={styles.overlay} aria-live="polite" aria-atomic="false">
      {reactions.map((reaction) => {
        const config = REACTION_BY_ID[reaction.reactionId];
        return (
          <div key={reaction.eventId} className={`${styles.floating} ${styles[`slot${reaction.slot}`]}`}>
            <Image src={config.imagePath} alt="" width={1254} height={1254} sizes="76px" />
            <span>{reaction.senderDisplayName} reacted</span>
          </div>
        );
      })}
    </div>
  );
}

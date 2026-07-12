"use client";

import Image from "next/image";
import { REACTION_BY_ID } from "@/lib/reactions/reaction-config";
import styles from "./reactions.module.css";

export function ReactionButton({
  disabled,
  coolingDown,
  open,
  onClick,
}: {
  disabled: boolean;
  coolingDown: boolean;
  open: boolean;
  onClick: () => void;
}) {
  const icon = REACTION_BY_ID.grin;
  return (
    <button
      type="button"
      className={styles.trigger}
      aria-label="Open reactions"
      aria-expanded={open}
      aria-controls="game-reaction-picker"
      disabled={disabled}
      onClick={onClick}
    >
      <Image src={icon.imagePath} alt="" width={1254} height={1254} sizes="32px" />
      <span>React</span>
      {coolingDown ? <i className={styles.cooldown} aria-hidden="true" /> : null}
      {coolingDown ? <span className="sr-only">Reaction cooldown active</span> : null}
    </button>
  );
}

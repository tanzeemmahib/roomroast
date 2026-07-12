"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { REACTIONS } from "@/lib/reactions/reaction-config";
import type { ReactionId } from "@/lib/reactions/reaction-types";
import styles from "./reactions.module.css";

export function ReactionPicker({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (reactionId: ReactionId) => void;
}) {
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    pickerRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!pickerRef.current?.parentElement?.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      id="game-reaction-picker"
      ref={pickerRef}
      className={styles.picker}
      role="dialog"
      aria-label="Choose a mascot reaction"
    >
      <p>Choose a reaction</p>
      <div className={styles.grid}>
        {REACTIONS.map((reaction) => (
          <button
            key={reaction.id}
            type="button"
            aria-label={`Send ${reaction.label} reaction`}
            title={reaction.label}
            onClick={() => onSelect(reaction.id)}
          >
            <Image
              src={reaction.imagePath}
              alt={reaction.alt}
              width={1254}
              height={1254}
              sizes="64px"
            />
            <span>{reaction.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

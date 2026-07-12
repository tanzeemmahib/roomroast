"use client";

import { useCallback, useRef, useState } from "react";
import type { ReactionId } from "@/lib/reactions/reaction-types";
import { ReactionButton } from "./ReactionButton";
import { ReactionPicker } from "./ReactionPicker";
import styles from "./reactions.module.css";

export function ReactionControls({
  available,
  coolingDown,
  sendReaction,
}: {
  available: boolean;
  coolingDown: boolean;
  sendReaction: (reactionId: ReactionId) => boolean;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, []);

  const pickerOpen = open && available && !coolingDown;

  const select = (reactionId: ReactionId) => {
    sendReaction(reactionId);
    close();
  };

  return (
    <div ref={triggerRef} className={styles.controls}>
      <ReactionButton
        disabled={!available || coolingDown}
        coolingDown={coolingDown}
        open={pickerOpen}
        onClick={() => setOpen((current) => !current)}
      />
      <ReactionPicker open={pickerOpen} onClose={close} onSelect={select} />
    </div>
  );
}

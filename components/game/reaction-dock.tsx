"use client";

import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";
import { MascotReaction } from "@/components/reactions/mascot-reaction";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { getMascotReactionForGameReaction } from "@/lib/brand/reactions";
import { createReactionEvent, REACTIONS, type ReactionEvent, type ReactionId } from "@/lib/game/reactions";
import styles from "./reaction-dock.module.css";

type FloatingReaction = ReactionEvent & {
  x: string;
  drift: string;
  rot: string;
};

type ReactionDockProps = {
  className?: string;
  playerName?: string;
  compact?: boolean;
  initialCounts?: Partial<Record<ReactionId, number>>;
  onReaction?: (reaction: ReactionEvent) => void;
};

function reactionPosition(sequence: number) {
  return {
    x: `${14 + ((sequence * 19) % 72)}%`,
    drift: `${(sequence * 23) % 58 - 29}px`,
    rot: `${(sequence * 31) % 42 - 21}deg`,
  };
}

function ReactionVisual({ reactionId, emoji, className }: { reactionId: ReactionId; emoji: string; className: string }) {
  const mascot = getMascotReactionForGameReaction(reactionId);
  if (mascot) {
    return <MascotReaction reaction={mascot.id} decorative className={className} sizes="56px" />;
  }
  return <span className={`${styles.fallback} ${className}`} aria-hidden="true">{emoji}</span>;
}

export function FloatingReactionLayer({ reactions }: { reactions: FloatingReaction[] }) {
  return (
    <div className={styles.floatingLayer} aria-hidden="true">
      {reactions.map((reaction) => (
        <span
          key={reaction.id}
          className={styles.floating}
          style={{ "--rx": reaction.x, "--drift": reaction.drift, "--rot": reaction.rot } as CSSProperties}
        >
          <ReactionVisual reactionId={reaction.reactionId} emoji={reaction.emoji} className={styles.floatingVisual} />
        </span>
      ))}
    </div>
  );
}

export function ReactionButton({
  id,
  emoji,
  label,
  count,
  pulse,
  onPress,
  compact,
}: {
  id: ReactionId;
  emoji: string;
  label: string;
  count: number;
  pulse: number;
  onPress: (id: ReactionId) => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      className={`${styles.button} ${compact ? styles.compactButton : ""}`}
      onClick={() => onPress(id)}
      aria-label={`Send ${label} reaction. ${count} sent.`}
      title={label}
    >
      <span key={`visual-${id}-${pulse}`} className={styles.visualWrap} aria-hidden="true">
        <ReactionVisual reactionId={id} emoji={emoji} className={styles.visual} />
      </span>
      {!compact && (
        <span key={`count-${id}-${pulse}`} className={styles.count} aria-hidden="true">
          <AnimatedNumber value={count} duration={150} />
        </span>
      )}
      <span className={styles.tooltip} role="tooltip">{label}</span>
    </button>
  );
}

export function ReactionDock({ className = "", playerName, compact = false, initialCounts, onReaction }: ReactionDockProps) {
  const sequence = useRef(0);
  const removalTimers = useRef<Set<number>>(new Set());
  const [counts, setCounts] = useState<Record<ReactionId, number>>(() =>
    Object.fromEntries(REACTIONS.map((reaction, index) => [reaction.id, initialCounts?.[reaction.id] ?? 3 + index])) as Record<ReactionId, number>,
  );
  const [pulses, setPulses] = useState<Partial<Record<ReactionId, number>>>({});
  const [floating, setFloating] = useState<FloatingReaction[]>([]);

  useEffect(() => () => {
    removalTimers.current.forEach((timer) => window.clearTimeout(timer));
    removalTimers.current.clear();
  }, []);

  function sendReaction(reactionId: ReactionId) {
    const nextSequence = sequence.current + 1;
    sequence.current = nextSequence;
    const event = createReactionEvent({ reactionId, sequence: nextSequence, playerName });
    const position = reactionPosition(nextSequence);
    setCounts((current) => ({ ...current, [reactionId]: current[reactionId] + 1 }));
    setPulses((current) => ({ ...current, [reactionId]: (current[reactionId] ?? 0) + 1 }));
    setFloating((current) => [...current, { ...event, ...position }].slice(-20));
    onReaction?.(event);
    const timer = window.setTimeout(() => {
      setFloating((current) => current.filter((reaction) => reaction.id !== event.id));
      removalTimers.current.delete(timer);
    }, 760);
    removalTimers.current.add(timer);
  }

  return (
    <div className={`${styles.dock} ${compact ? styles.compactDock : ""} ${className}`} role="toolbar" aria-label="Send a room reaction">
      <span className={styles.dockLabel}>React</span>
      <div className={styles.scroller}>
        {REACTIONS.slice(0, compact ? 6 : 10).map((reaction) => (
          <ReactionButton
            key={reaction.id}
            id={reaction.id}
            emoji={reaction.emoji}
            label={reaction.label}
            count={counts[reaction.id]}
            pulse={pulses[reaction.id] ?? 0}
            compact={compact}
            onPress={sendReaction}
          />
        ))}
      </div>
      <FloatingReactionLayer reactions={floating} />
    </div>
  );
}

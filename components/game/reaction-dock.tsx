"use client";

import type { CSSProperties } from "react";
import { useRef, useState } from "react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { createReactionEvent, REACTIONS, type ReactionEvent, type ReactionId } from "@/lib/game/reactions";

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

export function FloatingReactionLayer({ reactions }: { reactions: FloatingReaction[] }) {
  return (
    <>
      {reactions.map((reaction) => (
        <span
          key={reaction.id}
          className="floating-reaction"
          style={{ "--rx": reaction.x, "--drift": reaction.drift, "--rot": reaction.rot } as CSSProperties}
          aria-hidden="true"
        >
          {reaction.emoji}
        </span>
      ))}
    </>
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
    <button type="button" className="reaction-button" onClick={() => onPress(id)} aria-label={`Send ${label} reaction`}>
      <span key={`emoji-${id}-${pulse}`} className="reaction-emoji is-popping" aria-hidden="true">
        {emoji}
      </span>
      {!compact && (
        <span key={`count-${id}-${pulse}`} className="reaction-count is-popping">
          <AnimatedNumber value={count} duration={150} />
        </span>
      )}
    </button>
  );
}

export function ReactionDock({ className = "", playerName, compact = false, initialCounts, onReaction }: ReactionDockProps) {
  const sequence = useRef(0);
  const [counts, setCounts] = useState<Record<ReactionId, number>>(() =>
    Object.fromEntries(REACTIONS.map((reaction, index) => [reaction.id, initialCounts?.[reaction.id] ?? 3 + index])) as Record<ReactionId, number>,
  );
  const [pulses, setPulses] = useState<Partial<Record<ReactionId, number>>>({});
  const [floating, setFloating] = useState<FloatingReaction[]>([]);

  function sendReaction(reactionId: ReactionId) {
    const nextSequence = sequence.current + 1;
    sequence.current = nextSequence;
    const event = createReactionEvent({ reactionId, sequence: nextSequence, playerName });
    const position = reactionPosition(nextSequence);
    setCounts((current) => ({ ...current, [reactionId]: current[reactionId] + 1 }));
    setPulses((current) => ({ ...current, [reactionId]: (current[reactionId] ?? 0) + 1 }));
    setFloating((current) => [...current, { ...event, ...position }].slice(-20));
    onReaction?.(event);
    window.setTimeout(() => {
      setFloating((current) => current.filter((reaction) => reaction.id !== event.id));
    }, 760);
  }

  return (
    <div className={`reaction-dock-preview ${className}`} aria-label="Reaction dock">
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
      <FloatingReactionLayer reactions={floating} />
    </div>
  );
}

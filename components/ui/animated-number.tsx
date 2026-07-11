"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type AnimatedNumberProps = {
  value: number;
  className?: string;
  duration?: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  compact?: boolean;
  animateOnMount?: boolean;
  ariaLabel?: string;
};

function easeOutCubic(value: number) {
  return 1 - Math.pow(1 - value, 3);
}

function formatNumber(value: number, decimals: number, compact: boolean) {
  return new Intl.NumberFormat("en-US", {
    notation: compact ? "compact" : "standard",
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals,
  }).format(value);
}

export function AnimatedNumber({
  value,
  className = "",
  duration = 420,
  prefix = "",
  suffix = "",
  decimals = 0,
  compact = false,
  animateOnMount = true,
  ariaLabel,
}: AnimatedNumberProps) {
  const [displayValue, setDisplayValue] = useState(() => (animateOnMount ? 0 : value));
  const [rollKey, setRollKey] = useState(0);
  const previousValue = useRef(displayValue);

  useEffect(() => {
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const from = previousValue.current;
    const to = Number.isFinite(value) ? value : 0;

    if (prefersReduced || duration <= 0 || from === to) {
      previousValue.current = to;
      setDisplayValue(to);
      setRollKey((key) => key + 1);
      return;
    }

    let frame = 0;
    let start: number | null = null;
    setRollKey((key) => key + 1);

    const tick = (time: number) => {
      if (start === null) start = time;
      const progress = Math.min((time - start) / duration, 1);
      const next = from + (to - from) * easeOutCubic(progress);
      setDisplayValue(next);
      if (progress < 1) {
        frame = window.requestAnimationFrame(tick);
      } else {
        previousValue.current = to;
        setDisplayValue(to);
      }
    };

    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [duration, value]);

  const formatted = useMemo(
    () => `${prefix}${formatNumber(displayValue, decimals, compact)}${suffix}`,
    [compact, decimals, displayValue, prefix, suffix],
  );

  return (
    <span className={`animated-number ${className}`} aria-label={ariaLabel ?? formatted}>
      {Array.from(formatted).map((char, index) => (
        <span
          key={`${rollKey}-${index}-${char}`}
          className={/\d/.test(char) ? "animated-number-digit" : "animated-number-char"}
          aria-hidden="true"
        >
          {char}
        </span>
      ))}
    </span>
  );
}

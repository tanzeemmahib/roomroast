"use client";

import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Icons } from "@/components/ui/icons";
import styles from "./loading-screen.module.css";

export const WARM_UP_FACTS = [
  "Jupiter has the shortest day of any planet.",
  "Octopuses have three hearts.",
  "Honey can remain edible for an extremely long time.",
  "One room code gets the whole group in.",
  "Rapid Fire rewards the fastest locked answer.",
] as const;

export const IGNITION_STATUS_ROWS = [
  { label: "Quiz packs loaded", Icon: Icons.Library },
  { label: "Room connection ready", Icon: Icons.Wifi },
  { label: "Roast Guard online", Icon: Icons.Shield },
] as const;

export function LoadingScreen({
  completed,
  fact,
  exiting,
  onVisualReady,
}: {
  completed: readonly boolean[];
  fact: string;
  exiting: boolean;
  onVisualReady: () => void;
}) {
  const reducedMotion = Boolean(useReducedMotion());
  const completeCount = completed.filter(Boolean).length;
  const statusLabel = exiting
    ? "Room ready"
    : IGNITION_STATUS_ROWS[Math.min(completeCount, IGNITION_STATUS_ROWS.length - 1)]?.label ?? "Igniting the room";

  return (
    <motion.div
      className={styles.screen}
      role="status"
      aria-live="polite"
      aria-label={statusLabel}
      initial={false}
      animate={{ opacity: 1 }}
    >
      <div className={styles.grid} aria-hidden="true" />
      <div className={styles.light} aria-hidden="true" />

      <motion.section
        className={styles.stage}
        aria-label="Room ignition sequence"
        animate={exiting && !reducedMotion ? { opacity: .78, scale: .985, y: -4 } : { opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: reducedMotion ? .01 : .24, ease: [0.22, 1, 0.36, 1] }}
      >
        <header className={styles.ignitionHeader}>
          <motion.span
            className={styles.ignitionMark}
            initial={false}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ duration: reducedMotion ? 0 : .36, ease: [0.22, 1, 0.36, 1] }}
            aria-hidden="true"
          >
            <Icons.Flame size={25} />
            {!reducedMotion && <i />}
          </motion.span>
          <span><small>ROOM IGNITION</small><strong>IGNITING THE ROOM</strong></span>
          <b>{String(completeCount).padStart(2, "0")} / 03</b>
        </header>

        <div className={styles.statusModule} aria-label={`${completeCount} of 3 ignition checks complete`}>
          {IGNITION_STATUS_ROWS.map(({ label, Icon }, index) => {
            const ready = Boolean(completed[index]);
            return (
              <motion.div
                key={label}
                className={ready ? styles.statusRowReady : styles.statusRow}
                initial={false}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: reducedMotion ? 0 : .24, delay: reducedMotion ? 0 : .2 + index * .055 }}
              >
                <Icon size={17} />
                <span>{label}</span>
                <i aria-hidden="true" />
                <AnimatePresence initial={false}>
                  {ready && (
                    <motion.b
                      initial={reducedMotion ? false : { opacity: 0, scale: .7 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ type: "spring", stiffness: 420, damping: 28 }}
                    >
                      <Icons.Check size={15} />
                      <span className="sr-only">Complete</span>
                    </motion.b>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>

        <AnimatePresence>
          {completed[0] && (
            <motion.div className={styles.brandReveal} initial={reducedMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reducedMotion ? 0 : .18 }}>
              <motion.div
                className={styles.logoMask}
                initial={reducedMotion ? false : { clipPath: "inset(0 100% 0 0)" }}
                animate={{ clipPath: "inset(0 0% 0 0)" }}
                transition={{ duration: reducedMotion ? 0 : .42, ease: [0.22, 1, 0.36, 1] }}
              >
                <Image
                  src="/roomroast-logo-v2.png"
                  alt="RoomRoast"
                  width={1672}
                  height={941}
                  preload
                  sizes="(max-width: 520px) 230px, 310px"
                  onLoad={onVisualReady}
                />
                {!reducedMotion && <span className={styles.logoSweep} aria-hidden="true" />}
              </motion.div>
              <motion.div className={styles.fact} initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reducedMotion ? 0 : .28, delay: reducedMotion ? 0 : .18 }}>
                <small>WARM-UP FACT</small>
                <p>{fact}</p>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {!reducedMotion && completed[1] && (
          <motion.div
            className={styles.mascotPeek}
            initial={{ opacity: 0, x: 18, rotate: 2 }}
            animate={{ opacity: 1, x: 0, rotate: 0 }}
            transition={{ duration: .36, delay: .64, ease: [0.22, 1, 0.36, 1] }}
            aria-hidden="true"
          >
            <Image src="/roomroast-jester-mascot-clean.png" alt="" width={1024} height={1024} sizes="150px" />
          </motion.div>
        )}
      </motion.section>

      <AnimatePresence>
        {exiting && <motion.span className={styles.exitSweep} initial={{ x: "-115%", opacity: 0 }} animate={{ x: "115%", opacity: [0, 1, 0] }} transition={{ duration: reducedMotion ? .01 : .34, ease: "easeInOut" }} aria-hidden="true" />}
      </AnimatePresence>
    </motion.div>
  );
}

"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { Icons } from "@/components/ui/icons";
import { LogoArt } from "@/components/ui/logo-art";
import styles from "./auth-warmup-panel.module.css";

const warmupFacts = [
  {
    id: "octopus",
    label: "WARM-UP FACT",
    fact: "Octopuses have three hearts.",
    detail: "Two move blood through the gills. One handles the rest. Overachievers, honestly.",
    ticker: "Did you know? Their blood is blue, too.",
  },
  {
    id: "jupiter",
    label: "QUICK TRIVIA",
    fact: "Jupiter has the shortest day.",
    detail: "The planet completes a rotation in roughly ten hours. That is a very committed spin cycle.",
    ticker: "Question 5/8 is already warmed up.",
  },
  {
    id: "honey",
    label: "ODDLY USEFUL",
    fact: "Honey can stay edible for ages.",
    detail: "Its low moisture and natural acidity make it extremely difficult for microbes to spoil the party.",
    ticker: "Ancient snack. Still undefeated.",
  },
  {
    id: "room-code",
    label: "ROOM TIP",
    fact: "One code. Whole room.",
    detail: "Friends join from the browser, lock answers, and land on the same live scoreboard.",
    ticker: "No download. No complicated invite chain.",
  },
  {
    id: "roast-guard",
    label: "ROAST GUARD",
    fact: "School-safe chaos is built in.",
    detail: "Roast Guard keeps the banter away from protected traits and serious personal topics.",
    ticker: "Friendly fire, with actual guardrails.",
  },
  {
    id: "rapid-fire",
    label: "MODE TIP",
    fact: "Rapid Fire rewards quick locks.",
    detail: "Shorter timers and heavier speed bonuses turn every answer into a clean reflex check.",
    ticker: "Fast matters. Correct still matters more.",
  },
] as const;

const warmupSteps = ["Pick a quiz", "Invite the room", "Answer fast", "Get roasted"] as const;

export function AuthWarmupPanel() {
  const reducedMotion = Boolean(useReducedMotion());
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const fact = warmupFacts[activeIndex];
  const activeStep = activeIndex % warmupSteps.length;

  useEffect(() => {
    if (paused || reducedMotion) return;
    const timer = window.setInterval(() => {
      setActiveIndex((index) => (index + 1) % warmupFacts.length);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [paused, reducedMotion]);

  const motionTransition = useMemo(
    () => reducedMotion ? { duration: 0.01 } : { type: "spring" as const, stiffness: 230, damping: 26, mass: 0.8 },
    [reducedMotion],
  );

  return (
    <section
      className={`${styles.panel} auth-visual`}
      aria-labelledby="warmup-title"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
      }}
    >
      <div className={styles.ambient} aria-hidden="true"><i /><i /><i /></div>

      <header className={styles.brandRow}>
        <LogoArt />
        <span>PRE-GAME DESK</span>
      </header>

      <div className={styles.intro}>
        <span className={styles.eyebrow}><i /> The room is warming up</span>
        <h2 id="warmup-title">TRIVIA FIRST.<br /><em>BRAGGING RIGHTS AFTER.</em></h2>
        <p>A quick pre-show while you get your player pass sorted.</p>
      </div>

      <div className={styles.composition}>
        <article className={styles.featured} aria-live="polite" aria-atomic="true">
          <div className={styles.featuredTopline}>
            <span>{fact.label}</span>
            <b>{String(activeIndex + 1).padStart(2, "0")} / {String(warmupFacts.length).padStart(2, "0")}</b>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={fact.id}
              className={styles.factCopy}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 22, y: 8 }}
              animate={{ opacity: 1, x: 0, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -16, y: -5 }}
              transition={motionTransition}
            >
              <h3>{fact.fact}</h3>
              <p>{fact.detail}</p>
            </motion.div>
          </AnimatePresence>
          <div className={styles.factControls} aria-label="Warm-up facts">
            {warmupFacts.map((item, index) => (
              <button
                key={item.id}
                type="button"
                className={index === activeIndex ? styles.factDotActive : styles.factDot}
                aria-label={`Show fact ${index + 1}: ${item.fact}`}
                aria-pressed={index === activeIndex}
                onClick={() => setActiveIndex(index)}
              ><i /></button>
            ))}
          </div>
          <div className={styles.ticker}>
            <span>Did you know?</span>
            <AnimatePresence mode="wait" initial={false}>
              <motion.strong key={fact.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reducedMotion ? 0.01 : 0.2 }}>
                {fact.ticker}
              </motion.strong>
            </AnimatePresence>
          </div>
        </article>

        <div className={styles.sideStack}>
          <article className={styles.liveRoom}>
            <div className={styles.cardLabel}><span><i /> LIVE ROOM</span><b>5 waiting</b></div>
            <strong>RR-482</strong>
            <div className={styles.avatarStack} aria-label="Nora, Theo, Mina, Kai, and you are waiting">
              {["N", "T", "M", "K", "Y"].map((initial) => <span key={initial}>{initial}</span>)}
            </div>
            <small>One code. Whole room.</small>
          </article>

          <article className={styles.quizSnippet}>
            <div className={styles.cardLabel}><span><Icons.Flame size={13} /> QUESTION 5/8</span><b>12 sec</b></div>
            <strong>Which planet has the shortest day?</strong>
            <div className={styles.lockedAnswer}><b>B</b><span>Jupiter</span><Icons.Lock size={13} /></div>
          </article>

          <article className={styles.guardNote}>
            <span><Icons.Shield size={18} /></span>
            <div><strong>Roast Guard is on.</strong><small>School-safe chaos, built in.</small></div>
            <Icons.Check size={16} />
          </article>
        </div>
      </div>

      <ol className={styles.sequence} aria-label="Room warm-up sequence">
        {warmupSteps.map((step, index) => (
          <li key={step} className={index <= activeStep ? styles.sequenceActive : undefined}>
            <span>{String(index + 1).padStart(2, "0")}</span>
            <strong>{step}</strong>
          </li>
        ))}
      </ol>
    </section>
  );
}

"use client";

import { motion, useReducedMotion } from "motion/react";

function LogoIntro() {
  return (
    <div className="logo-intro" aria-hidden="true">
      <div className="logo-intro-shadow" />
      <div className="logo-intro-wordmark">
        <span className="logo-intro-room">
          <span className="logo-intro-r">R</span>
          <span className="logo-intro-oom">oom</span>
        </span>
        <span className="logo-intro-roast">Roast</span>
      </div>
      <span className="logo-intro-reveal-streak" />
      <span className="logo-intro-fire-sweep" />
      <span className="logo-intro-edge-glow" />
      <span className="logo-intro-sparks">
        <i />
        <i />
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}

export function LoadingScreen({ progress, message }: { progress: number; message: string }) {
  const reducedMotion = Boolean(useReducedMotion());
  const boundedProgress = Math.max(0, Math.min(progress, 100));

  return (
    <motion.div
      className="loading-screen"
      role="status"
      aria-live="polite"
      aria-label={`${message}: ${Math.round(boundedProgress)} percent`}
      initial={false}
      animate={{ opacity: 1 }}
      transition={{ duration: reducedMotion ? 0.01 : 0.18, ease: "easeOut" }}
    >
      <div className="loading-aura" aria-hidden="true" />
      <motion.div
        className="loading-content"
        initial={false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: reducedMotion ? 0.01 : 0.24, ease: [0.16, 1, 0.3, 1] }}
      >
        <LogoIntro />
        <span className="sr-only">RoomRoast</span>
        <p className="loading-message">{message}...</p>
        <div
          className="loading-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(boundedProgress)}
        >
          <span style={{ width: `${boundedProgress}%` }} />
          <i style={{ left: `${boundedProgress}%` }} />
        </div>
      </motion.div>
    </motion.div>
  );
}

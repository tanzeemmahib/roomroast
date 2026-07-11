"use client";

import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

import { LoadingScreen } from "@/components/layout/loading-screen";
import {
  INTRO_EXIT_DELAY_MS,
  INTRO_MAX_DURATION_MS,
  INTRO_MIN_DURATION_MS,
  hasCompletedIntro,
  introProgressTarget,
  markIntroComplete,
  shouldFinishIntro,
} from "@/lib/loading";
import { ensureLandingDemoRoom } from "@/lib/storage";

const messages = ["Warming up the room", "Loading quiz packs", "Syncing players", "Lighting the roast"];

export function LoadingGate({ children }: { children: ReactNode }) {
  const [progress, setProgress] = useState(0);
  const [messageIndex, setMessageIndex] = useState(0);
  const [status, setStatus] = useState<"loading" | "done">("loading");
  const finishedRef = useRef(false);
  const reducedMotion = Boolean(useReducedMotion());

  useEffect(() => {
    ensureLandingDemoRoom();

    if (hasCompletedIntro(window.sessionStorage)) {
      const doneTimer = window.setTimeout(() => setStatus("done"), 0);
      return () => window.clearTimeout(doneTimer);
    }

    let frame = 0;
    let messageTimer = 0;
    let exitTimer = 0;
    let forceTimer = 0;
    let assetReady = document.readyState === "complete";
    let startTime: number | null = null;
    let currentProgress = 0;
    let warned = false;
    const minDuration = reducedMotion ? 80 : INTRO_MIN_DURATION_MS;
    const maxDuration = reducedMotion ? 300 : INTRO_MAX_DURATION_MS;

    const markReady = () => {
      assetReady = true;
    };

    const finish = () => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      window.clearTimeout(forceTimer);
      markIntroComplete(window.sessionStorage);
      setProgress(100);
      exitTimer = window.setTimeout(() => setStatus("done"), reducedMotion ? 0 : INTRO_EXIT_DELAY_MS);
    };

    const animate = (time: number) => {
      if (finishedRef.current) return;
      if (startTime === null) startTime = time;
      const elapsed = time - startTime;
      const shouldFinish = shouldFinishIntro({
        elapsedMs: elapsed,
        assetsReady: assetReady,
        minDurationMs: minDuration,
        maxDurationMs: maxDuration,
      });

      const target = shouldFinish ? 100 : introProgressTarget(elapsed, maxDuration);
      currentProgress = Math.max(currentProgress, currentProgress + (target - currentProgress) * 0.18);
      setProgress(currentProgress);

      if (shouldFinish) {
        finish();
        return;
      }

      frame = window.requestAnimationFrame(animate);
    };

    window.addEventListener("load", markReady, { once: true });
    messageTimer = window.setInterval(() => {
      setMessageIndex((index) => (index + 1) % messages.length);
    }, 420);
    forceTimer = window.setTimeout(() => {
      if (!assetReady && !warned) {
        warned = true;
        console.warn("RoomRoast intro exceeded its load budget; continuing into the app.");
      }
      finish();
    }, maxDuration);
    frame = window.requestAnimationFrame(animate);

    return () => {
      window.removeEventListener("load", markReady);
      window.cancelAnimationFrame(frame);
      window.clearInterval(messageTimer);
      window.clearTimeout(forceTimer);
      window.clearTimeout(exitTimer);
    };
  }, [reducedMotion]);

  return (
    <>
      <AnimatePresence mode="wait">
        {status === "loading" && (
          <motion.div
            key="loading"
            className="loading-gate"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.01 }}
            transition={{ duration: reducedMotion ? 0.01 : 0.28, ease: "easeInOut" }}
          >
            <LoadingScreen message={messages[messageIndex]} progress={progress} />
          </motion.div>
        )}
      </AnimatePresence>

      <div
        aria-hidden={status === "loading" ? true : undefined}
        style={{ display: "contents", visibility: status === "loading" ? "hidden" : "visible" }}
      >
        {children}
      </div>
    </>
  );
}

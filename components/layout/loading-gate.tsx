"use client";

import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useAuth } from "@/hooks/useAuth";
import { LoadingScreen, WARM_UP_FACTS } from "@/components/layout/loading-screen";
import styles from "./loading-screen.module.css";
import {
  INTRO_EXIT_DELAY_MS,
  INTRO_HARD_TIMEOUT_MS,
  INTRO_MAX_DURATION_MS,
  INTRO_MIN_DURATION_MS,
  getIntroFactIndex,
  hasCompletedIntro,
  markIntroComplete,
  shouldFinishIntro,
  shouldReplayIntro,
} from "@/lib/loading";
import { ensureLandingDemoRoom } from "@/lib/storage";

type GateStatus = "loading" | "done";
let introCompletedThisRuntime = false;

export function LoadingGate({ children }: { children: ReactNode }) {
  const { loading: authLoading } = useAuth();
  const reducedMotion = Boolean(useReducedMotion());
  const [completed, setCompleted] = useState<readonly boolean[]>([false, false, false]);
  const [factIndex, setFactIndex] = useState(0);
  const [exiting, setExiting] = useState(false);
  const [status, setStatus] = useState<GateStatus>(() => introCompletedThisRuntime ? "done" : "loading");
  const authReadyRef = useRef(!authLoading);
  const visualReadyRef = useRef(false);
  const runRef = useRef(0);

  useEffect(() => { authReadyRef.current = !authLoading; }, [authLoading]);

  const markVisualReady = useCallback(() => { visualReadyRef.current = true; }, []);

  useEffect(() => {
    if (status !== "loading") return;
    document.documentElement.classList.add("room-ignition-active");
    document.body.classList.add("room-ignition-active");
    return () => {
      document.documentElement.classList.remove("room-ignition-active");
      document.body.classList.remove("room-ignition-active");
    };
  }, [status]);

  useEffect(() => {
    const replay = shouldReplayIntro(window.location.search, true);
    const slowReplay = replay && new URLSearchParams(window.location.search).get("slowIntro") === "1";
    if (replay) document.documentElement.removeAttribute("data-room-intro");
    ensureLandingDemoRoom();
    const factTimer = window.setTimeout(() => {
      setFactIndex(getIntroFactIndex(window.sessionStorage, WARM_UP_FACTS.length));
    }, 0);

    if (!replay && hasCompletedIntro(window.sessionStorage)) {
      introCompletedThisRuntime = true;
      const skipTimer = window.setTimeout(() => setStatus("done"), 0);
      return () => {
        window.clearTimeout(factTimer);
        window.clearTimeout(skipTimer);
      };
    }

    const run = ++runRef.current;
    let frame = 0;
    let exitTimer = 0;
    let hardTimer = 0;
    let startTime: number | null = null;
    let pageLoaded = document.readyState === "complete";
    let fontsReady = document.fonts?.status === "loaded";
    let appMounted = false;
    let finished = false;
    let localMilestones = [false, false, false];
    const minDuration = reducedMotion ? 180 : slowReplay ? 1800 : INTRO_MIN_DURATION_MS;
    const maxDuration = reducedMotion ? 480 : slowReplay ? 2800 : INTRO_MAX_DURATION_MS;

    const isCurrent = () => runRef.current === run;
    const updateMilestones = (next: boolean[]) => {
      if (next.every((value, index) => value === localMilestones[index])) return;
      localMilestones = next;
      if (isCurrent()) setCompleted(next);
    };
    const markPageLoaded = () => { pageLoaded = true; };
    const finish = () => {
      if (finished || !isCurrent()) return;
      finished = true;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(hardTimer);
      updateMilestones([true, true, true]);
      markIntroComplete(window.sessionStorage);
      introCompletedThisRuntime = true;
      setExiting(true);
      exitTimer = window.setTimeout(() => {
        if (isCurrent()) setStatus("done");
      }, reducedMotion ? 20 : INTRO_EXIT_DELAY_MS);
    };

    window.addEventListener("load", markPageLoaded, { once: true });
    document.fonts?.ready.then(() => { fontsReady = true; }).catch(() => { fontsReady = true; });

    frame = window.requestAnimationFrame(() => {
      appMounted = true;
      const tick = (time: number) => {
        if (finished || !isCurrent()) return;
        if (startTime === null) startTime = time;
        const elapsed = time - startTime;
        const packsReady = appMounted && (reducedMotion || elapsed >= 120);
        const sessionResolved = authReadyRef.current || elapsed >= 680;
        const visualAssetResolved = visualReadyRef.current || elapsed >= 780;
        const connectionReady = pageLoaded && sessionResolved && (reducedMotion || elapsed >= 320);
        const guardReady = connectionReady && fontsReady && visualAssetResolved && (reducedMotion || elapsed >= 520);
        const nextMilestones = [packsReady, connectionReady, guardReady];
        updateMilestones(nextMilestones);

        if (shouldFinishIntro({ elapsedMs: elapsed, assetsReady: nextMilestones.every(Boolean), minDurationMs: minDuration, maxDurationMs: maxDuration })) {
          finish();
          return;
        }
        frame = window.requestAnimationFrame(tick);
      };
      frame = window.requestAnimationFrame(tick);
    });

    hardTimer = window.setTimeout(finish, reducedMotion ? 700 : INTRO_HARD_TIMEOUT_MS);

    return () => {
      if (runRef.current === run) runRef.current += 1;
      window.removeEventListener("load", markPageLoaded);
      window.cancelAnimationFrame(frame);
      window.clearTimeout(exitTimer);
      window.clearTimeout(hardTimer);
      window.clearTimeout(factTimer);
    };
  }, [reducedMotion]);

  return (
    <>
      <AnimatePresence>
        {status === "loading" && (
          <motion.div
            key="room-ignition"
            className={styles.gate}
            data-room-ignition="active"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? .08 : .36, ease: [0.4, 0, 0.2, 1] }}
          >
            <LoadingScreen completed={completed} fact={WARM_UP_FACTS[factIndex]} exiting={exiting} onVisualReady={markVisualReady} />
          </motion.div>
        )}
      </AnimatePresence>

      <div aria-hidden={status === "loading" ? true : undefined} style={{ display: "contents" }}>
        {children}
      </div>
    </>
  );
}

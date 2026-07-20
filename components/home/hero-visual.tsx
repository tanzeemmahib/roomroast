"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useReducedMotion } from "motion/react";
import { RoomRoastMascot } from "@/components/brand/mascot";
import { MascotReaction } from "@/components/reactions/mascot-reaction";
import { Icons } from "@/components/ui/icons";
import styles from "@/components/home/hero.module.css";

const ROOM_CODE = "RR482";
const answers = ["Earth", "Jupiter", "Mars", "Neptune"] as const;
const standings = [
  { rank: 1, name: "Nora", score: "8,420", tone: "gold" },
  { rank: 2, name: "Theo", score: "7,960", tone: "aqua" },
  { rank: 3, name: "Mina", score: "7,110", tone: "flame" },
] as const;

export function HeroVisual() {
  const reducedMotion = Boolean(useReducedMotion());
  const [phase, setPhase] = useState<0 | 1 | 2>(0);
  const [reactionVisible, setReactionVisible] = useState(false);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied">("idle");
  const sceneRef = useRef<HTMLElement>(null);
  const demoRan = useRef(false);
  const displayPhase = reducedMotion ? 2 : phase;
  const displayReaction = reducedMotion ? false : reactionVisible;

  useEffect(() => {
    if (demoRan.current) return;
    demoRan.current = true;
    if (reducedMotion) return;

    const selectTimer = window.setTimeout(() => setPhase(1), 700);
    const scoreTimer = window.setTimeout(() => setPhase(2), 1350);
    const reactionTimer = window.setTimeout(() => setReactionVisible(true), 1750);
    const reactionExitTimer = window.setTimeout(() => setReactionVisible(false), 3450);
    return () => {
      window.clearTimeout(selectTimer);
      window.clearTimeout(scoreTimer);
      window.clearTimeout(reactionTimer);
      window.clearTimeout(reactionExitTimer);
    };
  }, [reducedMotion]);

  function updateParallax(event: PointerEvent<HTMLElement>) {
    if (reducedMotion || event.pointerType !== "mouse") return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width - .5) * 10;
    const y = ((event.clientY - rect.top) / rect.height - .5) * 8;
    event.currentTarget.style.setProperty("--scene-x", `${x.toFixed(2)}px`);
    event.currentTarget.style.setProperty("--scene-y", `${y.toFixed(2)}px`);
  }

  function resetParallax() {
    sceneRef.current?.style.setProperty("--scene-x", "0px");
    sceneRef.current?.style.setProperty("--scene-y", "0px");
  }

  async function copyRoomCode() {
    try {
      await navigator.clipboard.writeText(ROOM_CODE);
      setCopyStatus("copied");
      window.setTimeout(() => setCopyStatus("idle"), 1800);
    } catch {
      setCopyStatus("idle");
    }
  }

  return (
    <aside
      ref={sceneRef}
      className={styles.visual}
      aria-label="Focused preview of a RoomRoast live round"
      onPointerMove={updateParallax}
      onPointerLeave={resetParallax}
    >
      <div className={styles.arenaGlow} aria-hidden="true" />
      <div className={styles.signalLine} aria-hidden="true" />

      <div className={styles.mascotEdge} aria-hidden="true">
        <RoomRoastMascot
          decorative
          variant="clean"
          className={styles.mascotImage}
          sizes="(max-width: 700px) 210px, 300px"
          preload
        />
      </div>

      <div className={styles.gameStage}>
        <header className={styles.stageHeader}>
          <div className={styles.liveStatus}>
            <span aria-hidden="true" />
            Live demo round
          </div>
          <button type="button" className={styles.roomCode} onClick={copyRoomCode} aria-label={`Copy demo room code ${ROOM_CODE}`}>
            <small>Room</small>
            <strong>{ROOM_CODE}</strong>
            {copyStatus === "copied" ? <Icons.Check size={14} /> : <Icons.Copy size={14} />}
          </button>
        </header>

        <section className={styles.questionCard} aria-label="Demo question">
          <div className={styles.questionMeta}>
            <span>Question 5 / 8</span>
            <span className={styles.timer}><Icons.Clock size={14} /> 12</span>
          </div>
          <div className={styles.timerTrack} aria-hidden="true"><span /></div>
          <h2>Which planet has the shortest day?</h2>
          <div className={styles.answerGrid}>
            {answers.map((answer, index) => {
              const selected = index === 1 && displayPhase >= 1;
              const accepted = index === 1 && displayPhase === 2;
              return (
                <div key={answer} className={`${styles.answer}${selected ? ` ${styles.answerSelected}` : ""}${accepted ? ` ${styles.answerAccepted}` : ""}`}>
                  <span>{String.fromCharCode(65 + index)}</span>
                  <strong>{answer}</strong>
                  {accepted && <Icons.Check size={16} />}
                </div>
              );
            })}
          </div>
          <div className={styles.responseRow}>
            <span><i aria-hidden="true" /> {displayPhase === 2 ? "Answer accepted" : displayPhase === 1 ? "Locking answer" : "5 of 6 answered"}</span>
            <b>{displayPhase === 2 ? "+1,240" : "83%"}</b>
          </div>
        </section>

        <section className={styles.scoreboard} aria-label="Live standings">
          <header><span>Live standings</span><b>Score</b></header>
          <ol>
            {standings.map((player) => (
              <li key={player.name}>
                <span className={styles.rank}>{player.rank}</span>
                <i className={styles[`avatar${player.tone[0].toUpperCase()}${player.tone.slice(1)}`]}>{player.name[0]}</i>
                <strong>{player.name}</strong>
                <b>{player.score}</b>
              </li>
            ))}
          </ol>
        </section>

        <div className={`${styles.reactionLane}${displayReaction ? ` ${styles.reactionVisible}` : ""}`} aria-hidden={!displayReaction}>
          <MascotReaction reaction="celebration" decorative className={styles.reactionImage} sizes="112px" />
          <span><b>Nora</b> celebrates the jump</span>
        </div>
      </div>

      <p className={styles.srStatus} role="status" aria-live="polite">
        {copyStatus === "copied" ? `Demo room code ${ROOM_CODE} copied.` : displayPhase === 2 ? "Demo answer accepted. Nora gains 1,240 points." : ""}
      </p>
    </aside>
  );
}

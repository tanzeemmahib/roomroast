"use client";

import Image from "next/image";
import type { CSSProperties, FocusEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { HERO_PREVIEW_CARD_IDS } from "@/lib/home-contract";
import { Icons } from "@/components/ui/icons";
import styles from "@/components/home/hero.module.css";

export { HERO_PREVIEW_CARD_IDS } from "@/lib/home-contract";

type CSSVariableStyle = CSSProperties & Record<`--${string}`, string | number>;
type HeroPreviewCardId = (typeof HERO_PREVIEW_CARD_IDS)[number];
type PreviewIconName = "Flame" | "Copy" | "Trophy";
type CopyStatus = "idle" | "copied" | "manual";

type PreviewCardConfig = {
  id: HeroPreviewCardId;
  label: string;
  badge: string;
  icon: PreviewIconName;
  accent: string;
  width: number;
  zIndex: number;
  resting: {
    x: number;
    y: number;
    z: number;
    rotateX: number;
    rotateY: number;
    rotateZ: number;
    scale: number;
  };
};

const ROOM_CODE = "RR-482";
const COPY_RESET_MS = 1800;
const SPRING_TRANSITION = {
  type: "spring",
  stiffness: 320,
  damping: 30,
  mass: 0.72,
} as const;

export const HERO_PREVIEW_CARDS = [
  {
    id: HERO_PREVIEW_CARD_IDS[0],
    label: "Live quiz",
    badge: "Locked",
    icon: "Flame",
    accent: "#ff7438",
    width: 280,
    zIndex: 15,
    resting: { x: -112, y: 128, z: 55, rotateX: -3, rotateY: 12, rotateZ: 5, scale: 1 },
  },
  {
    id: HERO_PREVIEW_CARD_IDS[1],
    label: "Live room",
    badge: "Live",
    icon: "Copy",
    accent: "#58b8ff",
    width: 220,
    zIndex: 8,
    resting: { x: -140, y: -158, z: -65, rotateX: 4, rotateY: 15, rotateZ: -7, scale: 0.92 },
  },
  {
    id: HERO_PREVIEW_CARD_IDS[2],
    label: "Leaderboard",
    badge: "Live",
    icon: "Trophy",
    accent: "#aa8bff",
    width: 230,
    zIndex: 9,
    resting: { x: 132, y: 116, z: -22, rotateX: 3, rotateY: -14, rotateZ: -6, scale: 0.94 },
  },
] as const satisfies readonly PreviewCardConfig[];

const roomPlayers = [
  { name: "Nora", initials: "NO", tone: "ember" },
  { name: "Theo", initials: "TH", tone: "cyan" },
  { name: "Mina", initials: "MI", tone: "violet" },
  { name: "Kai", initials: "KA", tone: "gold" },
  { name: "Jules", initials: "JU", tone: "mint" },
] as const;

const leaderboardPlayers = [
  { rank: 1, name: "Nora", score: 8420, movement: "up", places: 1 },
  { rank: 2, name: "Theo", score: 7960, movement: "steady", places: 0 },
  { rank: 3, name: "Mina", score: 7110, movement: "down", places: 1 },
] as const;

function cardStyle(config: PreviewCardConfig): CSSVariableStyle {
  return {
    "--card-accent": config.accent,
    "--card-width": `${config.width}px`,
    "--card-x": `${config.resting.x}px`,
    "--card-y": `${config.resting.y}px`,
    "--card-z": `${config.resting.z}px`,
    "--card-rx": `${config.resting.rotateX}deg`,
    "--card-ry": `${config.resting.rotateY}deg`,
    "--card-rz": `${config.resting.rotateZ}deg`,
    "--card-scale": config.resting.scale,
    zIndex: config.zIndex,
  };
}

function cardMotionTarget(
  config: PreviewCardConfig,
  activeId: HeroPreviewCardId | null,
  reducedMotion: boolean,
) {
  const resting = {
    x: config.resting.x,
    y: config.resting.y,
    z: config.resting.z,
    rotateX: config.resting.rotateX,
    rotateY: config.resting.rotateY,
    rotateZ: config.resting.rotateZ,
    scale: config.resting.scale,
    opacity: 1,
  };

  if (reducedMotion || activeId === null) return resting;

  if (activeId === config.id) {
    return {
      ...resting,
      y: config.resting.y - 6,
      z: 140,
      rotateX: 0,
      rotateY: 0,
      rotateZ: 0,
      scale: config.resting.scale + 0.035,
    };
  }

  return {
    ...resting,
    z: config.resting.z - 42,
    scale: config.resting.scale * 0.975,
    opacity: 0.62,
  };
}

function useDesktopTunnelMotion() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1081px) and (hover: hover) and (pointer: fine)");
    const update = () => setEnabled(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  return enabled;
}

function FloatingMascot() {
  const reducedMotion = Boolean(useReducedMotion());

  return (
    <div className={styles.mascotAnchor} aria-hidden="true">
      <motion.div
        className={styles.mascotFloat}
        animate={reducedMotion ? { y: 0, rotate: 0 } : { y: [0, -6, 0], rotate: [-0.3, 0.3, -0.3] }}
        transition={reducedMotion ? { duration: 0 } : { duration: 5.2, repeat: Infinity, ease: "easeInOut" }}
      >
        <span className={styles.mascotRim} />
        <Image
          src="/roomroast-jester-mascot-clean.png"
          alt=""
          width={1024}
          height={1024}
          priority
          sizes="(max-width: 760px) 280px, (max-width: 1080px) 340px, (max-width: 1440px) 390px, 430px"
          className={styles.mascotImage}
        />
        <span className={styles.mascotShadow} />
      </motion.div>
    </div>
  );
}

function CardHeader({ config, badge }: { config: PreviewCardConfig; badge: string }) {
  const Icon = Icons[config.icon];

  return (
    <header className={styles.cardHeader}>
      <span className={styles.cardKicker}>
        <Icon size={14} />
        {config.label}
      </span>
      <span className={styles.cardBadge}>{badge}</span>
    </header>
  );
}

function LiveQuizPreview({ titleId }: { titleId: string }) {
  return (
    <>
      <div className={styles.quizMeta}>
        <h2 id={titleId} className={styles.cardTitle}>Question 05</h2>
        <span className={styles.timer}><Icons.Clock size={13} /> 12s</span>
      </div>
      <p className={styles.question}>Which planet has the shortest day?</p>
      <div className={styles.lockedAnswer}>
        <span className={styles.answerKey}>B</span>
        <strong>Jupiter</strong>
        <span className={styles.lockedLabel}><Icons.Lock size={12} /> Locked</span>
      </div>
      <div className={styles.progressMeta}>
        <span>Question 5 of 8</span>
        <span>62%</span>
      </div>
      <div
        className={styles.progressTrack}
        role="progressbar"
        aria-label="Quiz progress: question 5 of 8"
        aria-valuemin={1}
        aria-valuemax={8}
        aria-valuenow={5}
      >
        <span />
      </div>
    </>
  );
}

function LiveRoomPreview({ titleId, copyStatus, onCopy }: {
  titleId: string;
  copyStatus: CopyStatus;
  onCopy: () => void;
}) {
  return (
    <>
      <div className={styles.roomCodeRow}>
        <h2 id={titleId} className={styles.roomCode}>{ROOM_CODE}</h2>
        <button type="button" className={styles.copyButton} onClick={onCopy} aria-label={`Copy room code ${ROOM_CODE}`}>
          {copyStatus === "copied" ? <Icons.Check size={14} /> : <Icons.Copy size={14} />}
          {copyStatus === "copied" ? "Copied" : "Copy"}
        </button>
      </div>
      <ul className={styles.avatarStack} aria-label="Five players waiting">
        {roomPlayers.map((player) => (
          <li key={player.name} className={styles[`avatar${player.tone[0].toUpperCase()}${player.tone.slice(1)}`]} title={player.name}>
            <span aria-hidden="true">{player.initials}</span>
            <span className={styles.srOnly}>{player.name}</span>
          </li>
        ))}
      </ul>
      <p className={styles.roomStatus}><span /> 5 players waiting</p>
      <small className={styles.cardFootnote}>No downloads. One code. Whole room.</small>
    </>
  );
}

function LeaderboardPreview({ titleId }: { titleId: string }) {
  return (
    <>
      <h2 id={titleId} className={styles.cardTitle}>Live standings</h2>
      <ol className={styles.leaderboardList}>
        {leaderboardPlayers.map((player) => (
          <li key={player.name} className={player.rank === 1 ? styles.firstPlace : undefined}>
            <span className={styles.rank}>{player.rank}</span>
            <span className={styles.playerName}>{player.name}</span>
            <strong>{player.score.toLocaleString("en-US")}</strong>
            <span
              className={`${styles.movement} ${styles[`movement${player.movement[0].toUpperCase()}${player.movement.slice(1)}`]}`}
              aria-label={player.movement === "steady" ? "rank unchanged" : `${player.movement} ${player.places} place`}
            >
              {player.movement === "up" ? "↑ 1" : player.movement === "down" ? "↓ 1" : "—"}
            </span>
          </li>
        ))}
      </ol>
      <small className={styles.cardFootnote}>Scores update after every answer.</small>
    </>
  );
}

function PreviewContent({ id, titleId, copyStatus, onCopy }: {
  id: HeroPreviewCardId;
  titleId: string;
  copyStatus: CopyStatus;
  onCopy: () => void;
}) {
  if (id === "live-quiz") return <LiveQuizPreview titleId={titleId} />;
  if (id === "live-room") return <LiveRoomPreview titleId={titleId} copyStatus={copyStatus} onCopy={onCopy} />;
  return <LeaderboardPreview titleId={titleId} />;
}

export function HeroVisual() {
  const reducedMotion = Boolean(useReducedMotion());
  const desktopMotion = useDesktopTunnelMotion();
  const [activeId, setActiveId] = useState<HeroPreviewCardId | null>(null);
  const [copyStatus, setCopyStatus] = useState<CopyStatus>("idle");
  const copyResetTimer = useRef<number | null>(null);

  useEffect(() => () => {
    if (copyResetTimer.current !== null) window.clearTimeout(copyResetTimer.current);
  }, []);

  function deactivateCard(id: HeroPreviewCardId) {
    setActiveId((current) => current === id ? null : current);
  }

  function handleCardBlur(event: FocusEvent<HTMLElement>, id: HeroPreviewCardId) {
    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) return;
    deactivateCard(id);
  }

  function scheduleCopyReset() {
    if (copyResetTimer.current !== null) window.clearTimeout(copyResetTimer.current);
    copyResetTimer.current = window.setTimeout(() => {
      setCopyStatus("idle");
      copyResetTimer.current = null;
    }, COPY_RESET_MS);
  }

  async function copyRoomCode() {
    setActiveId("live-room");
    let nextStatus: CopyStatus = "manual";

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(ROOM_CODE);
        nextStatus = "copied";
      } catch {
        window.prompt("Copy this demo room code:", ROOM_CODE);
      }
    } else {
      window.prompt("Copy this demo room code:", ROOM_CODE);
    }

    setCopyStatus(nextStatus);
    scheduleCopyReset();
  }

  return (
    <aside
      className={styles.visual}
      aria-label="RoomRoast live game previews"
      onPointerLeave={() => setActiveId(null)}
    >
      <div className={styles.effectClip} aria-hidden="true">
        <span className={styles.speedLineOne} />
        <span className={styles.speedLineTwo} />
        <span className={styles.speedLineThree} />
      </div>
      <FloatingMascot />

      <div className={styles.cardRail}>
        {HERO_PREVIEW_CARDS.map((config) => {
          const active = activeId === config.id;
          const muted = activeId !== null && !active;
          const titleId = `hero-preview-${config.id}`;
          const badge = config.id === "live-room" && copyStatus !== "idle"
            ? copyStatus === "copied" ? "Copied" : "Copy ready"
            : config.badge;

          return (
            <motion.article
              key={config.id}
              tabIndex={0}
              aria-labelledby={titleId}
              className={`${styles.card} ${styles[`card${config.id.split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join("")}`]}${active ? ` ${styles.cardActive}` : ""}${muted ? ` ${styles.cardMuted}` : ""}`}
              style={cardStyle(config)}
              initial={false}
              animate={desktopMotion ? cardMotionTarget(config, activeId, reducedMotion) : undefined}
              transition={reducedMotion ? { duration: 0 } : SPRING_TRANSITION}
              onPointerEnter={() => setActiveId(config.id)}
              onPointerLeave={() => deactivateCard(config.id)}
              onFocus={() => setActiveId(config.id)}
              onBlur={(event) => handleCardBlur(event, config.id)}
            >
              <CardHeader config={config} badge={badge} />
              <PreviewContent id={config.id} titleId={titleId} copyStatus={copyStatus} onCopy={copyRoomCode} />
            </motion.article>
          );
        })}
      </div>

      <div className={`${styles.copyToast}${copyStatus === "idle" ? ` ${styles.copyToastHidden}` : ""}`} role="status" aria-live="polite">
        {copyStatus === "copied" ? <Icons.Check size={15} /> : <Icons.Copy size={15} />}
        {copyStatus === "copied" ? "Room code copied" : `Copy ${ROOM_CODE} from the prompt`}
      </div>
    </aside>
  );
}

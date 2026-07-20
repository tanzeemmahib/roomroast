"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import { Icons } from "@/components/ui/icons";
import { GAME_MODES, type GameModeCategory } from "@/lib/game/modes";
import type { GameMode } from "@/lib/types";
import styles from "./modes-board.module.css";

const filters: Array<"all" | GameModeCategory> = ["all", "casual", "competitive", "chaos"];

type ModeMaturity = {
  tier: "core" | "beta" | "lab";
  label: string;
  summary: string;
};

const MODE_MATURITY: Record<GameMode, ModeMaturity> = {
  classic: { tier: "core", label: "Ready now", summary: "The complete room, answer, reveal, scoring, and final-board loop is live." },
  speed: { tier: "core", label: "Ready now", summary: "The full loop is live with shorter timers and a larger speed bonus." },
  guard: { tier: "core", label: "Ready now", summary: "The full loop is live with gentler feedback and the guardrail setting enabled." },
  wild: { tier: "beta", label: "Scoring beta", summary: "Deterministic round twists and score multipliers work; presentation is still being refined." },
  comeback: { tier: "beta", label: "Scoring beta", summary: "Rank-aware comeback scoring works inside the standard room loop." },
  friendly: { tier: "beta", label: "Scoring beta", summary: "The standard loop and friendly streak math work; expanded banter is still limited." },
  teams: { tier: "lab", label: "Mechanics preview", summary: "Team scoring hooks exist, but team assignment and synchronized team totals are not shipped." },
  survival: { tier: "lab", label: "Mechanics preview", summary: "Survival scoring hooks exist, but shared life tracking is not shipped." },
  chaos: { tier: "lab", label: "Mechanics preview", summary: "Chaos scoring exists, but the advertised power-card actions are not shipped." },
};

export function ModesBoard() {
  const [filter, setFilter] = useState<"all" | GameModeCategory>("all");
  const [selectedMode, setSelectedMode] = useState<GameMode>("classic");

  const visibleModes = useMemo(
    () => GAME_MODES.filter((mode) => filter === "all" || mode.category === filter),
    [filter],
  );
  const selected = GAME_MODES.find((mode) => mode.id === selectedMode) ?? GAME_MODES[0];
  const maturity = MODE_MATURITY[selected.id];

  function changeFilter(nextFilter: "all" | GameModeCategory) {
    setFilter(nextFilter);
    const selectedStillVisible = nextFilter === "all" || selected.category === nextFilter;
    if (!selectedStillVisible) {
      const firstMatch = GAME_MODES.find((mode) => mode.category === nextFilter);
      if (firstMatch) setSelectedMode(firstMatch.id);
    }
  }

  return (
    <section className={styles.board} aria-labelledby="mode-board-title">
      <div className={styles.boardHeader}>
        <div>
          <span className={styles.kicker}>Nine rule sets</span>
          <h2 id="mode-board-title">Compare the room energy.</h2>
        </div>
        <div className={styles.filters} role="group" aria-label="Filter game modes">
          {filters.map((item) => (
            <button key={item} type="button" onClick={() => changeFilter(item)} aria-pressed={filter === item} className={filter === item ? styles.filterActive : undefined}>
              {item === "all" ? "All modes" : item}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.layout}>
        <div className={styles.modeGrid}>
          {visibleModes.map((mode) => {
            const readiness = MODE_MATURITY[mode.id];
            const active = selectedMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setSelectedMode(mode.id)}
                aria-pressed={active}
                aria-describedby={`mode-${mode.id}-summary`}
                className={`${styles.modeCard} ${styles[readiness.tier]} ${active ? styles.selected : ""}`}
                style={{ "--mode-accent": mode.accent } as CSSProperties}
              >
                <span className={styles.cardTopline}>
                  <span className={styles.modeMark}>{mode.icon}</span>
                  <span className={styles.maturityBadge}><span aria-hidden="true" />{readiness.label}</span>
                </span>
                <strong>{mode.name}</strong>
                <span className={styles.tagline}>{mode.tagline}</span>
                <span id={`mode-${mode.id}-summary`} className={styles.description}>{mode.description}</span>
                <span className={styles.cardFooter}>
                  <span>{mode.category}</span>
                  <span>{active ? <><Icons.Check size={15} /> Selected</> : "View rules"}</span>
                </span>
              </button>
            );
          })}
        </div>

        <aside className={styles.detail} style={{ "--mode-accent": selected.accent } as CSSProperties} aria-live="polite">
          <div className={styles.detailHeading}>
            <span className={styles.detailMark}>{selected.icon}</span>
            <div>
              <span className={`${styles.detailStatus} ${styles[maturity.tier]}`}>{maturity.label}</span>
              <h3>{selected.name}</h3>
            </div>
          </div>
          <p className={styles.maturityNote}>{maturity.summary}</p>

          <div className={styles.detailSection}>
            <h4>Round rules</h4>
            <ul>{selected.rules.map((rule) => <li key={rule}><Icons.Check size={16} /><span>{rule}</span></li>)}</ul>
          </div>

          <div className={styles.detailSection}>
            <h4>Current modifiers</h4>
            <div className={styles.modifiers}>{selected.modifiers.map((modifier) => <span key={modifier}>{modifier}</span>)}</div>
          </div>

          <div className={styles.scoring}>
            <span>Scoring model</span>
            <p>{selected.scoringModel}</p>
          </div>

          <Link href={`/host?mode=${selected.id}`} className={styles.primaryAction}>
            {maturity.tier === "core" ? `Host ${selected.name}` : maturity.tier === "beta" ? "Try the scoring beta" : "Open the mechanics preview"}
            <Icons.ArrowRight size={18} />
          </Link>
          <p className={styles.actionNote}>
            {maturity.tier === "lab"
              ? "This opens the standard room loop with partial mode scoring; the full mechanic is not available yet."
              : "You can choose a quiz and adjust room guardrails before going live."}
          </p>
        </aside>
      </div>
    </section>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icons } from "@/components/ui/icons";
import { isSupabaseConfigured } from "@/lib/supabase";
import { getResults } from "@/lib/storage";
import type { GameResult } from "@/lib/types";
import { AccountLoading, AccountShell } from "./account-shell";
import { ProductionLeaderboard } from "./production-leaderboard";
import styles from "./account.module.css";

type ResultFilter = "all" | "rooms" | "solo";

const filters: { id: ResultFilter; label: string }[] = [
  { id: "all", label: "All results" },
  { id: "rooms", label: "Hosted rooms" },
  { id: "solo", label: "Solo quizzes" },
];

export function LeaderboardPage() {
  if (isSupabaseConfigured) return <ProductionLeaderboard />;
  return <LocalLeaderboardPage />;
}

function LocalLeaderboardPage() {
  const [results, setResults] = useState<GameResult[]>([]);
  const [filter, setFilter] = useState<ResultFilter>("all");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const refresh = () => { setResults(getResults()); setHydrated(true); };
    refresh();
    window.addEventListener("roomroast:results", refresh);
    return () => window.removeEventListener("roomroast:results", refresh);
  }, []);

  const visibleResults = useMemo(() => results
    .filter((result) => filter === "all" || (filter === "rooms" ? Boolean(result.roomCode || result.players?.length) : !result.roomCode && !result.players?.length))
    .sort((a, b) => b.completedAt - a.completedAt), [filter, results]);

  const roomResults = results.filter((result) => Boolean(result.roomCode || result.players?.length)).length;
  const soloResults = results.length - roomResults;

  if (!hydrated) return <AccountLoading label="Loading saved results" />;

  return (
    <AccountShell>
      <header className={styles.pageHeader}>
        <div className={styles.pageHeaderCopy}>
          <span className={styles.eyebrow}>Saved results</span>
          <h1>Every board, in its own lane.</h1>
          <p>Scores stay grouped inside the game that produced them, so different quizzes and scoring systems are never forced into a made-up global rank.</p>
        </div>
        <div className={styles.headerControls}><Link href="/host" className={`${styles.button} ${styles.buttonPrimary}`}>Host a game <Icons.ArrowRight size={17} /></Link></div>
      </header>

      <section className={styles.metrics} aria-label="Saved result summary">
        <Metric label="Saved games" value={results.length} />
        <Metric label="Hosted rooms" value={roomResults} />
        <Metric label="Solo quizzes" value={soloResults} />
      </section>

      <section className={styles.section} aria-labelledby="saved-boards-heading">
        <div className={styles.sectionHeading}><div><span>This browser</span><h2 id="saved-boards-heading">Saved leaderboards</h2></div><p>Most recent games appear first. Filters only use data already stored in your local result history.</p></div>
        <div className={styles.filterBar} role="group" aria-label="Filter saved results">
          {filters.map((option) => <button key={option.id} type="button" className={`${styles.filterButton} ${filter === option.id ? styles.filterActive : ""}`} aria-pressed={filter === option.id} onClick={() => setFilter(option.id)}>{option.label}</button>)}
        </div>

        {visibleResults.length ? (
          <div className={styles.boards}>
            {visibleResults.map((result) => <ResultBoard key={result.id} result={result} />)}
          </div>
        ) : (
          <div className={`${styles.panel} ${styles.empty}`}>
            <div><span className={styles.emptyIcon}><Icons.Trophy size={25} /></span><h3>{results.length ? "No results match this filter." : "No results saved yet."}</h3><p>{results.length ? "Choose another filter to see the games stored on this device." : "Finish a solo quiz or hosted room and its board will appear here."}</p>{results.length ? <button type="button" className={styles.button} onClick={() => setFilter("all")}>Show all results</button> : <Link href="/host" className={`${styles.button} ${styles.buttonPrimary}`}>Start a room</Link>}</div>
          </div>
        )}
      </section>
    </AccountShell>
  );
}

function ResultBoard({ result }: { result: GameResult }) {
  const players = [...(result.players ?? [])].sort((a, b) => b.score - a.score);
  const roomResult = Boolean(result.roomCode || players.length);
  return (
    <article className={styles.resultBoard}>
      <header className={styles.boardHeader}>
        <div><h2>{result.quizTitle}</h2><p>{new Date(result.completedAt).toLocaleString()}{result.roomCode ? ` · Room ${result.roomCode}` : ""}</p></div>
        <span className={styles.boardKind}>{roomResult ? "Room" : "Solo"}</span>
      </header>
      {players.length ? (
        <div className={styles.boardRows}>
          {players.map((player, index) => (
            <div className={styles.resultRow} key={`${result.id}-${player.nickname}-${index}`}>
              <span className={`${styles.rank} ${index === 0 ? styles.rankFirst : ""}`}>{index + 1}</span>
              <span className={styles.player}><strong>{player.nickname}</strong><small>{player.correctCount} correct · {player.bestStreak}x best streak</small></span>
              <strong className={styles.score}>{player.score.toLocaleString()} pts</strong>
            </div>
          ))}
        </div>
      ) : (
        <div className={styles.soloSummary}>
          <span>{typeof result.score === "number" && typeof result.totalQuestions === "number" ? `${result.score} of ${result.totalQuestions} correct` : "Solo quiz complete"}</span>
          <strong>{typeof result.percentage === "number" ? `${Math.round(result.percentage)}%` : "Complete"}</strong>
        </div>
      )}
    </article>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return <div className={styles.metric}><small>{label}</small><strong>{value}</strong></div>;
}

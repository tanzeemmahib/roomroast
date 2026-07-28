"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Icons } from "@/components/ui/icons";
import { AVATARS } from "@/lib/quiz-data";
import { browserProgressionClient } from "@/lib/progression/browser-client";
import {
  progressionErrorMessage,
  type ProgressionClientError,
} from "@/lib/progression/client";
import type {
  LeaderboardMetric,
  LeaderboardPeriod,
  ProgressionLeaderboard,
} from "@/lib/progression/contracts";
import { AccountLoading, AccountShell } from "./account-shell";
import styles from "./account.module.css";

const metricOptions: Array<{ id: LeaderboardMetric; label: string }> = [
  { id: "total_score", label: "Score" },
  { id: "wins", label: "Wins" },
  { id: "games_completed", label: "Games" },
];

const periodOptions: Array<{ id: LeaderboardPeriod; label: string }> = [
  { id: "all_time", label: "All time" },
  { id: "weekly", label: "This week" },
];

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; data: ProgressionLeaderboard }
  | { kind: "error"; error: ProgressionClientError };

export function ProductionLeaderboard() {
  const [metric, setMetric] = useState<LeaderboardMetric>("total_score");
  const [period, setPeriod] = useState<LeaderboardPeriod>("all_time");
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let active = true;
    void browserProgressionClient.getLeaderboard({
      metric,
      period,
      limit: 25,
    }).then((result) => {
      if (!active) return;
      setState(result.ok
        ? { kind: "ready", data: result.data }
        : { kind: "error", error: result.error });
    });
    return () => {
      active = false;
    };
  }, [metric, period, retry]);

  async function loadMore() {
    if (
      state.kind !== "ready" ||
      state.data.nextAfterRank === null ||
      loadingMore
    ) return;
    setLoadingMore(true);
    const result = await browserProgressionClient.getLeaderboard({
      metric,
      period,
      afterRank: state.data.nextAfterRank,
      limit: 25,
    });
    if (result.ok) {
      setState({
        kind: "ready",
        data: {
          ...result.data,
          entries: [...state.data.entries, ...result.data.entries],
        },
      });
    } else {
      setState({ kind: "error", error: result.error });
    }
    setLoadingMore(false);
  }

  return (
    <AccountShell>
      <header className={styles.pageHeader}>
        <div className={styles.pageHeaderCopy}>
          <span className={styles.eyebrow}>Public progression</span>
          <h1>Earned in completed matches.</h1>
          <p>
            Rankings use canonical server scores from completed multiplayer
            games. Only players who explicitly make their profile public appear.
          </p>
        </div>
        <div className={styles.headerControls}>
          <Link href="/profile" className={styles.button}>
            Your profile <Icons.ArrowRight size={17} />
          </Link>
          <Link
            href="/host"
            className={`${styles.button} ${styles.buttonPrimary}`}
          >
            Host a game <Icons.Play size={17} />
          </Link>
        </div>
      </header>

      <section className={styles.section} aria-labelledby="public-board-heading">
        <div className={styles.sectionHeading}>
          <div>
            <span>Verified results</span>
            <h2 id="public-board-heading">Leaderboard</h2>
          </div>
          <p>
            Ties resolve by score, wins, completed games, then opaque public ID
            for stable ordering.
          </p>
        </div>
        <div className={styles.filterBar} aria-label="Leaderboard metric">
          {metricOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              className={`${styles.filterButton} ${
                metric === option.id ? styles.filterActive : ""
              }`}
              aria-pressed={metric === option.id}
              onClick={() => {
                if (metric === option.id) return;
                setState({ kind: "loading" });
                setMetric(option.id);
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className={styles.filterBar} aria-label="Leaderboard period">
          {periodOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              className={`${styles.filterButton} ${
                period === option.id ? styles.filterActive : ""
              }`}
              aria-pressed={period === option.id}
              onClick={() => {
                if (period === option.id) return;
                setState({ kind: "loading" });
                setPeriod(option.id);
              }}
            >
              {option.label}
            </button>
          ))}
        </div>

        {state.kind === "loading" ? (
          <AccountLoading label="Loading public leaderboard" />
        ) : state.kind === "error" ? (
          <div className={`${styles.panel} ${styles.empty}`} role="alert">
            <div>
              <Icons.AlertCircle size={28} />
              <h3>Leaderboard unavailable</h3>
              <p>{progressionErrorMessage(state.error)}</p>
              <button
                type="button"
                className={`${styles.button} ${styles.buttonPrimary}`}
                onClick={() => {
                  setState({ kind: "loading" });
                  setRetry((value) => value + 1);
                }}
              >
                Retry
              </button>
            </div>
          </div>
        ) : state.data.entries.length ? (
          <>
            <div className={styles.resultBoard}>
              <div className={styles.boardRows}>
                {state.data.entries.map((entry) => {
                  const avatar = AVATARS.find(
                    (item) => item.id === entry.avatarId,
                  ) ?? AVATARS[0];
                  return (
                    <div className={styles.resultRow} key={entry.publicId}>
                      <span
                        className={`${styles.rank} ${
                          entry.rank === 1 ? styles.rankFirst : ""
                        }`}
                      >
                        {entry.rank}
                      </span>
                      <span className={styles.rowIcon} aria-hidden="true">
                        {avatar.emoji}
                      </span>
                      <span className={styles.player}>
                        <strong>{entry.displayName}</strong>
                        <small>
                          Level {entry.level} · {entry.wins} wins ·{" "}
                          {entry.gamesCompleted} games
                        </small>
                      </span>
                      <strong className={styles.score}>
                        {entry.metricValue.toLocaleString()}{" "}
                        {metric === "wins"
                          ? "wins"
                          : metric === "games_completed"
                            ? "games"
                            : "pts"}
                      </strong>
                    </div>
                  );
                })}
              </div>
            </div>
            {state.data.nextAfterRank !== null ? (
              <button
                type="button"
                className={styles.button}
                disabled={loadingMore}
                onClick={() => void loadMore()}
              >
                {loadingMore ? "Loading..." : "Load more"}
              </button>
            ) : null}
          </>
        ) : (
          <div className={`${styles.panel} ${styles.empty}`}>
            <div>
              <span className={styles.emptyIcon}>
                <Icons.Trophy size={25} />
              </span>
              <h3>No public results yet.</h3>
              <p>
                Complete an authoritative game and opt into public rankings
                from your profile.
              </p>
            </div>
          </div>
        )}
      </section>
    </AccountShell>
  );
}

"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";

import { Icons } from "@/components/ui/icons";
import { AVATARS } from "@/lib/quiz-data";
import { browserProgressionClient } from "@/lib/progression/browser-client";
import {
  progressionErrorMessage,
  type ProgressionClientError,
} from "@/lib/progression/client";
import type { ProgressionProfile } from "@/lib/progression/contracts";
import { xpProgress } from "@/lib/progression/rules";
import { AccountLoading, AccountShell } from "./account-shell";
import styles from "./account.module.css";

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; data: ProgressionProfile }
  | { kind: "error"; error: ProgressionClientError };

export function ProductionProfile() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [retry, setRetry] = useState(0);
  const [name, setName] = useState("");
  const [avatarId, setAvatarId] = useState("blaze");
  const [publicProfile, setPublicProfile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void browserProgressionClient.getMyProfile().then((result) => {
      if (!active) return;
      if (result.ok) {
        setState({ kind: "ready", data: result.data });
        setName(result.data.displayName);
        setAvatarId(result.data.avatarId);
        setPublicProfile(result.data.publicProfile);
      } else {
        setState({ kind: "error", error: result.error });
      }
    });
    return () => {
      active = false;
    };
  }, [retry]);

  const progress = useMemo(
    () => state.kind === "ready" ? xpProgress(state.data.totalXp) : null,
    [state],
  );

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setNotice("");
    const result = await browserProgressionClient.updateMyProfile({
      displayName: name,
      avatarId,
      publicProfile,
    });
    if (result.ok) {
      setState({ kind: "ready", data: result.data });
      setName(result.data.displayName);
      setAvatarId(result.data.avatarId);
      setPublicProfile(result.data.publicProfile);
      setNotice("Profile saved securely.");
    } else {
      setNotice(progressionErrorMessage(result.error));
    }
    setSaving(false);
  }

  if (state.kind === "loading") {
    return <AccountLoading label="Loading server progression" />;
  }
  if (state.kind === "error") {
    return (
      <AccountShell>
        <div className={`${styles.panel} ${styles.empty}`} role="alert">
          <div>
            <Icons.AlertCircle size={28} />
            <h2>Progression unavailable</h2>
            <p>{progressionErrorMessage(state.error)}</p>
            {state.error.retryable ? (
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
            ) : null}
          </div>
        </div>
      </AccountShell>
    );
  }

  const profile = state.data;
  const avatar = AVATARS.find((item) => item.id === profile.avatarId) ??
    AVATARS[0];

  return (
    <AccountShell>
      <header className={styles.pageHeader}>
        <div className={styles.pageHeaderCopy}>
          <span className={styles.eyebrow}>Server progression</span>
          <h1>Your player identity.</h1>
          <p>
            XP, achievements, and match history are awarded from completed
            authoritative games. Your email is never part of the public
            profile.
          </p>
        </div>
        <div className={styles.headerControls}>
          <Link href="/replays" className={styles.button}>
            Match replays <Icons.ArrowRight size={17} />
          </Link>
        </div>
      </header>

      <section className={styles.identityGrid}>
        <div className={`${styles.panel} ${styles.identityCard}`}>
          <div
            className={styles.avatar}
            aria-hidden="true"
            style={{ background: `${avatar.color}28` }}
          >
            {avatar.emoji}
          </div>
          <div>
            <h2>{profile.displayName}</h2>
            <p>
              Level {profile.level} ·{" "}
              {profile.publicProfile
                ? "visible on public leaderboards"
                : "private profile"}
            </p>
          </div>
        </div>
        <aside className={styles.panel} aria-label="Experience progress">
          <div className={styles.accountFacts}>
            <div className={styles.accountFact}>
              <span>Total XP</span>
              <strong>{profile.totalXp.toLocaleString()}</strong>
            </div>
            <div className={styles.accountFact}>
              <span>Next level</span>
              <strong>{progress?.nextThreshold.toLocaleString()} XP</strong>
            </div>
          </div>
          <div
            className="mt-4 h-2 overflow-hidden rounded-full bg-black/25"
            role="progressbar"
            aria-label="Experience toward next level"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round((progress?.progress ?? 0) * 100)}
          >
            <span
              className="block h-full rounded-full bg-gradient-to-r from-orange-500 to-yellow-300"
              style={{ width: `${Math.max(0, Math.min(100, (progress?.progress ?? 0) * 100))}%` }}
            />
          </div>
        </aside>
      </section>

      <section className={styles.metrics} aria-label="Career statistics">
        <Metric label="Games completed" value={profile.gamesCompleted} />
        <Metric label="Wins" value={profile.wins} />
        <Metric label="Total score" value={profile.totalScore} />
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeading}>
          <div>
            <span>Privacy controls</span>
            <h2>Public identity</h2>
          </div>
          <p>
            Profiles are private by default. Opting in exposes only your
            display name, avatar, level, and aggregate game stats.
          </p>
        </div>
        <div className={styles.panel}>
          <form onSubmit={save} className={styles.profileForm}>
            <div className={styles.profileField}>
              <label htmlFor="production-profile-name">Display name</label>
              <input
                id="production-profile-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                minLength={2}
                maxLength={18}
                autoComplete="nickname"
              />
            </div>
            <div className={styles.profileField}>
              <label htmlFor="production-profile-avatar">Avatar</label>
              <select
                id="production-profile-avatar"
                value={avatarId}
                onChange={(event) => setAvatarId(event.target.value)}
                className="min-h-12 rounded-xl border border-white/10 bg-black/20 px-3"
              >
                {AVATARS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.emoji} {item.label}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex min-h-12 items-center gap-3 text-sm font-bold">
              <input
                type="checkbox"
                checked={publicProfile}
                onChange={(event) => setPublicProfile(event.target.checked)}
                className="h-5 w-5 accent-orange-400"
              />
              Include me on public leaderboards
            </label>
            <button
              type="submit"
              disabled={saving}
              className={`${styles.button} ${styles.buttonPrimary}`}
            >
              {saving ? "Saving..." : "Save profile"}
            </button>
          </form>
          <div className={styles.saveStatus} role="status" aria-live="polite">
            {notice}
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeading}>
          <div>
            <span>Achievement showcase</span>
            <h2>Unlocked badges</h2>
          </div>
          <p>Each badge is evaluated once from canonical completed-match data.</p>
        </div>
        {profile.achievements.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {profile.achievements.map((achievement) => (
              <article
                key={`${achievement.code}:${achievement.version}`}
                className={styles.panel}
              >
                <span className="text-3xl" aria-hidden="true">
                  {achievement.icon}
                </span>
                <h3 className="mt-3 font-black">{achievement.title}</h3>
                <p className="mt-2 text-sm text-white/48">
                  {achievement.description}
                </p>
              </article>
            ))}
          </div>
        ) : (
          <div className={`${styles.panel} ${styles.empty}`}>
            <div>
              <span className={styles.emptyIcon}>
                <Icons.Trophy size={24} />
              </span>
              <h3>Your first badge is waiting.</h3>
              <p>Complete a production multiplayer match to earn it.</p>
            </div>
          </div>
        )}
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeading}>
          <div>
            <span>Canonical history</span>
            <h2>Recent matches</h2>
          </div>
          <Link href="/leaderboard" className={styles.textLink}>
            Public leaderboards <Icons.ArrowRight size={16} />
          </Link>
        </div>
        <div className={styles.panel}>
          {profile.recentMatches.length ? (
            <div className={styles.list}>
              {profile.recentMatches.map((match) => (
                <Link
                  href={`/replay/${match.matchId}`}
                  className={styles.rowLink}
                  key={match.matchId}
                >
                  <span className={styles.rowIcon}>
                    <Icons.Trophy size={19} />
                  </span>
                  <span className={styles.rowCopy}>
                    <strong>{match.quizTitle}</strong>
                    <small>
                      #{match.rank} · {match.correctCount}/{match.totalQuestions}{" "}
                      correct · {new Date(match.completedAt).toLocaleDateString()}
                    </small>
                  </span>
                  <span className={styles.rowValue}>
                    {match.score.toLocaleString()} pts
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <div className={styles.empty}>
              <div>
                <h3>No completed production matches yet.</h3>
                <p>Abandoned rooms never award XP or appear here.</p>
              </div>
            </div>
          )}
        </div>
      </section>
    </AccountShell>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className={styles.metric}>
      <small>{label}</small>
      <strong>{value.toLocaleString()}</strong>
    </div>
  );
}

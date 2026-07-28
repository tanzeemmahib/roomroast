"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useAuth, type AuthUser } from "@/hooks/useAuth";
import { getQuizzes, getResults } from "@/lib/storage";
import type { GameResult } from "@/lib/types";
import { Icons } from "@/components/ui/icons";
import { ProductionProfile } from "./production-profile";
import { AccountLoading, AccountShell } from "./account-shell";
import styles from "./account.module.css";

const NAME_KEY = "roomroast:profile-display-name";

function bestStreak(results: GameResult[]) {
  return Math.max(0, ...results.flatMap((result) => result.players?.map((player) => player.bestStreak) ?? [0]));
}

function initialsFor(value: string) {
  return value.split(/\s+/).filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "RR";
}

export function ProfilePage() {
  const { user, loading, mode } = useAuth();

  if (loading) return <AccountLoading label="Loading profile" />;
  if (mode === "supabase") {
    return user?.provider === "supabase"
      ? <ProductionProfile />
      : <ProductionProfileSignIn />;
  }

  return <LocalProfilePage user={user} />;
}

function ProductionProfileSignIn() {
  return (
    <AccountShell>
      <header className={styles.pageHeader}>
        <div className={styles.pageHeaderCopy}>
          <span className={styles.eyebrow}>Profile</span>
          <h1>Your player identity.</h1>
          <p>
            Sign in to view server-awarded XP, achievements, and completed
            multiplayer matches.
          </p>
        </div>
        <div className={styles.headerControls}>
          <Link
            href="/login?next=/profile"
            className={`${styles.button} ${styles.buttonPrimary}`}
          >
            Sign in <Icons.ArrowRight size={17} />
          </Link>
        </div>
      </header>
      <div className={`${styles.panel} ${styles.empty}`}>
        <div>
          <span className={styles.emptyIcon}>
            <Icons.User size={24} />
          </span>
          <h2>Account required</h2>
          <p>
            Production progression is private by default and is never inferred
            from browser-local scores.
          </p>
        </div>
      </div>
    </AccountShell>
  );
}

function LocalProfilePage({ user }: { user: AuthUser | null }) {
  const initializedName = useRef(false);
  const [results, setResults] = useState<GameResult[]>([]);
  const [quizCount, setQuizCount] = useState(0);
  const [name, setName] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const refresh = () => {
      setResults(getResults());
      setQuizCount(getQuizzes().filter((quiz) => !quiz.builtIn).length);
    };
    const timer = window.setTimeout(refresh, 0);
    window.addEventListener("roomroast:results", refresh);
    window.addEventListener("roomroast:quizzes", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("roomroast:results", refresh);
      window.removeEventListener("roomroast:quizzes", refresh);
    };
  }, []);

  useEffect(() => {
    if (initializedName.current) return;
    initializedName.current = true;
    const timer = window.setTimeout(() => {
      try {
        setName(window.localStorage.getItem(NAME_KEY) ?? user?.name ?? "");
      } catch {
        setName(user?.name ?? "");
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [user?.name]);

  const stats = useMemo(() => {
    const soloScores = results.flatMap((result) => typeof result.percentage === "number" ? [result.percentage] : []);
    return {
      games: results.length,
      bestSolo: soloScores.length ? Math.round(Math.max(...soloScores)) : 0,
      streak: bestStreak(results),
      quizzes: quizCount,
    };
  }, [quizCount, results]);

  function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = name.trim();
    if (clean.length < 2) {
      setFieldError("Use at least 2 characters.");
      return;
    }
    window.localStorage.setItem(NAME_KEY, clean);
    setName(clean);
    setFieldError("");
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1600);
  }

  const displayName = name || user?.name || "Guest Roaster";

  return (
    <AccountShell>
      <header className={styles.pageHeader}>
        <div className={styles.pageHeaderCopy}>
          <span className={styles.eyebrow}>Profile</span>
          <h1>Your player identity.</h1>
          <p>Review the account details RoomRoast can access and choose the display name saved on this device.</p>
        </div>
        {!user && <div className={styles.headerControls}><Link href="/login?next=/profile" className={`${styles.button} ${styles.buttonPrimary}`}>Sign in <Icons.ArrowRight size={17} /></Link></div>}
      </header>

      <section className={styles.identityGrid}>
        <div className={`${styles.panel} ${styles.identityCard}`}>
          <div className={styles.avatar} aria-hidden="true">{initialsFor(displayName)}</div>
          <div><h2>{displayName}</h2><p>{user ? user.email : "Guest profile. Sign in to access an account-backed identity."}</p></div>
        </div>
        <aside className={styles.panel} aria-label="Account details">
          <div className={styles.accountFacts}>
            <div className={styles.accountFact}><span>Account</span><strong>{user ? "Signed in" : "Guest"}</strong></div>
            <div className={styles.accountFact}><span>Provider</span><strong>{user?.provider === "demo" ? "Local demo" : user ? "Supabase" : "None"}</strong></div>
            <div className={styles.accountFact}><span>Email</span><strong>{user?.email ?? "Not available"}</strong></div>
          </div>
        </aside>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeading}><div><span>Display preference</span><h2>Name shown here</h2></div><p>This preference is stored in this browser. It does not change your authentication provider profile.</p></div>
        <div className={styles.panel}>
          <form onSubmit={saveName} className={styles.profileForm} noValidate>
            <div className={styles.profileField}>
              <label htmlFor="profile-display-name">Display name</label>
              <input id="profile-display-name" value={name} onChange={(event) => { setName(event.target.value); if (fieldError) setFieldError(""); }} autoComplete="nickname" aria-invalid={Boolean(fieldError)} aria-describedby="profile-name-help" />
              <p id="profile-name-help" className={fieldError ? styles.fieldError : styles.fieldHelp}>{fieldError || "Use at least 2 characters."}</p>
            </div>
            <button type="submit" className={`${styles.button} ${styles.buttonPrimary}`}>Save name</button>
          </form>
          <div className={styles.saveStatus} role="status" aria-live="polite">{saved ? "Display name saved on this device." : ""}</div>
        </div>
      </section>

      <section className={styles.metrics} aria-label="Saved activity summary">
        <Metric label="Games saved" value={stats.games} />
        <Metric label="Custom quizzes" value={stats.quizzes} />
        <Metric label="Best streak" value={`${stats.streak}x`} />
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeading}><div><span>Recent activity</span><h2>Latest results</h2></div><Link href="/leaderboard" className={styles.textLink}>View all saved boards <Icons.ArrowRight size={16} /></Link></div>
        <div className={styles.panel}>
          {results.length ? <div className={styles.list}>{results.slice(0, 4).map((result) => <div className={styles.resultRow} key={result.id}><span className={styles.rowIcon}><Icons.Trophy size={19} /></span><span className={styles.rowCopy}><strong>{result.quizTitle}</strong><small>{new Date(result.completedAt).toLocaleDateString()} · {result.roomCode ? `Room ${result.roomCode}` : "Solo quiz"}</small></span><span className={styles.rowValue}>{typeof result.percentage === "number" ? `${Math.round(result.percentage)}%` : "Complete"}</span></div>)}</div> : <div className={styles.empty}><div><span className={styles.emptyIcon}><Icons.Trophy size={24} /></span><h3>No results saved yet.</h3><p>Finish a quiz or hosted room and the activity will appear here.</p><Link href="/quizzes" className={`${styles.button} ${styles.buttonPrimary}`}>Choose a quiz</Link></div></div>}
        </div>
      </section>
    </AccountShell>
  );
}

function Metric({ label, value }: { label: string; value: number | string }) {
  return <div className={styles.metric}><small>{label}</small><strong>{value}</strong></div>;
}

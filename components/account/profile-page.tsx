"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { TinyPill } from "@/components/brand";
import { PageShell } from "@/components/page-shell";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { getQuizzes, getResults } from "@/lib/storage";
import type { GameResult } from "@/lib/types";
import { useAuth } from "@/hooks/useAuth";

const NAME_KEY = "roomroast:profile-display-name";

const badgeDefinitions = [
  { id: "first-roast", label: "First Roast", detail: "Finish any quiz or room.", icon: "FR" },
  { id: "three-streak", label: "3x Streak", detail: "Record a best streak of 3+.", icon: "3X" },
  { id: "wild-survivor", label: "Wild Survivor", detail: "Play a saved room result.", icon: "WM" },
  { id: "speed-demon", label: "Speed Demon", detail: "Score 80+ in solo play.", icon: "SD" },
  { id: "roast-guard", label: "Roast Guard", detail: "Keep the room school-safe.", icon: "RG" },
  { id: "clutch-king", label: "Clutch King", detail: "Win a multiplayer room.", icon: "CK" },
  { id: "lobby-legend", label: "Lobby Legend", detail: "Create a custom quiz.", icon: "LL" },
] as const;

function bestStreak(results: GameResult[]) {
  return Math.max(0, ...results.flatMap((result) => result.players?.map((player) => player.bestStreak) ?? [0]));
}

export function ProfilePage() {
  const { user, loading } = useAuth();
  const [results, setResults] = useState<GameResult[]>([]);
  const [quizCount, setQuizCount] = useState(0);
  const [name, setName] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const refresh = () => {
      setResults(getResults());
      setQuizCount(getQuizzes().filter((quiz) => !quiz.builtIn).length);
    };
    const timer = window.setTimeout(() => {
      refresh();
      try {
        setName(window.localStorage.getItem(NAME_KEY) ?? "");
      } catch {
        setName("");
      }
    }, 0);
    window.addEventListener("roomroast:results", refresh);
    window.addEventListener("roomroast:quizzes", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("roomroast:results", refresh);
      window.removeEventListener("roomroast:quizzes", refresh);
    };
  }, []);

  const stats = useMemo(() => {
    const wins = results.filter((result) => result.players?.[0]?.nickname === "You").length;
    const bestSolo = Math.max(0, ...results.map((result) => result.percentage ?? 0));
    const streak = bestStreak(results);
    const xp = results.length * 140 + Math.round(bestSolo * 8) + streak * 120 + quizCount * 80;
    return {
      games: results.length,
      wins,
      bestSolo: Math.round(bestSolo),
      streak,
      xp,
      level: Math.max(1, Math.floor(xp / 1000) + 1),
      progress: Math.min(100, Math.round(((xp % 1000) / 1000) * 100)),
    };
  }, [quizCount, results]);

  const unlocked = new Set<string>();
  if (stats.games > 0) unlocked.add("first-roast");
  if (stats.streak >= 3) unlocked.add("three-streak");
  if (results.some((result) => result.roomCode)) unlocked.add("wild-survivor");
  if (stats.bestSolo >= 80) unlocked.add("speed-demon");
  if (stats.games > 0 || user) unlocked.add("roast-guard");
  if (stats.wins > 0) unlocked.add("clutch-king");
  if (quizCount > 0) unlocked.add("lobby-legend");

  function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    window.localStorage.setItem(NAME_KEY, clean);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1600);
  }

  if (loading) {
    return (
      <PageShell>
        <div className="mx-auto h-[520px] max-w-4xl animate-pulse rounded-[2rem] bg-white/5" />
      </PageShell>
    );
  }

  return (
    <PageShell wide>
      <section className="mb-8 grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="scoreboard-panel hud-cut-corner hud-bracketed p-6 sm:p-8">
          <TinyPill color="orange">Player profile</TinyPill>
          <div className="mt-6 flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="grid h-24 w-24 shrink-0 place-items-center rounded-[28px] border border-orange-300/25 bg-orange-400/10 text-3xl font-black text-orange-100">
              {(name || user?.name || "RR").slice(0, 2).toUpperCase()}
            </div>
            <div>
              <h1 className="display-font text-5xl font-black leading-none sm:text-7xl">{name || user?.name || "Guest Roaster"}</h1>
              <p className="mt-3 max-w-2xl text-white/52">
                {user ? `${user.email} · ${user.provider === "demo" ? "Local demo profile" : "Supabase profile"}` : "Guest profile. Sign in to keep this across devices."}
              </p>
            </div>
          </div>
          <form onSubmit={saveName} className="mt-7 grid gap-3 sm:grid-cols-[1fr_auto]">
            <label>
              <span className="sr-only">Display name</span>
              <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Display name" className="control" />
            </label>
            <button type="submit" className="focus-ring rounded-[16px] bg-white px-5 py-3 font-black text-black">
              {saved ? "Saved" : "Save name"}
            </button>
          </form>
        </div>
        <aside className="account-xp-card self-stretch">
          <small className="text-xs font-black uppercase tracking-[.18em] text-orange-200">Level</small>
          <strong className="mt-2 block text-5xl font-black text-white">
            <AnimatedNumber value={stats.level} duration={300} />
          </strong>
          <p className="mt-2 text-sm text-white/48">XP from games, streaks, wins, and custom quiz sets.</p>
          <div className="reward-bar mt-5 h-3">
            <div key={stats.progress} className="reward-bar-fill bg-gradient-to-r from-orange-400 via-yellow-300 to-cyan-300" style={{ width: `${Math.max(6, stats.progress)}%` }} />
          </div>
          <strong className="mono-font mt-5 block text-2xl text-orange-100">
            <AnimatedNumber value={stats.xp} duration={520} /> XP
          </strong>
        </aside>
      </section>

      <section className="mb-8 grid gap-3 md:grid-cols-4">
        <Metric label="Games played" value={stats.games} />
        <Metric label="Wins" value={stats.wins} />
        <Metric label="Best streak" value={stats.streak} suffix="x" />
        <Metric label="Best solo" value={stats.bestSolo} suffix="%" />
      </section>

      <section className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div>
          <div className="mb-4 flex items-end justify-between gap-3">
            <div>
              <span className="text-xs font-black uppercase tracking-[.18em] text-violet-200">Badges</span>
              <h2 className="mt-2 text-2xl font-black text-white">Unlock board</h2>
            </div>
            <Link href="/modes" className="text-sm font-black text-white/50 hover:text-white">View modes</Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {badgeDefinitions.map((badge) => {
              const active = unlocked.has(badge.id);
              return (
                <article key={badge.id} className={`hud-cut-corner border p-4 ${active ? "border-orange-300/35 bg-orange-400/10" : "border-white/8 bg-white/[.025] opacity-60"}`}>
                  <span className={`grid h-11 w-11 place-items-center rounded-[14px] text-xs font-black ${active ? "bg-orange-300 text-black" : "bg-white/5 text-white/35"}`}>{badge.icon}</span>
                  <strong className="mt-4 block text-white">{badge.label}</strong>
                  <small className="mt-1 block text-sm leading-relaxed text-white/42">{badge.detail}</small>
                </article>
              );
            })}
          </div>
        </div>
        <aside className="rounded-[24px] border border-white/10 bg-[#11131d] p-5">
          <span className="text-xs font-black uppercase tracking-[.18em] text-cyan-200">Recent wins</span>
          <div className="mt-4 grid gap-3">
            {results.slice(0, 4).map((result) => (
              <div key={result.id} className="rounded-[16px] border border-white/8 bg-white/[.035] p-4">
                <strong className="block truncate text-white">{result.quizTitle}</strong>
                <small className="mt-1 block text-white/38">{new Date(result.completedAt).toLocaleDateString()} · {result.rankTitle ?? "Room complete"}</small>
              </div>
            ))}
            {!results.length && <p className="text-sm leading-relaxed text-white/45">Finish a room or solo quiz and your recent highlights will appear here.</p>}
          </div>
        </aside>
      </section>
    </PageShell>
  );
}

function Metric({ label, value, suffix = "" }: { label: string; value: number; suffix?: string }) {
  return (
    <div className="hud-bracketed rounded-[22px] border border-white/10 bg-[#11131d] p-4">
      <small className="text-xs font-black uppercase tracking-[.16em] text-white/35">{label}</small>
      <strong className="mono-font mt-1 block text-2xl font-black text-white">
        <AnimatedNumber value={value} suffix={suffix} duration={300} />
      </strong>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { TinyPill } from "@/components/brand";
import { PageShell } from "@/components/page-shell";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Icons } from "@/components/ui/icons";
import { AVATARS } from "@/lib/quiz-data";
import { getResults } from "@/lib/storage";
import type { GameResult } from "@/lib/types";

type LeaderboardEntry = {
  id: string;
  name: string;
  quizTitle: string;
  score: number;
  correctCount: number;
  bestStreak: number;
  avatarId: string;
  completedAt: number;
};

function avatarFor(id: string) {
  return AVATARS.find((avatar) => avatar.id === id) ?? AVATARS[0];
}

function entriesFromResult(result: GameResult): LeaderboardEntry[] {
  if (result.players?.length) {
    return result.players.map((player, index) => ({
      id: `${result.id}-${player.nickname}-${index}`,
      name: player.nickname,
      quizTitle: result.quizTitle,
      score: player.score,
      correctCount: player.correctCount,
      bestStreak: player.bestStreak,
      avatarId: player.avatarId,
      completedAt: result.completedAt,
    }));
  }

  return [
    {
      id: result.id,
      name: "You",
      quizTitle: result.quizTitle,
      score: result.percentage ?? result.score ?? 0,
      correctCount: result.score ?? 0,
      bestStreak: 0,
      avatarId: "blaze",
      completedAt: result.completedAt,
    },
  ];
}

export function LeaderboardPage() {
  const [results, setResults] = useState<GameResult[]>([]);

  useEffect(() => {
    const refresh = () => setResults(getResults());
    refresh();
    window.addEventListener("roomroast:results", refresh);
    return () => window.removeEventListener("roomroast:results", refresh);
  }, []);

  const entries = useMemo(
    () => results.flatMap(entriesFromResult).sort((a, b) => b.score - a.score || b.completedAt - a.completedAt),
    [results],
  );
  const top = entries[0];
  const stats = {
    players: new Set(entries.map((entry) => entry.name)).size,
    games: results.length,
    best: top?.score ?? 0,
  };

  return (
    <PageShell wide>
      <div className="mb-8 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
        <div>
          <TinyPill color="orange">Global board</TinyPill>
          <h1 className="display-font mt-5 text-5xl font-black leading-none sm:text-7xl">
            LIVE <span className="text-orange-300">STANDINGS.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-white/60">
            Local results from solo runs and hosted rooms. Supabase can take over this data once production credentials are connected.
          </p>
        </div>
        <Link href="/host" className="glow-button focus-ring inline-flex min-h-14 items-center justify-center gap-2 rounded-[18px] bg-gradient-to-r from-orange-500 to-yellow-300 px-6 font-black text-black">
          Host a ranked room <Icons.ArrowRight size={18} />
        </Link>
      </div>

      <section className="mb-6 grid gap-3 md:grid-cols-3">
        <Metric label="Tracked games" value={stats.games} />
        <Metric label="Players seen" value={stats.players} />
        <Metric label="Best score" value={stats.best} />
      </section>

      {entries.length ? (
        <section className="scoreboard-panel hud-cut-corner hud-bracketed p-4 sm:p-6">
          <div className="grid gap-3">
            {entries.slice(0, 12).map((entry, index) => {
              const avatar = avatarFor(entry.avatarId);
              return (
                <article key={entry.id} className="scoreboard-row hud-cut-corner animate-pop flex items-center gap-3 p-3 sm:p-4" style={{ animationDelay: `${index * 50}ms` }}>
                  <span className={`mono-font grid h-11 w-11 place-items-center rounded-xl font-black ${index === 0 ? "bg-yellow-300 text-black" : "bg-white/5 text-white/35"}`}>
                    {index + 1}
                  </span>
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-xl" style={{ background: `${avatar.color}22`, color: avatar.color }}>
                    {avatar.emoji}
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-white">{entry.name}</strong>
                    <small className="block truncate text-white/36">
                      {entry.quizTitle} · {new Date(entry.completedAt).toLocaleDateString()}
                    </small>
                  </span>
                  <span className="hidden text-right text-xs font-black uppercase tracking-[.12em] text-white/30 sm:block">
                    {entry.correctCount} correct · {entry.bestStreak}x best
                  </span>
                  <strong className="mono-font min-w-20 text-right text-xl font-black text-white">
                    <AnimatedNumber value={entry.score} duration={420} />
                  </strong>
                </article>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="grid min-h-80 place-items-center rounded-[28px] border border-white/12 bg-[#0d101a] p-8 text-center">
          <div>
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-[20px] bg-white/5 text-orange-200">
              <Icons.Trophy size={28} />
            </span>
            <h2 className="display-font mt-5 text-3xl font-black">No scores yet.</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-white/48">Finish a quiz or host a demo room and this board starts filling itself.</p>
            <Link href="/host" className="focus-ring mt-6 inline-flex rounded-[16px] bg-white px-5 py-3 font-black text-black">
              Start a room
            </Link>
          </div>
        </section>
      )}
    </PageShell>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="hud-bracketed rounded-[22px] border border-white/10 bg-[#11131d] p-4">
      <small className="text-xs font-black uppercase tracking-[.16em] text-white/35">{label}</small>
      <strong className="mono-font mt-1 block text-2xl font-black text-white">
        <AnimatedNumber value={value} duration={300} />
      </strong>
    </div>
  );
}

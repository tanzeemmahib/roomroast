"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PageShell } from "@/components/page-shell";
import { TinyPill } from "@/components/brand";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Icons } from "@/components/ui/icons";
import { DEMO_QUIZZES } from "@/lib/quiz-data";
import { deleteQuiz, getQuizzes, getResults, makeId, saveQuiz } from "@/lib/storage";
import type { Difficulty, Quiz } from "@/lib/types";
import { estimateMinutes } from "@/lib/utils";

const difficulties: Array<"All" | Difficulty> = ["All", "Easy", "Medium", "Hard"];
const sortOptions = ["Popular", "New", "Fastest"] as const;

function cleanTitle(title: string) {
  return title.length > 76 ? `${title.slice(0, 76)}...` : title;
}

export default function QuizzesPage() {
  const [quizzes, setQuizzes] = useState<Quiz[]>(DEMO_QUIZZES);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [difficulty, setDifficulty] = useState<"All" | Difficulty>("All");
  const [sort, setSort] = useState<(typeof sortOptions)[number]>("Popular");
  const [selectedQuizId, setSelectedQuizId] = useState("general-knowledge");
  const [notice, setNotice] = useState("");
  const [pendingDelete, setPendingDelete] = useState<Quiz | null>(null);
  const [resultsCount, setResultsCount] = useState(0);
  const [bestScore, setBestScore] = useState(0);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(() => {
    const nextQuizzes = getQuizzes();
    setQuizzes(nextQuizzes);
    setSelectedQuizId((current) => (nextQuizzes.some((quiz) => quiz.id === current) ? current : nextQuizzes[0]?.id ?? ""));
    const results = getResults();
    setResultsCount(results.length);
    setBestScore(Math.round(results.reduce((max, result) => Math.max(max, result.percentage ?? 0), 0)));
    setLoading(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        setSelectedQuizId(window.localStorage.getItem("roomroast:selected-quiz") ?? "general-knowledge");
      } catch {
        setSelectedQuizId("general-knowledge");
      }
      refresh();
    }, 180);
    window.addEventListener("roomroast:quizzes", refresh);
    window.addEventListener("roomroast:results", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("roomroast:quizzes", refresh);
      window.removeEventListener("roomroast:results", refresh);
    };
  }, [refresh]);

  useEffect(() => {
    if (selectedQuizId) window.localStorage.setItem("roomroast:selected-quiz", selectedQuizId);
  }, [selectedQuizId]);

  const categories = useMemo(() => ["All", ...Array.from(new Set(quizzes.map((quiz) => quiz.category))).sort()], [quizzes]);
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const matches = quizzes.filter((quiz) => {
      const matchesQuery = !normalized || `${quiz.title} ${quiz.description} ${quiz.category}`.toLowerCase().includes(normalized);
      const matchesCategory = category === "All" || quiz.category === category;
      const matchesDifficulty = difficulty === "All" || quiz.difficulty === difficulty;
      return matchesQuery && matchesCategory && matchesDifficulty;
    });

    return matches.sort((a, b) => {
      if (sort === "New") return (b.updatedAt ?? (b.builtIn ? 0 : b.questions.length)) - (a.updatedAt ?? (a.builtIn ? 0 : a.questions.length));
      if (sort === "Fastest") return estimateMinutes(a.questions.length) - estimateMinutes(b.questions.length);
      return Number(b.builtIn) - Number(a.builtIn) || b.questions.length - a.questions.length;
    });
  }, [category, difficulty, query, quizzes, sort]);

  function toast(message: string, timeout = 2100) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), timeout);
  }

  function duplicate(quiz: Quiz) {
    const copy = {
      ...quiz,
      id: makeId("quiz"),
      title: `${quiz.title} Remix`,
      builtIn: false,
      questions: quiz.questions.map((question) => ({ ...question, id: makeId("q") })),
    };
    saveQuiz(copy);
    setSelectedQuizId(copy.id);
    toast("Quiz duplicated. Remix mode unlocked.");
  }

  function requestRemove(quiz: Quiz) {
    if (quiz.builtIn) return;
    setPendingDelete(quiz);
  }

  function confirmRemove() {
    if (!pendingDelete) return;
    deleteQuiz(pendingDelete.id);
    setPendingDelete(null);
    toast("Quiz deleted.", 1700);
  }

  function clearFilters() {
    setQuery("");
    setCategory("All");
    setDifficulty("All");
    setSort("Popular");
  }

  return (
    <PageShell wide>
      <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
        <div>
          <TinyPill color="violet">Quiz library</TinyPill>
          <h1 className="display-font mt-5 text-5xl font-black leading-none sm:text-7xl">
            PICK THE <span className="text-violet-300">PACK.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-white/60">
            Search real quiz sets, preview a round, or send the selected pack straight into host control.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link href="/quizzes/new?mode=ai" className="focus-ring inline-flex min-h-14 items-center justify-center gap-2 rounded-[18px] border border-cyan-300/22 bg-cyan-300/10 px-5 font-black text-cyan-100 transition hover:bg-cyan-300/14">
            <Icons.Wand size={18} /> Generate quiz
          </Link>
          <Link href="/quizzes/new" className="glow-button focus-ring inline-flex min-h-14 items-center justify-center gap-2 rounded-[18px] bg-white px-6 font-black text-black">
            <Icons.Plus size={18} /> Create quiz
          </Link>
        </div>
      </div>

      <section className="mt-8 grid gap-4 lg:grid-cols-[1fr_auto] lg:items-stretch">
        <div className="rounded-[24px] border border-white/12 bg-[#0d101a] p-4 shadow-[0_18px_55px_rgba(0,0,0,.24)]">
          <div className="grid gap-3 md:grid-cols-[1fr_210px_170px_150px]">
            <label className="relative block">
              <span className="sr-only">Search quizzes</span>
              <Icons.Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/35" size={18} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search title, category, or vibe..."
                className="focus-ring min-h-13 w-full rounded-[18px] border border-white/10 bg-black/25 py-3 pl-11 pr-4 font-semibold text-white outline-none placeholder:text-white/28"
              />
            </label>
            <Select value={category} onChange={setCategory} label="Filter by category" options={categories} allLabel="All categories" />
            <Select value={difficulty} onChange={(value) => setDifficulty(value as "All" | Difficulty)} label="Filter by difficulty" options={difficulties} allLabel="All difficulties" />
            <Select value={sort} onChange={(value) => setSort(value as (typeof sortOptions)[number])} label="Sort quizzes" options={[...sortOptions]} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:min-w-80">
          <Metric label="Completed" value={resultsCount} />
          <Metric label="Best score" value={bestScore} suffix="%" />
        </div>
      </section>

      {notice && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-[18px] border border-white/12 bg-[#171924] px-5 py-3 text-sm font-bold shadow-2xl" role="status">
          {notice}
        </div>
      )}
      {pendingDelete && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 px-5" role="dialog" aria-modal="true" aria-labelledby="delete-quiz-title">
          <div className="w-full max-w-md rounded-[28px] border border-white/12 bg-[#11131d] p-6 shadow-2xl">
            <span className="grid h-12 w-12 place-items-center rounded-[18px] bg-red-400/10 text-red-200">
              <Icons.Trash size={22} />
            </span>
            <h2 id="delete-quiz-title" className="display-font mt-5 text-3xl font-black">Delete this quiz?</h2>
            <p className="mt-2 text-sm leading-relaxed text-white/55">
              &quot;{pendingDelete.title}&quot; will be removed from this browser library. Built-in quizzes stay safe.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setPendingDelete(null)} className="focus-ring rounded-[16px] border border-white/10 bg-white/5 px-5 py-3 font-black text-white/64 transition hover:bg-white/10 hover:text-white">
                Cancel
              </button>
              <button type="button" onClick={confirmRemove} className="focus-ring rounded-[16px] bg-red-300 px-5 py-3 font-black text-red-950 transition hover:bg-red-200">
                Delete quiz
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mt-7 flex items-center justify-between gap-3">
        <p className="text-sm font-bold text-white/42">
          Showing <span className="text-white/78">{filtered.length}</span> of {quizzes.length} quizzes
        </p>
        {(query || category !== "All" || difficulty !== "All" || sort !== "Popular") && (
          <button type="button" onClick={clearFilters} className="focus-ring rounded-[14px] border border-white/10 bg-white/5 px-3 py-2 text-sm font-bold text-white/58 hover:bg-white/10 hover:text-white">
            Clear filters
          </button>
        )}
      </div>

      {loading ? (
        <div className="mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="min-h-[340px] animate-pulse rounded-[24px] border border-white/8 bg-white/[.035]" />
          ))}
        </div>
      ) : filtered.length ? (
        <div className="mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((quiz, index) => (
            <QuizCard
              key={quiz.id}
              quiz={quiz}
              selected={selectedQuizId === quiz.id}
              index={index}
              onSelect={() => setSelectedQuizId(quiz.id)}
              onDuplicate={() => duplicate(quiz)}
              onRemove={() => requestRemove(quiz)}
            />
          ))}
          <Link href="/quizzes/new" className="focus-ring group grid min-h-[340px] place-items-center rounded-[24px] border border-dashed border-white/15 bg-white/[.02] text-center transition hover:border-violet-300/50 hover:bg-violet-400/5">
            <div>
              <span className="mx-auto grid h-16 w-16 place-items-center rounded-[22px] bg-white/5 text-3xl transition group-hover:scale-105 group-hover:bg-violet-400/15">
                <Icons.Plus />
              </span>
              <strong className="mt-4 block">Start from scratch</strong>
              <small className="mt-2 block text-white/40">Your questions. Your chaos.</small>
            </div>
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid min-h-72 place-items-center rounded-[28px] border border-white/12 bg-[#0d101a] p-8 text-center">
          <div>
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-[20px] bg-white/5 text-cyan-200">
              <Icons.Search size={28} />
            </span>
            <h2 className="display-font mt-5 text-3xl font-black">No quiz pack matches.</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-white/48">
              Clear a filter or create a new set. The room needs something to argue about.
            </p>
            <button type="button" onClick={clearFilters} className="focus-ring mt-6 rounded-[16px] bg-white px-5 py-3 font-black text-black">
              Reset filters
            </button>
          </div>
        </div>
      )}
    </PageShell>
  );
}

function Select({
  label,
  value,
  options,
  allLabel,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly string[];
  allLabel?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label>
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} className="focus-ring min-h-13 w-full rounded-[18px] border border-white/10 bg-black/25 px-4 py-3 font-bold text-white outline-none">
        {options.map((item) => (
          <option key={item} value={item} className="bg-[#171321]">
            {item === "All" ? allLabel ?? item : item}
          </option>
        ))}
      </select>
    </label>
  );
}

function Metric({ label, value, suffix = "" }: { label: string; value: number; suffix?: string }) {
  return (
    <div className="hud-bracketed rounded-[22px] border border-white/10 bg-[#11131d] p-4">
      <small className="text-xs font-black uppercase tracking-[.16em] text-white/35">{label}</small>
      <strong className="mt-1 block text-2xl font-black">
        <AnimatedNumber value={value} suffix={suffix} duration={300} />
      </strong>
    </div>
  );
}

function QuizCard({
  quiz,
  selected,
  index,
  onSelect,
  onDuplicate,
  onRemove,
}: {
  quiz: Quiz;
  selected: boolean;
  index: number;
  onSelect: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const minutes = estimateMinutes(quiz.questions.length);
  return (
    <article
      className={`animate-pop flex min-h-[340px] flex-col overflow-hidden rounded-[24px] border p-5 transition duration-250 sm:p-6 ${
        selected
          ? "border-orange-300/70 bg-orange-400/10 shadow-[0_18px_44px_rgba(255,107,53,.12)]"
          : "border-white/10 bg-[#11131d] hover:-translate-y-1 hover:border-white/22 hover:shadow-[0_18px_44px_rgba(0,0,0,.26)]"
      }`}
      style={{ animationDelay: `${index * 45}ms` }}
    >
      <div className="flex items-start justify-between gap-4">
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-[20px] text-sm font-black" style={{ background: `${quiz.accent}22`, boxShadow: `inset 0 0 0 1px ${quiz.accent}44`, color: quiz.accent }}>
          {quiz.emoji}
        </span>
        <div className="flex flex-wrap justify-end gap-2">
          {selected && <span className="rounded-full border border-orange-300/30 bg-orange-400/12 px-3 py-1.5 text-xs font-bold text-orange-100">Selected</span>}
          <span className="rounded-full border border-white/8 bg-white/5 px-3 py-1.5 text-xs font-bold text-white/48">{quiz.builtIn ? "RoomRoast" : "Your quiz"}</span>
        </div>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-2 text-xs font-black uppercase tracking-wider" style={{ color: quiz.accent }}>
        <span>{quiz.category}</span>
        <span className="text-white/20">/</span>
        <span>{quiz.difficulty}</span>
      </div>
      <h2 className="display-font mt-2 break-words text-3xl font-black leading-none">{cleanTitle(quiz.title)}</h2>
      <p className="mt-3 line-clamp-3 flex-1 text-sm leading-relaxed text-white/50">{quiz.description}</p>
      <div className="mt-5 grid grid-cols-3 gap-2 border-t border-white/8 pt-4">
        <Stat label="Questions" value={String(quiz.questions.length)} />
        <Stat label="Time" value={`${minutes}m`} />
        <Stat label="Guard" value="On" />
      </div>
      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        <Link href={`/quizzes/${quiz.id}/play`} className="focus-ring inline-flex min-h-12 items-center justify-center gap-2 rounded-[14px] border border-white/10 bg-white/5 px-4 font-black text-white transition hover:bg-white/10">
          Preview
        </Link>
        <Link href={`/host?quiz=${quiz.id}`} onClick={onSelect} className="glow-button focus-ring inline-flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-gradient-to-r from-orange-500 to-yellow-300 px-4 font-black text-black">
          Select
        </Link>
      </div>
      <div className="mt-2 flex gap-2">
        {!quiz.builtIn && (
          <>
            <Link href={`/quizzes/${quiz.id}/edit`} className="focus-ring inline-flex min-h-10 flex-1 items-center justify-center rounded-[12px] border border-white/10 bg-white/5 px-3 text-xs font-bold hover:bg-white/10">
              Edit
            </Link>
            <button type="button" onClick={onRemove} className="focus-ring inline-flex min-h-10 flex-1 items-center justify-center rounded-[12px] border border-white/10 bg-white/5 px-3 text-xs font-bold text-red-200 hover:bg-red-400/10">
              Delete
            </button>
          </>
        )}
        <button type="button" onClick={onDuplicate} className="focus-ring inline-flex min-h-10 flex-1 items-center justify-center rounded-[12px] border border-white/10 bg-white/5 px-3 text-xs font-bold hover:bg-white/10">
          Duplicate
        </button>
      </div>
    </article>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <span className="rounded-[14px] border border-white/8 bg-black/18 p-2">
      <small className="block text-[10px] font-black uppercase tracking-[.12em] text-white/30">{label}</small>
      <strong className="mt-1 block text-sm text-white">{value}</strong>
    </span>
  );
}

"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MascotReaction } from "@/components/reactions/mascot-reaction";
import { PageShell } from "@/components/page-shell";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Icons } from "@/components/ui/icons";
import { DEMO_QUIZZES } from "@/lib/quiz-data";
import { deleteQuiz, getQuizzes, getResults, makeId, saveQuiz } from "@/lib/storage";
import type { Difficulty, Quiz } from "@/lib/types";
import { estimateMinutes } from "@/lib/utils";
import styles from "./quizzes.module.css";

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
    }, 0);
    window.addEventListener("roomroast:quizzes", refresh);
    window.addEventListener("roomroast:results", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("roomroast:quizzes", refresh);
      window.removeEventListener("roomroast:results", refresh);
    };
  }, [refresh]);

  useEffect(() => {
    if (!selectedQuizId) return;
    try {
      window.localStorage.setItem("roomroast:selected-quiz", selectedQuizId);
    } catch {
      // The in-memory selection still works when browser storage is unavailable.
    }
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
    toast("A remix was added to your browser library.");
  }

  function confirmRemove() {
    if (!pendingDelete) return;
    deleteQuiz(pendingDelete.id);
    setPendingDelete(null);
    toast("Quiz deleted from this browser.", 1700);
  }

  function clearFilters() {
    setQuery("");
    setCategory("All");
    setDifficulty("All");
    setSort("Popular");
  }

  const filtersActive = Boolean(query || category !== "All" || difficulty !== "All" || sort !== "Popular");

  return (
    <PageShell wide>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}>Quiz library · saved in this browser</span>
          <h1>Find the pack.<span>Start the rivalry.</span></h1>
          <p>Preview a full solo round, remix a RoomRoast starter, or send a selected pack straight into host control.</p>
          <div className={styles.heroActions}>
            <Link href="/quizzes/new" className={styles.primaryAction}><Icons.Plus size={18} />Create a quiz</Link>
            <Link href="/quizzes/new?mode=ai" className={styles.secondaryAction}><Icons.Wand size={18} />Generate an AI draft</Link>
          </div>
        </div>
        <div className={styles.heroVisual} aria-hidden="true">
          <span className={styles.heroGlow} />
          <MascotReaction reaction="celebration" decorative className={styles.heroReaction} sizes="220px" />
          <span className={styles.heroCard}><b>{quizzes.length}</b> packs ready</span>
        </div>
      </header>

      <section className={styles.controlDeck} aria-labelledby="library-controls-title">
        <div className={styles.controlHeading}>
          <div>
            <span className={styles.sectionKicker}>Browse the shelf</span>
            <h2 id="library-controls-title">Choose your next round.</h2>
          </div>
          <div className={styles.metrics}>
            <Metric label="Solo runs" value={resultsCount} />
            <Metric label="Best score" value={bestScore} suffix="%" />
          </div>
        </div>
        <div className={styles.filterGrid}>
          <label className={styles.searchField}>
            <span>Search packs</span>
            <span className={styles.inputWrap}>
              <Icons.Search size={18} />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Title, category, or topic" type="search" />
            </span>
          </label>
          <Select value={category} onChange={setCategory} label="Category" options={categories} allLabel="All categories" />
          <Select value={difficulty} onChange={(value) => setDifficulty(value as "All" | Difficulty)} label="Difficulty" options={difficulties} allLabel="All difficulties" />
          <Select value={sort} onChange={(value) => setSort(value as (typeof sortOptions)[number])} label="Sort by" options={sortOptions} />
        </div>
      </section>

      <div className={styles.resultBar}>
        <p aria-live="polite">Showing <strong>{filtered.length}</strong> of {quizzes.length} quiz packs</p>
        {filtersActive && <button type="button" onClick={clearFilters}>Reset filters</button>}
      </div>

      {notice && <div className={styles.toast} role="status" aria-live="polite"><Icons.Check size={17} />{notice}</div>}
      {pendingDelete && <DeleteQuizDialog quiz={pendingDelete} onCancel={() => setPendingDelete(null)} onConfirm={confirmRemove} />}

      {loading ? (
        <div className={styles.quizGrid} aria-label="Loading quiz packs">
          {Array.from({ length: 6 }).map((_, index) => <div key={index} className={styles.skeleton} />)}
        </div>
      ) : filtered.length ? (
        <div className={styles.quizGrid}>
          {filtered.map((quiz) => (
            <QuizCard
              key={quiz.id}
              quiz={quiz}
              selected={selectedQuizId === quiz.id}
              onSelect={() => setSelectedQuizId(quiz.id)}
              onDuplicate={() => duplicate(quiz)}
              onRemove={() => !quiz.builtIn && setPendingDelete(quiz)}
            />
          ))}
          <Link href="/quizzes/new" className={styles.createCard}>
            <span><Icons.Plus size={26} /></span>
            <strong>Start from scratch</strong>
            <small>Build a pack one question at a time.</small>
          </Link>
        </div>
      ) : (
        <div className={styles.emptyState}>
          <MascotReaction reaction="defeat" decorative className={styles.emptyReaction} sizes="160px" />
          <div>
            <span className={styles.sectionKicker}>No match</span>
            <h2>That pack is hiding.</h2>
            <p>Try a broader search or clear the filters to bring every quiz back.</p>
            <button type="button" onClick={clearFilters}>Show all quiz packs</button>
          </div>
        </div>
      )}
    </PageShell>
  );
}

function Select({ label, value, options, allLabel, onChange }: { label: string; value: string; options: readonly string[]; allLabel?: string; onChange: (value: string) => void }) {
  return (
    <label className={styles.selectField}>
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((item) => <option key={item} value={item}>{item === "All" ? allLabel ?? item : item}</option>)}
      </select>
    </label>
  );
}

function Metric({ label, value, suffix = "" }: { label: string; value: number; suffix?: string }) {
  return (
    <div className={styles.metric}>
      <span>{label}</span>
      <strong><AnimatedNumber value={value} suffix={suffix} duration={300} /></strong>
    </div>
  );
}

function QuizCard({ quiz, selected, onSelect, onDuplicate, onRemove }: { quiz: Quiz; selected: boolean; onSelect: () => void; onDuplicate: () => void; onRemove: () => void }) {
  const minutes = estimateMinutes(quiz.questions.length);
  return (
    <article className={`${styles.quizCard} ${selected ? styles.selectedCard : ""}`} style={{ "--quiz-accent": quiz.accent } as CSSProperties}>
      <div className={styles.cardTopline}>
        <span className={styles.coverMark} aria-hidden="true">{quiz.emoji}</span>
        <div className={styles.cardBadges}>
          {selected && <span className={styles.selectedBadge}><Icons.Check size={13} />Selected</span>}
          <span>{quiz.builtIn ? "RoomRoast starter" : "Your quiz"}</span>
        </div>
      </div>
      <div className={styles.cardMeta}><span>{quiz.category}</span><span>{quiz.difficulty}</span></div>
      <h2>{cleanTitle(quiz.title)}</h2>
      <p>{quiz.description}</p>
      <dl className={styles.cardStats}>
        <div><dt>Questions</dt><dd>{quiz.questions.length}</dd></div>
        <div><dt>Estimate</dt><dd>{minutes} min</dd></div>
        <div><dt>Guard</dt><dd>Available</dd></div>
      </dl>
      <div className={styles.cardActions}>
        <Link href={`/quizzes/${quiz.id}/play`} className={styles.previewAction}><Icons.Play size={16} />Solo preview</Link>
        <Link href={`/host?quiz=${quiz.id}`} onClick={onSelect} className={styles.hostAction}>Host this pack<Icons.ArrowRight size={16} /></Link>
      </div>
      <div className={styles.utilityActions}>
        {!quiz.builtIn && <Link href={`/quizzes/${quiz.id}/edit`}><Icons.Edit size={15} />Edit</Link>}
        <button type="button" onClick={onDuplicate}><Icons.Duplicate size={15} />Duplicate</button>
        {!quiz.builtIn && <button type="button" onClick={onRemove} className={styles.deleteAction}><Icons.Trash size={15} />Delete</button>}
      </div>
    </article>
  );
}

function DeleteQuizDialog({ quiz, onCancel, onConfirm }: { quiz: Quiz; onCancel: () => void; onConfirm: () => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onCancel();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previouslyFocused?.focus();
    };
  }, [onCancel]);

  return (
    <div className={styles.dialogScrim} role="presentation">
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="delete-quiz-title" aria-describedby="delete-quiz-description">
        <span className={styles.dialogIcon}><Icons.Trash size={22} /></span>
        <h2 id="delete-quiz-title">Delete this quiz?</h2>
        <p id="delete-quiz-description">“{quiz.title}” will be removed from this browser. This action does not affect the built-in RoomRoast starters.</p>
        <div>
          <button ref={cancelRef} type="button" onClick={onCancel}>Keep quiz</button>
          <button type="button" onClick={onConfirm} className={styles.confirmDelete}>Delete quiz</button>
        </div>
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { TinyPill } from "@/components/brand";
import { PageShell } from "@/components/page-shell";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Icons } from "@/components/ui/icons";
import { getQuiz, makeId, saveResult } from "@/lib/storage";
import type { Quiz } from "@/lib/types";

const correctRoasts = ["Okay genius, relax.", "You cooked that one.", "Fine. That was actually clean.", "That answer had main-character energy."];
const wrongRoasts = [
  "That answer had confidence but no evidence.",
  "Room temperature IQ moment.",
  "You got roasted by multiple choice.",
  "Bold choice. Tragically incorrect, but bold.",
];

function rankFor(percentage: number) {
  if (percentage >= 90) return "Certified Menace";
  if (percentage >= 75) return "Actually Dangerous";
  if (percentage >= 50) return "Mid but Recoverable";
  if (percentage >= 25) return "Academic Casualty";
  return "Roasted Beyond Recognition";
}

function safeParse<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function QuizRunner({ quizId }: { quizId: string }) {
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [ready, setReady] = useState(false);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<number[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const resultSavedRef = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const loadedQuiz = getQuiz(quizId);
      if (loadedQuiz) {
        const key = `roomroast:solo-draft:${loadedQuiz.id}`;
        const draft = safeParse<{ index: number; answers: number[]; revealed: boolean; completed: boolean } | null>(window.sessionStorage.getItem(key), null);
        setQuiz(loadedQuiz);
        setAnswers(draft?.answers?.length === loadedQuiz.questions.length ? draft.answers : Array(loadedQuiz.questions.length).fill(-1));
        const restoredIndex = draft ? Math.min(draft.index, loadedQuiz.questions.length - 1) : 0;
        setIndex(restoredIndex);
        setRevealed(Boolean(draft?.revealed));
        setCompleted(Boolean(draft?.completed));
        const restoredAnswer = draft?.answers?.[restoredIndex];
        setSelected(typeof restoredAnswer === "number" && restoredAnswer >= 0 ? restoredAnswer : null);
      }
      setReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [quizId]);

  const currentQuestion = quiz?.questions[index];
  const correctCount = useMemo(() => {
    if (!quiz) return 0;
    return quiz.questions.reduce((total, question, questionIndex) => total + (answers[questionIndex] === question.correctIndex ? 1 : 0), 0);
  }, [answers, quiz]);
  const percentage = quiz ? Math.round((correctCount / quiz.questions.length) * 100) : 0;
  const rank = rankFor(percentage);

  useEffect(() => {
    if (!quiz || completed) return;
    window.sessionStorage.setItem(
      `roomroast:solo-draft:${quiz.id}`,
      JSON.stringify({ index, answers, revealed, completed }),
    );
  }, [answers, completed, index, quiz, revealed]);

  useEffect(() => {
    if (!quiz || !completed || resultSavedRef.current) return;
    resultSavedRef.current = true;
    saveResult({
      id: makeId("result"),
      quizId: quiz.id,
      quizTitle: quiz.title,
      completedAt: Date.now(),
      score: correctCount,
      totalQuestions: quiz.questions.length,
      percentage,
      rankTitle: rank,
    });
    window.sessionStorage.removeItem(`roomroast:solo-draft:${quiz.id}`);
  }, [completed, correctCount, percentage, quiz, rank]);

  function submitAnswer() {
    setError("");
    if (selected === null) {
      setError("Pick an answer first. Confidence requires a button click.");
      return;
    }
    setAnswers((current) => current.map((answer, answerIndex) => (answerIndex === index ? selected : answer)));
    setRevealed(true);
  }

  function nextQuestion() {
    if (!quiz) return;
    if (index >= quiz.questions.length - 1) {
      setCompleted(true);
      return;
    }
    const nextIndex = index + 1;
    setIndex(nextIndex);
    setSelected(answers[nextIndex] >= 0 ? answers[nextIndex] : null);
    setRevealed(false);
    setError("");
  }

  function retry() {
    if (!quiz) return;
    const nextAnswers = Array(quiz.questions.length).fill(-1);
    setIndex(0);
    setAnswers(nextAnswers);
    setSelected(null);
    setRevealed(false);
    setCompleted(false);
    resultSavedRef.current = false;
    setError("");
    setCopied(false);
    window.sessionStorage.removeItem(`roomroast:solo-draft:${quiz.id}`);
  }

  async function shareResult() {
    if (!quiz) return;
    const text = `I scored ${percentage}% on "${quiz.title}" in RoomRoast - ${rank}.`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copy your result:", text);
    }
  }

  if (!ready) {
    return (
      <PageShell>
        <div className="mx-auto h-[520px] max-w-4xl animate-pulse rounded-[2rem] bg-white/5" />
      </PageShell>
    );
  }

  if (!quiz || !currentQuestion) {
    return (
      <PageShell>
        <div className="mx-auto max-w-2xl text-center">
          <TinyPill color="orange">Quiz missing</TinyPill>
          <h1 className="display-font mt-5 text-5xl font-black">That quiz left the room.</h1>
          <p className="mt-4 text-white/45">It may have been deleted or your localStorage changed.</p>
          <Link href="/quizzes" className="glow-button focus-ring mt-8 inline-flex min-h-14 items-center rounded-2xl bg-white px-6 font-black text-black">
            Back to library
          </Link>
        </div>
      </PageShell>
    );
  }

  if (completed) {
    const total = quiz.questions.length;
    return (
      <PageShell>
        <section className="mx-auto max-w-4xl text-center">
          <motion.div initial={{ opacity: 0, scale: 0.96, y: 16 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ duration: 0.45, ease: "easeOut" }} className="glass rounded-[2.4rem] p-6 sm:p-10">
            <TinyPill color={percentage >= 75 ? "mint" : percentage >= 50 ? "violet" : "orange"}>{quiz.category} complete</TinyPill>
            <h1 className="display-font mt-5 break-words text-5xl font-black sm:text-7xl">{rank}</h1>
            <div className="hud-bracketed mx-auto mt-8 grid h-44 w-44 place-items-center rounded-[28px] border border-orange-300/25 bg-orange-400/10 shadow-[0_0_80px_rgba(255,107,53,.2)]">
              <div>
                <strong className="mono-font block text-5xl font-black text-orange-200">
                  <AnimatedNumber value={percentage} suffix="%" duration={720} />
                </strong>
                <small className="mt-1 block text-xs font-black uppercase tracking-[.18em] text-white/35">Final score</small>
              </div>
            </div>
            <p className="mx-auto mt-6 max-w-xl text-white/52">
              You got <strong className="text-white">{correctCount}</strong> of <strong className="text-white">{total}</strong> right. Strongest topic:{" "}
              <strong className="text-cyan-200">{quiz.category}</strong>. Weakest topic: <strong className="text-orange-200">{percentage >= 90 ? "Nothing obvious" : quiz.category}</strong>.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <button type="button" onClick={retry} className="focus-ring rounded-2xl border border-white/10 bg-white/5 px-6 py-4 font-black text-white transition hover:bg-white/10">
                Retry quiz
              </button>
              <Link href="/quizzes" className="focus-ring rounded-2xl border border-white/10 bg-white/5 px-6 py-4 font-black text-white transition hover:bg-white/10">
                Back to library
              </Link>
              <button type="button" onClick={shareResult} className="glow-button focus-ring rounded-2xl bg-gradient-to-r from-orange-500 to-yellow-400 px-6 py-4 font-black text-black">
                {copied ? "Copied" : "Share result"}
              </button>
            </div>
          </motion.div>
        </section>
      </PageShell>
    );
  }

  const selectedAnswer = selected;
  const isCorrect = selectedAnswer === currentQuestion.correctIndex;
  const roast = (isCorrect ? correctRoasts : wrongRoasts)[(index + (selectedAnswer ?? 0)) % (isCorrect ? correctRoasts.length : wrongRoasts.length)];
  const progress = ((index + (revealed ? 1 : 0)) / quiz.questions.length) * 100;

  return (
    <PageShell>
      <section className="mx-auto max-w-5xl">
        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <TinyPill color="violet">
              Question {index + 1} of {quiz.questions.length}
            </TinyPill>
            <h1 className="display-font mt-4 break-words text-4xl font-black sm:text-6xl">{quiz.title}</h1>
          </div>
          <Link href="/quizzes" className="focus-ring inline-flex items-center justify-center rounded-2xl border border-white/10 bg-white/5 px-5 py-3 text-sm font-black text-white/70 transition hover:bg-white/10 hover:text-white">
            Exit quiz
          </Link>
        </div>

        <div className="mb-6 overflow-hidden rounded-full bg-white/8">
          <div className="h-2 rounded-full bg-gradient-to-r from-violet-500 via-orange-400 to-yellow-300 transition-[width] duration-500" style={{ width: `${progress}%` }} />
        </div>

        <motion.article key={currentQuestion.id} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: "easeOut" }} className="glass rounded-[2.2rem] p-5 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="mono-font rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-black uppercase tracking-[.18em] text-white/45">{quiz.difficulty}</span>
            <span className="inline-flex items-center gap-2 rounded-full border border-orange-300/15 bg-orange-400/8 px-3 py-1.5 text-xs font-bold text-orange-100">
              <Icons.Clock size={14} /> Suggested {currentQuestion.timeLimit}s
            </span>
          </div>
          <h2 className="mt-6 break-words text-3xl font-black leading-tight text-white sm:text-5xl">{currentQuestion.prompt}</h2>

          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            {currentQuestion.choices.map((choice, choiceIndex) => {
              const selectedChoice = selectedAnswer === choiceIndex;
              const correctChoice = revealed && choiceIndex === currentQuestion.correctIndex;
              const wrongChoice = revealed && selectedChoice && !correctChoice;
              return (
                <button
                  type="button"
                  key={`${currentQuestion.id}-${choiceIndex}`}
                  onClick={() => !revealed && setSelected(choiceIndex)}
                  disabled={revealed}
                  aria-pressed={selectedChoice}
                  className={`focus-ring answer-reveal-card min-h-20 rounded-2xl border p-4 text-left font-black transition-all ${correctChoice ? "is-correct" : revealed ? "is-wrong" : ""} ${
                    correctChoice
                      ? "border-teal-300/70 bg-teal-400/15 text-teal-50 shadow-[0_0_34px_rgba(45,212,191,.12)]"
                      : wrongChoice
                        ? "border-red-300/60 bg-red-400/12 text-red-50"
                        : selectedChoice
                          ? "scale-[1.01] border-orange-300/75 bg-orange-400/12 text-white"
                          : "border-white/10 bg-white/[.035] text-white/70 hover:-translate-y-0.5 hover:border-white/25 hover:bg-white/[.06]"
                  }`}
                >
                  <span className="mr-3 inline-grid h-8 w-8 place-items-center rounded-xl bg-black/25 text-xs text-white/60">{String.fromCharCode(65 + choiceIndex)}</span>
                  <span className="break-words">{choice}</span>
                </button>
              );
            })}
          </div>

          {error && (
            <div role="alert" className="animate-shake mt-5 rounded-2xl border border-red-400/25 bg-red-400/10 p-4 text-sm font-bold text-red-200">
              {error}
            </div>
          )}

          {revealed && (
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className={`mt-6 rounded-2xl border p-5 ${isCorrect ? "border-teal-300/25 bg-teal-400/8" : "border-orange-300/25 bg-orange-400/8"}`}>
              <p className="text-xs font-black uppercase tracking-[.18em] text-white/35">{isCorrect ? "Correct" : "Roast feedback"}</p>
              <h3 className="mt-2 text-2xl font-black">{roast}</h3>
              {currentQuestion.explanation && <p className="mt-3 text-sm leading-relaxed text-white/52">{currentQuestion.explanation}</p>}
            </motion.div>
          )}

          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-end">
            {!revealed ? (
              <button type="button" onClick={submitAnswer} className="glow-button focus-ring min-h-14 rounded-2xl bg-gradient-to-r from-orange-500 to-yellow-400 px-6 font-black text-black">
                Lock answer
              </button>
            ) : (
              <button type="button" onClick={nextQuestion} className="glow-button focus-ring min-h-14 rounded-2xl bg-white px-6 font-black text-black">
                {index >= quiz.questions.length - 1 ? "See results" : "Next question"} <Icons.ArrowRight size={17} />
              </button>
            )}
          </div>
        </motion.article>
      </section>
    </PageShell>
  );
}

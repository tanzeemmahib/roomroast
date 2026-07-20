"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { MascotReaction } from "@/components/reactions/mascot-reaction";
import { PageShell } from "@/components/page-shell";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Icons } from "@/components/ui/icons";
import { getQuiz, makeId, saveResult } from "@/lib/storage";
import type { Quiz } from "@/lib/types";
import styles from "./quiz-runner.module.css";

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
    window.sessionStorage.setItem(`roomroast:solo-draft:${quiz.id}`, JSON.stringify({ index, answers, revealed, completed }));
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
      setError("Choose an answer before locking the round.");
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
    return <PageShell><div className={styles.loading} aria-label="Loading solo quiz" /></PageShell>;
  }

  if (!quiz || !currentQuestion) {
    return (
      <PageShell>
        <section className={styles.missingState}>
          <MascotReaction reaction="defeat" decorative className={styles.missingReaction} sizes="180px" />
          <div><span className={styles.eyebrow}>Quiz missing</span><h1>That pack left the room.</h1><p>It may have been deleted, or this browser’s local library may have changed.</p><Link href="/quizzes"><Icons.ArrowLeft size={17} />Back to the library</Link></div>
        </section>
      </PageShell>
    );
  }

  if (completed) {
    const total = quiz.questions.length;
    const reaction = percentage >= 50 ? "celebration" : "defeat";
    return (
      <PageShell>
        <section className={styles.results} aria-labelledby="solo-result-title">
          <div className={styles.resultHero}>
            <div className={styles.resultCopy}>
              <span className={styles.eyebrow}>{quiz.category} · solo run complete</span>
              <h1 id="solo-result-title">{rank}</h1>
              <p>You answered <strong>{correctCount}</strong> of <strong>{total}</strong> questions correctly. This result is saved to this browser’s local history.</p>
            </div>
            <div className={styles.resultVisual}>
              <span className={styles.resultGlow} />
              <MascotReaction reaction={reaction} decorative className={styles.resultReaction} sizes="220px" />
            </div>
          </div>

          <div className={styles.resultScore}>
            <div><span>Final score</span><strong><AnimatedNumber value={percentage} suffix="%" duration={720} /></strong></div>
            <dl>
              <div><dt>Correct</dt><dd>{correctCount}/{total}</dd></div>
              <div><dt>Difficulty</dt><dd>{quiz.difficulty}</dd></div>
              <div><dt>Saved to</dt><dd>This browser</dd></div>
            </dl>
          </div>

          <div className={styles.resultActions}>
            <button type="button" onClick={retry}><Icons.RotateCcw size={17} />Retry quiz</button>
            <Link href="/quizzes"><Icons.Library size={17} />Quiz library</Link>
            <button type="button" onClick={shareResult} className={styles.shareButton}>{copied ? <><Icons.Check size={17} />Copied</> : <><Icons.Copy size={17} />Copy result</>}</button>
          </div>
        </section>
      </PageShell>
    );
  }

  const selectedAnswer = selected;
  const isCorrect = selectedAnswer === currentQuestion.correctIndex;
  const roast = (isCorrect ? correctRoasts : wrongRoasts)[(index + (selectedAnswer ?? 0)) % (isCorrect ? correctRoasts.length : wrongRoasts.length)];
  const progress = ((index + (revealed ? 1 : 0)) / quiz.questions.length) * 100;

  return (
    <PageShell wide>
      <section className={styles.runner} aria-labelledby="quiz-title">
        <header className={styles.roundHeader}>
          <div>
            <Link href="/quizzes" className={styles.exitLink}><Icons.ArrowLeft size={16} />Exit solo preview</Link>
            <span className={styles.eyebrow}>Question {index + 1} of {quiz.questions.length}</span>
            <h1 id="quiz-title">{quiz.title}</h1>
          </div>
          <div className={styles.roundMeta}><span>{quiz.category}</span><span>{quiz.difficulty}</span></div>
        </header>

        <div className={styles.progressBlock}>
          <div><span>Round progress</span><strong>{Math.round(progress)}%</strong></div>
          <div className={styles.progressTrack} role="progressbar" aria-label="Quiz progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}><span style={{ width: `${progress}%` }} /></div>
        </div>

        <div className={styles.gameplayGrid}>
          <article key={currentQuestion.id} className={styles.questionPaper}>
            <div className={styles.questionTopline}>
              <span>Make your pick</span>
              <span><Icons.Clock size={15} />Suggested {currentQuestion.timeLimit}s</span>
            </div>
            <h2>{currentQuestion.prompt}</h2>

            <div className={styles.answers}>
              {currentQuestion.choices.map((choice, choiceIndex) => {
                const selectedChoice = selectedAnswer === choiceIndex;
                const correctChoice = revealed && choiceIndex === currentQuestion.correctIndex;
                const wrongChoice = revealed && selectedChoice && !correctChoice;
                const stateClass = correctChoice ? styles.correctAnswer : wrongChoice ? styles.wrongAnswer : selectedChoice ? styles.selectedAnswer : revealed ? styles.dimmedAnswer : "";
                return (
                  <button key={`${currentQuestion.id}-${choiceIndex}`} type="button" onClick={() => !revealed && setSelected(choiceIndex)} disabled={revealed} aria-pressed={selectedChoice} className={stateClass}>
                    <span className={styles.answerLetter}>{String.fromCharCode(65 + choiceIndex)}</span>
                    <span className={styles.answerText}>{choice}</span>
                    {correctChoice && <span className={styles.answerState}><Icons.Check size={15} />Correct answer</span>}
                    {wrongChoice && <span className={styles.answerState}><Icons.X size={15} />Your answer</span>}
                    {selectedChoice && !revealed && <span className={styles.selectedCheck}><Icons.Check size={16} /><span className="sr-only">Selected</span></span>}
                  </button>
                );
              })}
            </div>

            {error && <div role="alert" className={styles.answerError}><Icons.AlertCircle size={17} />{error}</div>}

            {revealed && (
              <div className={`${styles.feedback} ${isCorrect ? styles.feedbackCorrect : styles.feedbackWrong}`} role="status" aria-live="polite">
                <span>{isCorrect ? "Correct" : "Roast feedback"}</span>
                <h3>{roast}</h3>
                {currentQuestion.explanation && <p>{currentQuestion.explanation}</p>}
              </div>
            )}

            <div className={styles.lockRow}>
              {!revealed ? <button type="button" onClick={submitAnswer} className={styles.lockButton}>Lock answer<Icons.ArrowRight size={18} /></button> : <button type="button" onClick={nextQuestion} className={styles.nextButton}>{index >= quiz.questions.length - 1 ? "See results" : "Next question"}<Icons.ArrowRight size={18} /></button>}
            </div>
          </article>

          <aside className={styles.roundRail}>
            <span className={styles.railLabel}>Solo round status</span>
            <div className={styles.railScore}><span>Correct so far</span><strong>{correctCount}<small>/{quiz.questions.length}</small></strong></div>
            <dl>
              <div><dt>Answer</dt><dd>{revealed ? (isCorrect ? "Correct" : "Incorrect") : selectedAnswer === null ? "Not selected" : `Choice ${String.fromCharCode(65 + selectedAnswer)}`}</dd></div>
              <div><dt>Timer</dt><dd>Suggestion only</dd></div>
              <div><dt>Draft</dt><dd>Session saved</dd></div>
            </dl>
            <div className={styles.railNote}><Icons.Clock size={17} /><p><b>No countdown is running.</b> The time shown on the question is the host recommendation for a live room.</p></div>
          </aside>
        </div>
      </section>
    </PageShell>
  );
}

"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { PageShell, FieldLabel, inputClass } from "./page-shell";
import { TinyPill } from "./brand";
import { Icons } from "@/components/ui/icons";
import type { AIQuizGenerationResponse, AIQuizTone } from "@/lib/ai-quiz/contracts";
import { getQuiz, makeId, saveQuiz } from "@/lib/storage";
import type { Difficulty, Quiz, QuizQuestion } from "@/lib/types";

const tones: AIQuizTone[] = ["Chill", "Spicy", "Menace", "Teacher Mode"];

const generationErrorMessages: Partial<Record<Extract<AIQuizGenerationResponse, { ok: false }>["error"]["code"], string>> = {
  AI_QUIZ_RATE_LIMITED: "Too many drafts were requested. Give it a moment, then try again.",
  AI_QUIZ_TIMEOUT: "That draft took too long. Try again with a clearer topic.",
  AI_QUIZ_CONFIGURATION: "AI quiz generation is not configured yet.",
  AI_QUIZ_INVALID_OUTPUT: "The draft did not pass validation. Try a clearer or narrower topic.",
  AI_QUIZ_ABORTED: "Generation canceled. You can retry whenever you are ready.",
};

const newQuestion = (id = makeId("q")): QuizQuestion => ({
  id,
  prompt: "",
  choices: ["", "", "", ""],
  correctIndex: 0,
  explanation: "",
  timeLimit: 15,
});

export function QuizEditor({ quizId, mode = "manual" }: { quizId?: string; mode?: "manual" | "ai" }) {
  const router = useRouter();
  const [builderMode, setBuilderMode] = useState<"manual" | "ai">(quizId ? "manual" : mode);
  const [quiz, setQuiz] = useState<Quiz>({ id: "draft", title: "", description: "", category: "", difficulty: "Medium", emoji: "RR", accent: "#8b5cf6", questions: [newQuestion("q_initial")] });
  const [ready, setReady] = useState(!quizId);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [generatedNotice, setGeneratedNotice] = useState("");
  const [topic, setTopic] = useState("");
  const [generatorDifficulty, setGeneratorDifficulty] = useState<Difficulty>("Medium");
  const [questionCount, setQuestionCount] = useState(5);
  const [tone, setTone] = useState<AIQuizTone>("Spicy");
  const [generating, setGenerating] = useState(false);
  const generatingRef = useRef(false);
  const generationController = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!quizId) return;
    const timer = window.setTimeout(() => {
      const existing = getQuiz(quizId);
      if (existing && !existing.builtIn) setQuiz(existing);
      else setError("That editable quiz could not be found.");
      setReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [quizId]);

  useEffect(() => () => {
    generatingRef.current = false;
    const controller = generationController.current;
    generationController.current = null;
    controller?.abort();
  }, []);

  function updateQuestion(index: number, patch: Partial<QuizQuestion>) {
    setQuiz((current) => ({
      ...current,
      questions: current.questions.map((question, questionIndex) => (questionIndex === index ? { ...question, ...patch } : question)),
    }));
  }

  function updateChoice(questionIndex: number, choiceIndex: number, value: string) {
    const choices = [...quiz.questions[questionIndex].choices] as QuizQuestion["choices"];
    choices[choiceIndex] = value;
    updateQuestion(questionIndex, { choices });
  }

  function removeQuestion(index: number) {
    if (quiz.questions.length === 1) {
      setError("A quiz needs at least one question.");
      return;
    }
    setQuiz((current) => ({ ...current, questions: current.questions.filter((_, questionIndex) => questionIndex !== index) }));
  }

  async function generateDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (generatingRef.current) return;
    setError("");
    setGeneratedNotice("");
    if (topic.trim().length < 2) {
      setError("Give the generator a real topic first.");
      return;
    }
    generatingRef.current = true;
    setGenerating(true);
    const controller = new AbortController();
    generationController.current = controller;
    try {
      const response = await fetch("/api/quiz-generator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        signal: controller.signal,
        body: JSON.stringify({ topic, difficulty: generatorDifficulty, questionCount, tone }),
      });
      const result = await response.json() as AIQuizGenerationResponse;
      if (generationController.current !== controller) return;
      if (!result.ok) {
        setError(generationErrorMessages[result.error.code] || "Quiz generation is temporarily unavailable. Please try again.");
        return;
      }
      const firstQuestion = result.quiz.questions[0];
      setQuiz({
        id: "draft",
        title: result.quiz.title,
        description: result.quiz.description,
        category: firstQuestion?.category || "General Knowledge",
        difficulty: generatorDifficulty,
        emoji: "AI",
        accent: "#35d7dc",
        builtIn: false,
        questions: result.quiz.questions.map((question) => ({
          id: question.id,
          prompt: question.questionText,
          choices: question.choices,
          correctIndex: question.answerIndex,
          explanation: question.explanation,
          timeLimit: question.difficulty === "Easy" ? 18 : question.difficulty === "Hard" ? 12 : 15,
        })),
      });
      setBuilderMode("manual");
      setGeneratedNotice(result.source === "development-mock"
        ? "Development mock draft generated. Review it, tweak anything, then save."
        : "AI draft generated. Review every fact, tweak anything, then save.");
    } catch (requestError) {
      if (generationController.current !== controller) return;
      setError(requestError instanceof DOMException && requestError.name === "AbortError"
        ? "Generation canceled. You can retry whenever you are ready."
        : "Quiz generation is temporarily unavailable. Please try again.");
    } finally {
      if (generationController.current === controller) {
        generationController.current = null;
        generatingRef.current = false;
        setGenerating(false);
      }
    }
  }

  function submit() {
    setError("");
    if (quiz.title.trim().length < 3) {
      setError("Give your quiz a title with at least three characters.");
      return;
    }
    if (!quiz.description.trim() || !quiz.category.trim()) {
      setError("Add a description and category so players know what they are walking into.");
      return;
    }
    if (!quiz.questions.length) {
      setError("Add at least one question before saving.");
      return;
    }
    const incomplete = quiz.questions.find((question) => !question.prompt.trim() || question.choices.some((choice) => !choice.trim()));
    if (incomplete) {
      setError("Every question needs a prompt and all four answer choices.");
      return;
    }
    saveQuiz({
      ...quiz,
      id: quiz.id === "draft" ? makeId("quiz") : quiz.id,
      title: quiz.title.trim(),
      description: quiz.description.trim(),
      category: quiz.category.trim(),
      builtIn: false,
    });
    setSaved(true);
    window.setTimeout(() => router.push("/quizzes"), 700);
  }

  if (!ready) return <PageShell><div className="mx-auto h-80 max-w-3xl animate-pulse rounded-[2rem] bg-white/5" /></PageShell>;

  return (
    <PageShell>
      <div className="mx-auto max-w-3xl">
        <TinyPill color="violet">Quiz workshop</TinyPill>
        <h1 className="display-font mt-5 text-5xl font-black sm:text-7xl">
          {quizId ? "TUNE THE" : "BUILD A"} <span className="text-violet-300">BRAIN BURNER.</span>
        </h1>
        <p className="mt-3 text-white/48">Four choices. One truth. Infinite opportunities for confident mistakes.</p>

        {!quizId && (
          <div className="mt-7 grid gap-3 rounded-[1.5rem] border border-white/10 bg-white/[.035] p-2 sm:grid-cols-2">
            <button type="button" onClick={() => setBuilderMode("manual")} className={`focus-ring rounded-2xl px-4 py-3 font-black transition ${builderMode === "manual" ? "bg-white text-black" : "text-white/45 hover:bg-white/5 hover:text-white"}`}>
              Manual builder
            </button>
            <button type="button" onClick={() => setBuilderMode("ai")} className={`focus-ring rounded-2xl px-4 py-3 font-black transition ${builderMode === "ai" ? "bg-cyan-300 text-black" : "text-white/45 hover:bg-white/5 hover:text-white"}`}>
              Generate with AI
            </button>
          </div>
        )}

        {builderMode === "ai" && !quizId && (
          <form onSubmit={generateDraft} aria-busy={generating} className="glass mt-8 rounded-[2rem] p-5 sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <FieldLabel>AI quiz generator</FieldLabel>
                <h2 className="display-font text-3xl font-black">Forge a draft.</h2>
                <p className="mt-2 text-sm text-white/42">The draft stays editable before saving. Review generated facts before hosting.</p>
              </div>
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-cyan-400/10 text-cyan-200">
                <Icons.Wand />
              </span>
            </div>
            <label className="mt-6 block">
              <FieldLabel>Topic</FieldLabel>
              <input value={topic} onChange={(event) => setTopic(event.target.value)} maxLength={120} placeholder="Space, world history, video games..." className={inputClass} />
            </label>
            <div className="mt-5 grid gap-5 sm:grid-cols-3">
              <label>
                <FieldLabel>Difficulty</FieldLabel>
                <select value={generatorDifficulty} onChange={(event) => setGeneratorDifficulty(event.target.value as Difficulty)} className={inputClass}>
                  {["Easy", "Medium", "Hard"].map((value) => <option key={value} value={value} className="bg-[#171321]">{value}</option>)}
                </select>
              </label>
              <label>
                <FieldLabel>Questions</FieldLabel>
                <select value={questionCount} onChange={(event) => setQuestionCount(Number(event.target.value))} className={inputClass}>
                  {[5, 8, 10].map((value) => <option key={value} value={value} className="bg-[#171321]">{value}</option>)}
                </select>
              </label>
              <label>
                <FieldLabel>Tone</FieldLabel>
                <select value={tone} onChange={(event) => setTone(event.target.value as AIQuizTone)} className={inputClass}>
                  {tones.map((value) => <option key={value} value={value} className="bg-[#171321]">{value}</option>)}
                </select>
              </label>
            </div>
            <button disabled={generating} className="glow-button focus-ring mt-7 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-violet-400 font-black text-black disabled:cursor-wait disabled:opacity-60">
              {generating ? "Generating draft..." : "Generate editable draft"}
            </button>
            <span className="sr-only" role="status">{generating ? "Generating quiz draft." : ""}</span>
            {generating && (
              <button type="button" onClick={() => generationController.current?.abort()} className="focus-ring mt-3 min-h-11 w-full rounded-xl text-sm font-bold text-white/50 transition hover:bg-white/5 hover:text-white">
                Cancel generation
              </button>
            )}
          </form>
        )}

        {generatedNotice && (
          <div className="auth-notice success mt-6" role="status">
            <Icons.Check size={17} />
            {generatedNotice}
          </div>
        )}

        <section className="glass mt-8 rounded-[2rem] p-5 sm:p-8">
          <div className="grid gap-5 sm:grid-cols-[1fr_150px]">
            <label>
              <FieldLabel>Quiz title</FieldLabel>
              <input value={quiz.title} onChange={(event) => setQuiz({ ...quiz, title: event.target.value })} placeholder="Intro to Tiny Dinosaurs" className={inputClass} />
            </label>
            <label>
              <FieldLabel>Cover mark</FieldLabel>
              <input value={quiz.emoji} onChange={(event) => setQuiz({ ...quiz, emoji: event.target.value.slice(0, 4) })} className={`${inputClass} text-center text-xl`} />
            </label>
          </div>
          <label className="mt-5 block">
            <FieldLabel>Description</FieldLabel>
            <textarea rows={3} value={quiz.description} onChange={(event) => setQuiz({ ...quiz, description: event.target.value })} placeholder="Tell players what this set is about..." className={`${inputClass} resize-none`} />
          </label>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <label>
              <FieldLabel>Category</FieldLabel>
              <input value={quiz.category} onChange={(event) => setQuiz({ ...quiz, category: event.target.value })} placeholder="Science" className={inputClass} />
            </label>
            <label>
              <FieldLabel>Difficulty</FieldLabel>
              <select value={quiz.difficulty} onChange={(event) => setQuiz({ ...quiz, difficulty: event.target.value as Difficulty })} className={inputClass}>
                {["Easy", "Medium", "Hard"].map((value) => <option key={value} value={value} className="bg-[#171321]">{value}</option>)}
              </select>
            </label>
          </div>
        </section>

        <div className="mt-9 flex items-center justify-between gap-4">
          <div>
            <h2 className="display-font text-3xl font-black">Questions</h2>
            <p className="mt-1 text-sm text-white/35">{quiz.questions.length} in this set</p>
          </div>
          <button type="button" onClick={() => setQuiz((current) => ({ ...current, questions: [...current.questions, newQuestion()] }))} className="focus-ring rounded-2xl border border-white/10 bg-white/5 px-5 py-3 text-sm font-black transition hover:bg-white/10">
            + Add question
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {quiz.questions.map((question, index) => (
            <section key={question.id} className="glass animate-pop rounded-[2rem] p-5 sm:p-7">
              <div className="flex items-center justify-between gap-3">
                <span className="mono-font text-xs font-black uppercase tracking-[.18em] text-orange-300">Question {String(index + 1).padStart(2, "0")}</span>
                <button type="button" onClick={() => removeQuestion(index)} className="focus-ring rounded-xl px-3 py-2 text-xs font-bold text-white/38 transition hover:bg-red-400/10 hover:text-red-200">
                  Remove
                </button>
              </div>
              <label className="mt-4 block">
                <FieldLabel>Prompt</FieldLabel>
                <textarea rows={2} value={question.prompt} onChange={(event) => updateQuestion(index, { prompt: event.target.value })} placeholder="What fact will separate legends from guessers?" className={`${inputClass} resize-none text-lg font-bold`} />
              </label>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {question.choices.map((choice, choiceIndex) => (
                  <label key={choiceIndex} className={`flex items-center gap-3 rounded-2xl border p-2 transition ${question.correctIndex === choiceIndex ? "border-teal-400/50 bg-teal-400/8" : "border-white/8 bg-black/15"}`}>
                    <input type="radio" name={`correct-${question.id}`} checked={question.correctIndex === choiceIndex} onChange={() => updateQuestion(index, { correctIndex: choiceIndex })} className="ml-2 accent-teal-400" aria-label={`Mark choice ${choiceIndex + 1} correct`} />
                    <input value={choice} onChange={(event) => updateChoice(index, choiceIndex, event.target.value)} placeholder={`Choice ${String.fromCharCode(65 + choiceIndex)}`} className="min-w-0 flex-1 bg-transparent py-2 outline-none placeholder:text-white/22" />
                  </label>
                ))}
              </div>
              <div className="mt-5 grid gap-4 sm:grid-cols-[1fr_150px]">
                <label>
                  <FieldLabel>Explanation · optional</FieldLabel>
                  <input value={question.explanation ?? ""} onChange={(event) => updateQuestion(index, { explanation: event.target.value })} placeholder="Why is that the right answer?" className={inputClass} />
                </label>
                <label>
                  <FieldLabel>Time limit</FieldLabel>
                  <select value={question.timeLimit} onChange={(event) => updateQuestion(index, { timeLimit: Number(event.target.value) })} className={inputClass}>
                    {[8, 10, 12, 15, 20, 30].map((value) => <option key={value} value={value} className="bg-[#171321]">{value} sec</option>)}
                  </select>
                </label>
              </div>
            </section>
          ))}
        </div>
        {error && <div role="alert" className="animate-shake mt-6 rounded-2xl border border-red-400/25 bg-red-400/10 p-4 text-sm font-bold text-red-200">{error}</div>}
        <div className="sticky bottom-4 z-30 mt-8 flex gap-3 rounded-[1.4rem] border border-white/10 bg-[#12101d]/90 p-3 shadow-2xl backdrop-blur-xl">
          <button type="button" onClick={() => router.push("/quizzes")} className="focus-ring min-h-14 rounded-xl px-5 font-bold text-white/50 transition hover:text-white">
            Cancel
          </button>
          <button type="button" onClick={submit} className="glow-button focus-ring min-h-14 flex-1 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-400 font-black text-white">
            {saved ? "Saved" : quizId ? "Save changes" : "Save quiz"}
          </button>
        </div>
      </div>
    </PageShell>
  );
}

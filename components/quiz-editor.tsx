"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { PageShell } from "@/components/page-shell";
import { MascotReaction } from "@/components/reactions/mascot-reaction";
import { Icons } from "@/components/ui/icons";
import type { AIQuizGenerationResponse, AIQuizTone } from "@/lib/ai-quiz/contracts";
import { supabase } from "@/lib/supabase";
import { getQuiz, makeId, saveQuiz } from "@/lib/storage";
import type { Difficulty, Quiz, QuizQuestion } from "@/lib/types";
import styles from "./quiz-editor.module.css";

const tones: AIQuizTone[] = ["Chill", "Spicy", "Menace", "Teacher Mode"];

const generationErrorMessages: Partial<Record<Extract<AIQuizGenerationResponse, { ok: false }>["error"]["code"], string>> = {
  AI_QUIZ_UNAUTHORIZED: "Your session expired. Sign in before trying again.",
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
  const errorRef = useRef<HTMLDivElement>(null);
  const [builderMode, setBuilderMode] = useState<"manual" | "ai">(quizId ? "manual" : mode);
  const [quiz, setQuiz] = useState<Quiz>({ id: "draft", title: "", description: "", category: "", difficulty: "Medium", emoji: "RR", accent: "#8b5cf6", questions: [newQuestion("q_initial")] });
  const [ready, setReady] = useState(!quizId);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [generatedNotice, setGeneratedNotice] = useState("");
  const [pendingRemove, setPendingRemove] = useState<number | null>(null);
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
      else setError("That editable quiz could not be found in this browser.");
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

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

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
    setPendingRemove(null);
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
      setError("Add a topic with at least two characters before generating a draft.");
      return;
    }
    generatingRef.current = true;
    setGenerating(true);
    const controller = new AbortController();
    generationController.current = controller;
    try {
      const { data: authData, error: authError } = supabase
        ? await supabase.auth.getSession()
        : { data: { session: null }, error: new Error("Supabase is unavailable") };
      if (generationController.current !== controller) return;
      const accessToken = authData.session?.access_token;
      if (authError || !accessToken) {
        setError("Sign in to generate questions with AI.");
        return;
      }
      const response = await fetch("/api/quiz-generator", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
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

  if (!ready) {
    return <PageShell><div className={styles.loading} aria-label="Loading quiz editor" /></PageShell>;
  }

  const completeQuestions = quiz.questions.filter((question) => question.prompt.trim() && question.choices.every((choice) => choice.trim())).length;
  const completion = Math.round((completeQuestions / Math.max(1, quiz.questions.length)) * 100);

  return (
    <PageShell wide>
      <div className={styles.editor}>
        <header className={styles.header}>
          <div className={styles.headerCopy}>
            <Link href="/quizzes" className={styles.backLink}><Icons.ArrowLeft size={16} />Quiz library</Link>
            <span className={styles.eyebrow}>{quizId ? "Edit quiz" : builderMode === "ai" ? "AI-assisted draft" : "Manual quiz builder"}</span>
            <h1>{quizId ? "Tune the pack." : builderMode === "ai" ? "Forge a first draft." : "Build the next room debate."}</h1>
            <p>{builderMode === "ai" && !quizId ? "Choose a topic and tone. RoomRoast securely generates a structured draft, then hands every field back to you for review." : "Shape the setup, mark one correct answer per question, and save the finished pack to this browser."}</p>
          </div>
          <div className={styles.headerArt} aria-hidden="true">
            <MascotReaction reaction={builderMode === "ai" ? "blush" : "celebration"} decorative className={styles.headerReaction} sizes="190px" />
          </div>
        </header>

        {!quizId && (
          <div className={styles.modeSwitch} role="group" aria-label="Choose builder mode">
            <button type="button" onClick={() => { setBuilderMode("manual"); setError(""); }} aria-pressed={builderMode === "manual"} className={builderMode === "manual" ? styles.modeActive : undefined}>
              <Icons.Edit size={17} /><span><b>Manual builder</b><small>Write every field yourself</small></span>
            </button>
            <button type="button" onClick={() => { setBuilderMode("ai"); setError(""); }} aria-pressed={builderMode === "ai"} className={builderMode === "ai" ? styles.modeActive : undefined}>
              <Icons.Wand size={17} /><span><b>Generate with AI</b><small>Secure editable draft</small></span>
            </button>
          </div>
        )}

        {error && <div ref={errorRef} tabIndex={-1} role="alert" className={styles.errorNotice}><Icons.AlertCircle size={18} />{error}</div>}
        {generatedNotice && <div role="status" className={styles.successNotice}><Icons.Check size={18} />{generatedNotice}</div>}

        {builderMode === "ai" && !quizId ? (
          <form onSubmit={generateDraft} className={styles.generator} aria-busy={generating}>
            <div className={styles.generatorMain}>
              <div className={styles.generatorIntro}>
                <span className={styles.generatorIcon}><Icons.Wand size={23} /></span>
                <div>
                  <span className={styles.sectionLabel}>Draft recipe</span>
                  <h2>Give the generator a direction.</h2>
                  <p>Bounded inputs go to RoomRoast&apos;s secure server, and every generated field returns editable for review.</p>
                </div>
              </div>
              <label className={styles.field}>
                <span>Topic</span>
                <input value={topic} onChange={(event) => setTopic(event.target.value)} maxLength={120} placeholder="Space, world history, video games..." autoFocus />
                <small>Use a clear subject with enough range for several questions.</small>
              </label>
              <div className={styles.generatorFields}>
                <SelectField label="Difficulty" value={generatorDifficulty} onChange={(value) => setGeneratorDifficulty(value as Difficulty)} options={["Easy", "Medium", "Hard"]} />
                <SelectField label="Questions" value={String(questionCount)} onChange={(value) => setQuestionCount(Number(value))} options={["5", "8", "10"]} />
                <SelectField label="Tone" value={tone} onChange={(value) => setTone(value as AIQuizTone)} options={tones} />
              </div>
              <button type="submit" disabled={generating} className={styles.generateButton}>
                {generating ? <><Icons.Loader size={18} className={styles.spinner} />Building draft...</> : <><Icons.Wand size={18} />Generate editable draft</>}
              </button>
            </div>
            <aside className={styles.generatorAside}>
              <span className={styles.sectionLabel}>What happens next</span>
              <ol>
                <li><span>01</span><p><b>Draft</b> RoomRoast generates the title, setup, and answer choices.</p></li>
                <li><span>02</span><p><b>Review</b> You verify accuracy and adjust every field.</p></li>
                <li><span>03</span><p><b>Save</b> The finished pack stays in this browser library.</p></li>
              </ol>
              <span className="sr-only" role="status">{generating ? "Generating quiz draft." : ""}</span>
              {generating && (
                <button type="button" onClick={() => generationController.current?.abort()} className={styles.cancelButton}>
                  Cancel generation
                </button>
              )}
            </aside>
          </form>
        ) : (
          <>
            <div className={styles.workspace}>
              <section className={styles.mainColumn} aria-label="Quiz editor fields">
                <section className={styles.setupCard} aria-labelledby="quiz-setup-heading">
                  <div className={styles.sectionHeading}>
                    <div><span className={styles.sectionLabel}>Pack setup</span><h2 id="quiz-setup-heading">Name the challenge.</h2></div>
                    <span className={styles.localBadge}><Icons.Shield size={14} />Browser draft</span>
                  </div>
                  <div className={styles.titleGrid}>
                    <label className={styles.field}><span>Quiz title</span><input value={quiz.title} onChange={(event) => setQuiz({ ...quiz, title: event.target.value })} placeholder="Intro to Tiny Dinosaurs" /></label>
                    <label className={styles.field}><span>Cover mark</span><input value={quiz.emoji} onChange={(event) => setQuiz({ ...quiz, emoji: event.target.value.slice(0, 4) })} className={styles.coverInput} aria-describedby="cover-mark-hint" /><small id="cover-mark-hint">Up to four characters.</small></label>
                  </div>
                  <label className={styles.field}><span>Description</span><textarea rows={3} value={quiz.description} onChange={(event) => setQuiz({ ...quiz, description: event.target.value })} placeholder="Tell players what this set is about..." /></label>
                  <div className={styles.twoColumn}>
                    <label className={styles.field}><span>Category</span><input value={quiz.category} onChange={(event) => setQuiz({ ...quiz, category: event.target.value })} placeholder="Science" /></label>
                    <SelectField label="Difficulty" value={quiz.difficulty} onChange={(value) => setQuiz({ ...quiz, difficulty: value as Difficulty })} options={["Easy", "Medium", "Hard"]} />
                  </div>
                </section>

                <div className={styles.questionsHeading}>
                  <div><span className={styles.sectionLabel}>Round content</span><h2>Write the questions.</h2><p>{quiz.questions.length} question{quiz.questions.length === 1 ? "" : "s"} in this pack</p></div>
                  <button type="button" onClick={() => setQuiz((current) => ({ ...current, questions: [...current.questions, newQuestion()] }))}><Icons.Plus size={17} />Add question</button>
                </div>

                <div className={styles.questionList}>
                  {quiz.questions.map((question, index) => (
                    <article key={question.id} className={styles.questionCard} aria-labelledby={`question-${question.id}-title`}>
                      <div className={styles.questionTopline}>
                        <div><span>Question {String(index + 1).padStart(2, "0")}</span><strong id={`question-${question.id}-title`}>{question.prompt.trim() || "Untitled question"}</strong></div>
                        {pendingRemove === index ? (
                          <div className={styles.removeConfirm}><span>Remove?</span><button type="button" onClick={() => setPendingRemove(null)}>Keep</button><button type="button" onClick={() => removeQuestion(index)}>Remove</button></div>
                        ) : <button type="button" onClick={() => setPendingRemove(index)} className={styles.removeButton}><Icons.Trash size={15} />Remove</button>}
                      </div>
                      <label className={styles.field}><span>Prompt</span><textarea rows={2} value={question.prompt} onChange={(event) => updateQuestion(index, { prompt: event.target.value })} placeholder="What fact will separate legends from guessers?" /></label>
                      <fieldset className={styles.choices}>
                        <legend>Answer choices · select the correct one</legend>
                        {question.choices.map((choice, choiceIndex) => {
                          const correct = question.correctIndex === choiceIndex;
                          return (
                            <label key={choiceIndex} className={correct ? styles.correctChoice : undefined}>
                              <input type="radio" name={`correct-${question.id}`} checked={correct} onChange={() => updateQuestion(index, { correctIndex: choiceIndex })} aria-label={`Mark choice ${String.fromCharCode(65 + choiceIndex)} correct`} />
                              <span className={styles.choiceLetter}>{String.fromCharCode(65 + choiceIndex)}</span>
                              <input value={choice} onChange={(event) => updateChoice(index, choiceIndex, event.target.value)} placeholder={`Choice ${String.fromCharCode(65 + choiceIndex)}`} />
                              {correct && <small><Icons.Check size={13} />Correct</small>}
                            </label>
                          );
                        })}
                      </fieldset>
                      <div className={styles.explanationGrid}>
                        <label className={styles.field}><span>Explanation · optional</span><input value={question.explanation ?? ""} onChange={(event) => updateQuestion(index, { explanation: event.target.value })} placeholder="Why is that the right answer?" /></label>
                        <SelectField label="Suggested time" value={String(question.timeLimit)} onChange={(value) => updateQuestion(index, { timeLimit: Number(value) })} options={["8", "10", "12", "15", "20", "30"]} suffix=" sec" />
                      </div>
                    </article>
                  ))}
                </div>
              </section>

              <aside className={styles.inspector}>
                <span className={styles.sectionLabel}>Pack health</span>
                <h2>{completion === 100 ? "Ready for review." : "Draft in progress."}</h2>
                <div className={styles.progressTrack} role="progressbar" aria-label="Complete questions" aria-valuemin={0} aria-valuemax={100} aria-valuenow={completion}><span style={{ width: `${completion}%` }} /></div>
                <p><strong>{completeQuestions}</strong> of <strong>{quiz.questions.length}</strong> questions have a prompt and four choices.</p>
                <dl>
                  <div><dt>Difficulty</dt><dd>{quiz.difficulty}</dd></div>
                  <div><dt>Category</dt><dd>{quiz.category.trim() || "Not set"}</dd></div>
                  <div><dt>Storage</dt><dd>This browser</dd></div>
                </dl>
                <div className={styles.inspectorNote}><Icons.AlertCircle size={17} /><p><b>Review generated facts.</b> The AI generator is a draft tool, not a verified knowledge source.</p></div>
              </aside>
            </div>

            <div className={styles.saveBar}>
              <div><span>{saved ? "Saved to your browser" : "Not saved yet"}</span><small>Quiz packs do not sync to another device.</small></div>
              <div><button type="button" onClick={() => router.push("/quizzes")} className={styles.cancelButton}>Cancel</button><button type="button" onClick={submit} disabled={saved} className={styles.saveButton}>{saved ? <><Icons.Check size={18} />Saved</> : <>{quizId ? "Save changes" : "Save quiz"}<Icons.ArrowRight size={18} /></>}</button></div>
            </div>
          </>
        )}
      </div>
    </PageShell>
  );
}

function SelectField({ label, value, options, onChange, suffix = "" }: { label: string; value: string; options: readonly string[]; onChange: (value: string) => void; suffix?: string }) {
  return <label className={styles.field}><span>{label}</span><select value={value} onChange={(event) => onChange(event.target.value)}>{options.map((option) => <option key={option} value={option}>{option}{suffix}</option>)}</select></label>;
}

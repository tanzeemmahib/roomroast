"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PageShell } from "@/components/page-shell";
import { ThemeSelector } from "@/components/theme-selector";
import { useTheme } from "@/components/theme-provider";
import { TinyPill } from "@/components/brand";
import { Icons } from "@/components/ui/icons";
import { useAuth } from "@/hooks/useAuth";
import { multiplayerRoomClient } from "@/lib/multiplayer/browser-room-client";
import { buildCreateRoomRpcInput, multiplayerErrorMessage } from "@/lib/multiplayer/room-client";
import {
  getBrowserReconnectStorage,
  writeMultiplayerReconnectHint,
} from "@/lib/multiplayer/reconnect-storage";
import { createSubmissionGate } from "@/lib/multiplayer/submission-gate";
import { DEMO_QUIZZES, MODE_INFO } from "@/lib/quiz-data";
import { botOptionLabel, createDemoRoom, getQuizzes } from "@/lib/storage";
import type { BotOption, GameMode, Quiz, RoastIntensity, RoomSettings } from "@/lib/types";
import styles from "./host.module.css";

const timeOptions = [10, 15, 20, 30];
const playerOptions = [4, 8, 12, 20];
const botOptions: BotOption[] = [0, 1, 2, 3, "auto"];
const intensityOptions: Array<{ value: RoastIntensity; label: string; detail: string }> = [
  { value: "mild", label: "Mild", detail: "Soft jokes and quick smiles." },
  { value: "medium", label: "Medium", detail: "A little heat, still friendly." },
  { value: "spicy", label: "Spicy", detail: "Sharper lines with Roast Guard nearby." },
];

const stages = [
  { label: "Quiz", detail: "Pick the questions" },
  { label: "Mode", detail: "Set the game energy" },
  { label: "Room", detail: "Tune pace and look" },
  { label: "Launch", detail: "Safety, bots, go live" },
] as const;

function StageIcon({ index }: { index: number }) {
  if (index === 0) return <Icons.Library size={18} />;
  if (index === 1) return <Icons.Gamepad size={18} />;
  if (index === 2) return <Icons.Sliders size={18} />;
  return <Icons.Play size={18} />;
}

function ModeIcon({ mode }: { mode: GameMode }) {
  if (mode === "wild") return <Icons.Jester size={22} />;
  if (mode === "speed") return <Icons.Zap size={22} />;
  if (mode === "teams") return <Icons.Users size={22} />;
  if (mode === "survival" || mode === "guard") return <Icons.Shield size={22} />;
  if (mode === "chaos") return <Icons.Wand size={22} />;
  if (mode === "comeback") return <Icons.RotateCcw size={22} />;
  if (mode === "friendly") return <Icons.Sparkles size={22} />;
  return <Icons.Gamepad size={22} />;
}

export default function HostPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { theme, setTheme } = useTheme();
  const [quizzes, setQuizzes] = useState<Quiz[]>(DEMO_QUIZZES);
  const [quizId, setQuizId] = useState("general-knowledge");
  const [time, setTime] = useState(15);
  const [maxPlayers, setMaxPlayers] = useState(8);
  const [mode, setMode] = useState<GameMode>("classic");
  const [intensity, setIntensity] = useState<RoastIntensity>("medium");
  const [roastGuard, setRoastGuard] = useState(true);
  const [showCorrectAnswer, setShowCorrectAnswer] = useState<"immediate" | "after-all">("after-all");
  const [allowLateJoin, setAllowLateJoin] = useState(true);
  const [botOption, setBotOption] = useState<BotOption>("auto");
  const [launching, setLaunching] = useState<"room" | "demo" | null>(null);
  const [launchError, setLaunchError] = useState("");
  const [activeStage, setActiveStage] = useState(0);
  const launchGate = useRef(createSubmissionGate()).current;
  const mounted = useRef(false);
  const requestId = useRef<string | null>(null);
  const clientSessionId = useRef<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    const params = new URLSearchParams(window.location.search);
    const requestedQuiz = params.get("quiz");
    const requestedMode = params.get("mode") as GameMode | null;
    const timer = window.setTimeout(() => {
      setQuizzes(getQuizzes());
      if (requestedQuiz) setQuizId(requestedQuiz);
      if (requestedMode && requestedMode in MODE_INFO) setMode(requestedMode);
    }, 0);
    return () => {
      mounted.current = false;
      window.clearTimeout(timer);
    };
  }, []);

  const selected = useMemo(
    () => quizzes.find((quiz) => quiz.id === quizId) ?? quizzes[0],
    [quizId, quizzes],
  );

  const settings: RoomSettings | null = selected
    ? {
        quizId: selected.id,
        theme,
        timePerQuestion: time,
        maxPlayers,
        mode,
        roastIntensity: intensity,
        roastGuard,
        showCorrectAnswer,
        allowLateJoin,
        botOption,
      }
    : null;

  async function launch(kind: "room" | "demo") {
    if (!settings || !selected) return;
    await launchGate.run(async () => {
      setLaunchError("");
      setLaunching(kind);

      if (kind === "demo") {
        const room = createDemoRoom(settings);
        router.push(`/room/${room.code}?demo=1`);
        return;
      }

      if (authLoading || !user || user.provider !== "supabase") {
        setLaunchError("Sign in with your RoomRoast account to create a real multiplayer room.");
        setLaunching(null);
        return;
      }

      requestId.current ??= crypto.randomUUID();
      clientSessionId.current ??= crypto.randomUUID();
      const result = await multiplayerRoomClient.createRoom(buildCreateRoomRpcInput({
        quiz: selected,
        settings: { ...settings, botOption: 0 },
        requestId: requestId.current,
        clientSessionId: clientSessionId.current,
      }));
      if (!mounted.current) return;
      if (!result.ok) {
        setLaunchError(multiplayerErrorMessage(result.error));
        setLaunching(null);
        return;
      }

      const playerId = result.data.actor.playerId;
      if (!playerId) {
        setLaunchError("The room was created but its participant identity could not be verified. Please retry.");
        setLaunching(null);
        return;
      }
      writeMultiplayerReconnectHint({
        roomCode: result.data.room.code,
        clientSessionId: result.data.actor.clientSessionId,
      }, getBrowserReconnectStorage());
      router.push(`/room/${result.data.room.code}`);
    });
  }

  function goToStage(stage: number) {
    setActiveStage(Math.max(0, Math.min(stages.length - 1, stage)));
    window.requestAnimationFrame(() => {
      document.getElementById("host-stage-panel")?.focus({ preventScroll: true });
    });
  }

  return (
    <PageShell wide>
      <header className={styles.hero}>
        <div>
          <TinyPill color="orange">Host control</TinyPill>
          <h1 className={styles.title}>Build the room. <span>Bring the heat.</span></h1>
          <p className={styles.intro}>
            Four quick calls between you and a live lobby. Every choice stays visible before launch.
          </p>
        </div>
        <div className={styles.progressCard} aria-live="polite">
          <span>Room setup</span>
          <strong>Step {activeStage + 1} of {stages.length}</strong>
          <progress value={activeStage + 1} max={stages.length} aria-label={`Setup step ${activeStage + 1} of ${stages.length}`} />
        </div>
      </header>

      <div className={styles.workspace}>
        <section className={styles.builder} aria-label="Room setup workspace">
          <nav className={styles.stageNav} aria-label="Room setup steps">
            <ol>
              {stages.map((stage, index) => (
                <li key={stage.label}>
                  <button
                    type="button"
                    onClick={() => goToStage(index)}
                    className={index === activeStage ? styles.stageActive : ""}
                    aria-current={index === activeStage ? "step" : undefined}
                    aria-controls="host-stage-panel"
                  >
                    <span className={styles.stageIcon} aria-hidden="true">
                      {index < activeStage ? <Icons.Check size={18} /> : <StageIcon index={index} />}
                    </span>
                    <span><strong>{stage.label}</strong><small>{stage.detail}</small></span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>

          <section
            id="host-stage-panel"
            className={styles.stagePanel}
            aria-labelledby={`host-stage-${activeStage}-title`}
            tabIndex={-1}
          >
            {activeStage === 0 && (
              <>
                <StageHeading
                  id="host-stage-0-title"
                  eyebrow="01 · Question pack"
                  title="What are we playing?"
                  detail="Choose the quiz that will power every round. You can still review it in the summary."
                />
                <div className={styles.quizGrid} role="radiogroup" aria-label="Quiz pack">
                  {quizzes.map((quiz) => {
                    const isSelected = selected?.id === quiz.id;
                    return (
                      <button
                        key={quiz.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => setQuizId(quiz.id)}
                        className={`${styles.quizCard} ${isSelected ? styles.choiceActive : ""}`}
                      >
                        <span className={styles.cardTop}>
                          <span className={styles.quizMark} style={{ background: `${quiz.accent}22`, color: quiz.accent }} aria-hidden="true">
                            {quiz.emoji}
                          </span>
                          <span className={styles.count}>{quiz.questions.length} questions</span>
                        </span>
                        <strong>{quiz.title}</strong>
                        <small>{quiz.category}</small>
                        <span className={styles.selectionState}>
                          {isSelected ? <><Icons.Check size={15} /> Selected</> : "Choose pack"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {activeStage === 1 && (
              <>
                <StageHeading
                  id="host-stage-1-title"
                  eyebrow="02 · Game energy"
                  title="How should the room play?"
                  detail="Modes change the scoring rhythm, not the room code or player identities."
                />
                <div className={styles.modeGrid} role="radiogroup" aria-label="Game mode">
                  {(Object.keys(MODE_INFO) as GameMode[]).map((key) => {
                    const info = MODE_INFO[key];
                    const isSelected = mode === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => setMode(key)}
                        className={`${styles.modeCard} ${isSelected ? styles.choiceActive : ""}`}
                      >
                        <span className={styles.modeIcon} aria-hidden="true"><ModeIcon mode={key} /></span>
                        <span className={styles.modeCopy}>
                          <strong>{info.label}</strong>
                          <small>{info.description}</small>
                        </span>
                        <span className={styles.selectionState}>
                          {isSelected ? <><Icons.Check size={15} /> Selected</> : "Choose mode"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {activeStage === 2 && (
              <>
                <StageHeading
                  id="host-stage-2-title"
                  eyebrow="03 · Room setup"
                  title="Set the stage and pace."
                  detail="Choose the room atmosphere, answer window, and maximum audience."
                />
                <div className={styles.controlSection}>
                  <h3>Room theme</h3>
                  <ThemeSelector value={theme} onChange={setTheme} label="Room theme" />
                </div>
                <div className={styles.controlGrid}>
                  <SegmentedControl
                    title="Time per question"
                    detail={`${time} seconds to lock an answer`}
                    icon={<Icons.Clock size={19} />}
                    options={timeOptions}
                    value={time}
                    renderLabel={(value) => `${value}s`}
                    onChange={setTime}
                  />
                  <SegmentedControl
                    title="Room capacity"
                    detail={`Up to ${maxPlayers} players`}
                    icon={<Icons.Users size={19} />}
                    options={playerOptions}
                    value={maxPlayers}
                    renderLabel={(value) => String(value)}
                    onChange={setMaxPlayers}
                  />
                </div>
              </>
            )}

            {activeStage === 3 && (
              <>
                <StageHeading
                  id="host-stage-3-title"
                  eyebrow="04 · Final checks"
                  title="Set the guardrails. Then go live."
                  detail="Roast Guard starts on. Demo room adds simulated players for a quick product tour."
                />

                <fieldset className={styles.controlSection}>
                  <legend>Roast intensity</legend>
                  <div className={styles.intensityGrid}>
                    {intensityOptions.map((option) => (
                      <button
                        type="button"
                        key={option.value}
                        onClick={() => setIntensity(option.value)}
                        aria-pressed={intensity === option.value}
                        className={intensity === option.value ? styles.choiceActive : ""}
                      >
                        <strong>{option.label}</strong>
                        <small>{option.detail}</small>
                        <span>{intensity === option.value ? "Selected" : "Choose"}</span>
                      </button>
                    ))}
                  </div>
                </fieldset>

                <div className={styles.toggleGrid}>
                  <RuleToggle
                    label="Roast Guard"
                    detail="Keeps jokes school-safe. Recommended."
                    checked={roastGuard}
                    onChange={setRoastGuard}
                    icon={<Icons.Shield size={20} />}
                  />
                  <RuleToggle
                    label="Allow late join"
                    detail="Friends can enter after the game starts."
                    checked={allowLateJoin}
                    onChange={setAllowLateJoin}
                    icon={<Icons.Users size={20} />}
                  />
                </div>

                <fieldset className={styles.controlSection}>
                  <legend>Reveal the correct answer</legend>
                  <div className={styles.revealOptions}>
                    {[
                      { value: "after-all", label: "After everyone answers", detail: "Keeps the whole room guessing together." },
                      { value: "immediate", label: "Immediately on reveal", detail: "Moves quickly once the host reveals." },
                    ].map((option) => (
                      <button
                        type="button"
                        key={option.value}
                        onClick={() => setShowCorrectAnswer(option.value as "immediate" | "after-all")}
                        aria-pressed={showCorrectAnswer === option.value}
                        className={showCorrectAnswer === option.value ? styles.choiceActive : ""}
                      >
                        <strong>{option.label}</strong><small>{option.detail}</small>
                      </button>
                    ))}
                  </div>
                </fieldset>

                <fieldset className={styles.controlSection}>
                  <legend>Demo players</legend>
                  <p className={styles.fieldHelp}>Only the simulated demo uses these labelled bots. Live rooms always wait for real players.</p>
                  <div className={styles.botGrid}>
                    {botOptions.map((option) => (
                      <button
                        type="button"
                        key={option}
                        onClick={() => setBotOption(option)}
                        aria-pressed={botOption === option}
                        className={botOption === option ? styles.choiceActive : ""}
                      >
                        <Icons.Bot size={18} aria-hidden="true" />
                        <strong>{botOptionLabel(option)}</strong>
                        <span>{botOption === option ? "Selected" : option === "auto" ? "Fill open seats" : option === 0 ? "Friends only" : `${option} ready at launch`}</span>
                      </button>
                    ))}
                  </div>
                </fieldset>

                <div className={styles.launchPanel}>
                  <div>
                    <span>Ready to host</span>
                    <strong>{selected?.title ?? "Selected quiz"}</strong>
                    <small>{MODE_INFO[mode].label} · {time}s · up to {maxPlayers}</small>
                  </div>
                  <div className={styles.launchActions}>
                    <button type="button" onClick={() => launch("room")} disabled={Boolean(launching) || !settings || authLoading} className={styles.primaryLaunch}>
                      {launching === "room" ? <><Icons.Loader className={styles.spinner} size={19} /> Creating lobby</> : <><Icons.Play size={19} /> Create live room</>}
                    </button>
                    <button type="button" onClick={() => launch("demo")} disabled={Boolean(launching) || !settings} className={styles.demoLaunch}>
                      {launching === "demo" ? "Loading demo" : "Try with simulated players"}
                    </button>
                  </div>
                </div>
                {launchError && (
                  <div role="alert" className={styles.launchError}>
                    <Icons.AlertCircle size={18} />
                    <span>{launchError}</span>
                  </div>
                )}
              </>
            )}

            <footer className={styles.stageFooter}>
              <button type="button" onClick={() => goToStage(activeStage - 1)} disabled={activeStage === 0} className={styles.backButton}>
                <Icons.ArrowLeft size={17} /> Back
              </button>
              {activeStage < stages.length - 1 ? (
                <button type="button" onClick={() => goToStage(activeStage + 1)} className={styles.continueButton}>
                  Continue to {stages[activeStage + 1].label} <Icons.ArrowRight size={17} />
                </button>
              ) : (
                <span className={styles.endNote}><Icons.Check size={16} /> All required settings ready</span>
              )}
            </footer>
          </section>
        </section>

        <aside className={styles.summary} aria-labelledby="room-summary-title">
          <div className={styles.summaryHeader}>
            <span>Live setup summary</span>
            <Icons.Monitor size={20} aria-hidden="true" />
          </div>
          <h2 id="room-summary-title">{selected?.title ?? "Choose a quiz"}</h2>
          <p>{selected?.description ?? "Your room setup will appear here."}</p>
          <dl>
            <BriefingRow label="Mode" value={MODE_INFO[mode].label} />
            <BriefingRow label="Theme" value={theme.replaceAll("-", " ")} />
            <BriefingRow label="Timer" value={`${time}s`} />
            <BriefingRow label="Capacity" value={`${maxPlayers} players`} />
            <BriefingRow label="Demo bots" value={botOptionLabel(botOption)} />
            <BriefingRow label="Guard" value={roastGuard ? "On" : "Off"} />
            <BriefingRow label="Intensity" value={intensity} />
          </dl>
          <div className={styles.honestyNote}>
            <Icons.Bot size={19} aria-hidden="true" />
            <p><strong>Demo is clearly simulated.</strong> It seeds labelled bot players so you can test the full loop in this browser.</p>
          </div>
        </aside>
      </div>
    </PageShell>
  );
}

function StageHeading({ id, eyebrow, title, detail }: { id: string; eyebrow: string; title: string; detail: string }) {
  return (
    <header className={styles.stageHeading}>
      <span>{eyebrow}</span>
      <h2 id={id}>{title}</h2>
      <p>{detail}</p>
    </header>
  );
}

function SegmentedControl({
  title,
  detail,
  icon,
  options,
  value,
  renderLabel,
  onChange,
}: {
  title: string;
  detail: string;
  icon: React.ReactNode;
  options: number[];
  value: number;
  renderLabel: (value: number) => string;
  onChange: (value: number) => void;
}) {
  return (
    <fieldset className={styles.segmentedCard}>
      <legend className="sr-only">{title}</legend>
      <div className={styles.segmentedTitle}>
        <span aria-hidden="true">{icon}</span>
        <span><strong>{title}</strong><small>{detail}</small></span>
      </div>
      <div className={styles.segments}>
        {options.map((option) => (
          <button
            type="button"
            key={option}
            onClick={() => onChange(option)}
            aria-pressed={option === value}
            className={option === value ? styles.segmentActive : ""}
          >
            {renderLabel(option)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function RuleToggle({
  label,
  detail,
  checked,
  onChange,
  icon,
}: {
  label: string;
  detail: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  icon: React.ReactNode;
}) {
  return (
    <label className={styles.ruleToggle}>
      <span className={styles.ruleIcon} aria-hidden="true">{icon}</span>
      <span className={styles.ruleCopy}><strong>{label}</strong><small>{detail}</small></span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className={styles.switch} aria-hidden="true"><i /></span>
      <span className={styles.toggleState}>{checked ? "On" : "Off"}</span>
    </label>
  );
}

function BriefingRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

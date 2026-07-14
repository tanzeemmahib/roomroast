"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PageShell, FieldLabel } from "@/components/page-shell";
import { ThemeSelector } from "@/components/theme-selector";
import { useTheme } from "@/components/theme-provider";
import { TinyPill } from "@/components/brand";
import { AnimatedNumber } from "@/components/ui/animated-number";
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

const timeOptions = [10, 15, 20, 30];
const playerOptions = [4, 8, 12, 20];
const botOptions: BotOption[] = [0, 1, 2, 3, "auto"];
const intensityOptions: Array<{ value: RoastIntensity; label: string; detail: string }> = [
  { value: "mild", label: "Mild", detail: "Soft jokes, quick smiles." },
  { value: "medium", label: "Medium", detail: "A little heat, still friendly." },
  { value: "spicy", label: "Spicy", detail: "Sharper lines, Roast Guard on." },
];

function ModeCard({
  mode,
  active,
  onSelect,
}: {
  mode: GameMode;
  active: boolean;
  onSelect: () => void;
}) {
  const info = MODE_INFO[mode];
  const isWild = mode === "wild";
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`focus-ring hud-cut-corner flex min-h-32 flex-col justify-between border p-4 text-left transition duration-250 ${isWild ? "wild-mode-picker" : ""} ${
        active
          ? "border-orange-300/70 bg-orange-400/12 shadow-[0_16px_34px_rgba(255,107,53,.12)]"
          : "border-white/10 bg-[#11131d] hover:-translate-y-1 hover:border-white/22 hover:bg-[#171924]"
      }`}
      aria-pressed={active}
    >
      <span className="flex items-start justify-between gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-[14px] border border-white/10 bg-black/24 text-xs font-black text-orange-200">
          {isWild ? <Icons.Jester size={20} /> : info.icon}
        </span>
        {active && <Icons.Check className="text-orange-200" size={18} />}
      </span>
      <span>
        <strong className="block text-base text-white">{info.label}</strong>
        <small className="mt-2 block text-sm leading-relaxed text-white/52">{info.description}</small>
      </span>
    </button>
  );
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
        settings,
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

  return (
    <PageShell wide>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_390px] lg:items-start">
        <section className="animate-slide-up">
          <TinyPill color="orange">Host control</TinyPill>
          <h1 className="display-font mt-5 text-5xl font-black leading-none sm:text-7xl">
            TUNE THE <span className="text-orange-300">CHAOS.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-white/60">
            Pick a quiz, choose the room energy, then launch a lobby your friends can join with one code.
          </p>

          <div className="mt-8 space-y-6 rounded-[28px] border border-white/12 bg-[#0d101a] p-4 shadow-[0_22px_70px_rgba(0,0,0,.32)] sm:p-6">
            <section aria-labelledby="host-step-quiz">
              <div className="mb-3 flex items-center justify-between gap-3">
                <FieldLabel>1. Choose quiz set</FieldLabel>
                <span className="text-xs font-bold text-white/34">{quizzes.length} packs ready</span>
              </div>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {quizzes.map((quiz) => (
                  <button
                    key={quiz.id}
                    type="button"
                    onClick={() => setQuizId(quiz.id)}
                    aria-pressed={selected?.id === quiz.id}
                    className={`focus-ring min-h-36 rounded-[22px] border p-4 text-left transition duration-250 ${
                      selected?.id === quiz.id
                        ? "border-orange-300/70 bg-orange-400/12"
                        : "border-white/10 bg-[#11131d] hover:-translate-y-1 hover:border-white/22"
                    }`}
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span
                        className="grid h-12 w-12 place-items-center rounded-[16px] text-sm font-black"
                        style={{ background: `${quiz.accent}24`, color: quiz.accent }}
                      >
                        {quiz.emoji}
                      </span>
                      <span className="rounded-full border border-white/10 bg-black/20 px-2.5 py-1 text-[11px] font-bold text-white/44">
                        {quiz.questions.length} Qs
                      </span>
                    </span>
                    <strong className="mt-4 block text-base leading-tight text-white">{quiz.title}</strong>
                    <small className="mt-2 block text-sm leading-relaxed text-white/46">{quiz.category}</small>
                  </button>
                ))}
              </div>
            </section>

            <section aria-labelledby="host-step-mode">
              <FieldLabel>2. Pick game mode</FieldLabel>
              <div className="grid gap-3 md:grid-cols-2">
                {(Object.keys(MODE_INFO) as GameMode[]).map((key) => (
                  <ModeCard key={key} mode={key} active={mode === key} onSelect={() => setMode(key)} />
                ))}
              </div>
            </section>

            <section aria-labelledby="host-step-rules">
              <FieldLabel>3. Choose the room look</FieldLabel>
              <ThemeSelector value={theme} onChange={setTheme} />
            </section>

            <section aria-labelledby="host-step-rules">
              <FieldLabel>4. Tune rules</FieldLabel>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-[22px] border border-white/10 bg-black/18 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="font-black text-white">Time per question</span>
                    <strong className="mono-font text-orange-200">
                      <AnimatedNumber value={time} suffix="s" duration={220} />
                    </strong>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {timeOptions.map((value) => (
                      <button
                        type="button"
                        key={value}
                        onClick={() => setTime(value)}
                        className={`focus-ring min-h-11 rounded-[14px] text-sm font-black transition ${
                          time === value ? "bg-orange-300 text-black" : "border border-white/10 bg-white/5 text-white/54 hover:text-white"
                        }`}
                      >
                        {value}s
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-[22px] border border-white/10 bg-black/18 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="font-black text-white">Max players</span>
                    <strong className="mono-font text-teal-200">
                      <AnimatedNumber value={maxPlayers} duration={220} />
                    </strong>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {playerOptions.map((value) => (
                      <button
                        type="button"
                        key={value}
                        onClick={() => setMaxPlayers(value)}
                        className={`focus-ring min-h-11 rounded-[14px] text-sm font-black transition ${
                          maxPlayers === value ? "bg-teal-300 text-black" : "border border-white/10 bg-white/5 text-white/54 hover:text-white"
                        }`}
                      >
                        {value}
                      </button>
                    ))}
                  </div>
                </div>

                <fieldset className="rounded-[22px] border border-white/10 bg-black/18 p-4 md:col-span-2">
                  <legend className="sr-only">Roast intensity</legend>
                  <div className="grid gap-2 md:grid-cols-3">
                    {intensityOptions.map((option) => (
                      <button
                        type="button"
                        key={option.value}
                        onClick={() => setIntensity(option.value)}
                        aria-pressed={intensity === option.value}
                        className={`focus-ring rounded-[18px] border p-3 text-left transition ${
                          intensity === option.value
                            ? "border-orange-300/60 bg-orange-400/12"
                            : "border-white/10 bg-white/[.03] hover:border-white/20"
                        }`}
                      >
                        <strong className="block text-sm text-white">{option.label}</strong>
                        <small className="mt-1 block text-xs leading-relaxed text-white/45">{option.detail}</small>
                      </button>
                    ))}
                  </div>
                </fieldset>

                <RuleToggle
                  label="Roast Guard"
                  detail="Default on. Keeps jokes school-safe."
                  checked={roastGuard}
                  onChange={setRoastGuard}
                />
                <RuleToggle
                  label="Allow late join"
                  detail="Lets friends enter while the room is moving."
                  checked={allowLateJoin}
                  onChange={setAllowLateJoin}
                />
                <div className="rounded-[22px] border border-white/10 bg-black/18 p-4 md:col-span-2">
                  <FieldLabel>Show correct answer</FieldLabel>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {[
                      { value: "after-all", label: "After everyone answers" },
                      { value: "immediate", label: "Immediately on reveal" },
                    ].map((option) => (
                      <button
                        type="button"
                        key={option.value}
                        onClick={() => setShowCorrectAnswer(option.value as "immediate" | "after-all")}
                        className={`focus-ring min-h-12 rounded-[15px] border px-4 text-sm font-black transition ${
                          showCorrectAnswer === option.value
                            ? "border-violet-300/60 bg-violet-400/12 text-white"
                            : "border-white/10 bg-white/5 text-white/54 hover:text-white"
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            <section aria-labelledby="host-step-bots">
              <div className="mb-3 flex items-center justify-between gap-3">
                <FieldLabel>5. Add Roast Bots</FieldLabel>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-300/20 bg-teal-300/8 px-3 py-1 text-xs font-black text-teal-200">
                  <Icons.Bot size={14} /> Auto-ready
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                {botOptions.map((option) => (
                  <button
                    type="button"
                    key={option}
                    onClick={() => setBotOption(option)}
                    aria-pressed={botOption === option}
                    className={`focus-ring min-h-24 rounded-[20px] border p-4 text-left transition ${
                      botOption === option
                        ? "border-teal-200/60 bg-teal-300/12 shadow-[0_16px_34px_rgba(53,215,220,.1)]"
                        : "border-white/10 bg-black/18 hover:-translate-y-1 hover:border-white/22 hover:bg-white/[.045]"
                    }`}
                  >
                    <span className="flex items-center justify-between gap-3">
                      <span className="grid h-10 w-10 place-items-center rounded-[13px] border border-white/10 bg-black/24 text-teal-100">
                        <Icons.Bot size={18} />
                      </span>
                      {botOption === option && <Icons.Check className="text-teal-200" size={17} />}
                    </span>
                    <strong className="mt-3 block text-sm text-white">{botOptionLabel(option)}</strong>
                    <small className="mt-1 block text-xs leading-relaxed text-white/42">
                      {option === "auto" ? "Fill open seats from the bot pool." : option === 0 ? "Friends only." : "Seed the lobby with ready players."}
                    </small>
                  </button>
                ))}
              </div>
            </section>

            <section aria-labelledby="host-step-create">
              <FieldLabel>6. Create room</FieldLabel>
              <div className="grid gap-3 md:grid-cols-[1fr_auto]">
                <button
                  type="button"
                  onClick={() => launch("room")}
                  disabled={Boolean(launching) || !settings || authLoading}
                  className="glow-button focus-ring flex min-h-16 items-center justify-center gap-3 rounded-[18px] bg-gradient-to-r from-orange-500 to-yellow-300 px-5 text-lg font-black text-[#1b0d08] shadow-[0_14px_34px_rgba(255,107,53,.18)] disabled:cursor-wait disabled:opacity-55"
                >
                  {launching === "room" ? "Creating lobby..." : `Create room with ${selected?.title ?? "quiz"}`}
                  <Icons.ArrowRight size={19} />
                </button>
                <button
                  type="button"
                  onClick={() => launch("demo")}
                  disabled={Boolean(launching) || !settings}
                  className="focus-ring min-h-16 rounded-[18px] border border-teal-300/24 bg-teal-300/10 px-5 font-black text-teal-100 transition hover:border-teal-200/50 hover:bg-teal-300/14 disabled:cursor-wait disabled:opacity-55"
                >
                  {launching === "demo" ? "Loading demo..." : "Try demo room"}
                </button>
              </div>
              {launchError && (
                <div role="alert" className="mt-4 rounded-[18px] border border-red-300/28 bg-red-400/10 p-4 text-sm font-semibold text-red-100">
                  {launchError}
                </div>
              )}
            </section>
          </div>
        </section>

        <aside className="sticky top-6 rounded-[28px] border border-white/12 bg-[#11131d] p-5 shadow-[0_22px_70px_rgba(0,0,0,.28)]">
          <p className="text-xs font-black uppercase tracking-[.18em] text-orange-200">Room briefing</p>
          <h2 className="mt-4 text-2xl font-black text-white">{selected?.title ?? "Choose a quiz"}</h2>
          <p className="mt-2 text-sm leading-relaxed text-white/52">{selected?.description ?? "Your room setup will appear here."}</p>
          <dl className="mt-6 grid gap-3">
            <BriefingRow label="Mode" value={MODE_INFO[mode].label} />
            <BriefingRow label="Theme" value={theme.replace("-", " ")} />
            <BriefingRow label="Timer" value={`${time}s per question`} />
            <BriefingRow label="Capacity" value={`${maxPlayers} players`} />
            <BriefingRow label="Roast Bots" value={botOptionLabel(botOption)} />
            <BriefingRow label="Roast Guard" value={roastGuard ? "On" : "Off"} />
            <BriefingRow label="Intensity" value={intensity} />
          </dl>
          <div className="mt-6 rounded-[22px] border border-orange-300/18 bg-orange-400/8 p-4">
            <strong className="block text-sm text-orange-100">Recruiter shortcut</strong>
            <p className="mt-2 text-sm leading-relaxed text-white/52">
              Try demo room seeds Nora, Theo, Mina, and You so the lobby and game can be clicked through in under two minutes.
            </p>
          </div>
        </aside>
      </div>
    </PageShell>
  );
}

function RuleToggle({
  label,
  detail,
  checked,
  onChange,
}: {
  label: string;
  detail: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex min-h-24 items-center justify-between gap-4 rounded-[22px] border border-white/10 bg-black/18 p-4">
      <span>
        <strong className="block text-white">{label}</strong>
        <small className="mt-1 block text-sm leading-relaxed text-white/45">{detail}</small>
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={`relative h-8 w-14 rounded-full border transition ${
          checked ? "border-teal-200/50 bg-teal-300/22" : "border-white/12 bg-white/8"
        }`}
      >
        <span className={`absolute left-1 top-1 h-6 w-6 rounded-full transition ${checked ? "translate-x-6 bg-teal-200" : "bg-white/60"}`} />
      </span>
    </label>
  );
}

function BriefingRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-[16px] border border-white/8 bg-white/[.035] px-4 py-3">
      <dt className="text-xs font-black uppercase tracking-[.14em] text-white/35">{label}</dt>
      <dd className="text-right text-sm font-black capitalize text-white">{value}</dd>
    </div>
  );
}

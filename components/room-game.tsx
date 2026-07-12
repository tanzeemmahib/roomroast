"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { useCallback, useEffect, useState } from "react";
import { AppNav } from "./app-nav";
import { Brand, TinyPill } from "./brand";
import { FloatingReactionLayer } from "@/components/game/reactions/FloatingReactionLayer";
import { ReactionControls } from "@/components/game/reactions/ReactionControls";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Icons } from "@/components/ui/icons";
import { useGameReactions } from "@/hooks/use-game-reactions";
import { AVATARS, MODE_INFO } from "@/lib/quiz-data";
import { calculateScore, feedbackMessage, playerBadge, sortPlayers, wildTwistFor } from "@/lib/game";
import { getQuiz, getSessionId, saveResult, subscribeRoom, updateRoom } from "@/lib/storage";
import { DEFAULT_ROOM_THEME, normalizeRoomTheme, readThemePreference } from "@/lib/theme";
import type { GameRoom, Player, QuizQuestion } from "@/lib/types";

const answerStyles = [
  "border-violet-400/30 bg-violet-500/10 hover:border-violet-300/70 hover:bg-violet-500/18",
  "border-cyan-400/30 bg-cyan-500/10 hover:border-cyan-300/70 hover:bg-cyan-500/18",
  "border-orange-400/30 bg-orange-500/10 hover:border-orange-300/70 hover:bg-orange-500/18",
  "border-pink-400/30 bg-pink-500/10 hover:border-pink-300/70 hover:bg-pink-500/18",
];

function avatarFor(id: string) {
  return AVATARS.find((avatar) => avatar.id === id) ?? AVATARS[0];
}

function RoomBackdrop({ children, overlay }: { children: React.ReactNode; overlay?: React.ReactNode }) {
  return (
    <main className="room-theme-shell relative min-h-screen overflow-hidden">
      <div className="soft-grid pointer-events-none absolute inset-0" />
      <div className="room-theme-line room-theme-line-top pointer-events-none absolute left-0 top-24 h-px w-2/3" />
      <div className="room-theme-line room-theme-line-bottom pointer-events-none absolute bottom-24 right-0 h-px w-1/2" />
      {children}
      {overlay}
    </main>
  );
}

export function RoomGame({ code }: { code: string }) {
  const [room, setRoom] = useState<GameRoom | null>(null);
  const [checking, setChecking] = useState(true);
  const [isHost, setIsHost] = useState(false);
  const [playerId, setPlayerId] = useState("");
  const [remainingMs, setRemainingMs] = useState(0);
  const [copied, setCopied] = useState(false);
  const [connection, setConnection] = useState<"live" | "reconnecting">("live");

  const quiz = room ? getQuiz(room.settings.quizId) : undefined;
  const currentQuestion = quiz?.questions[room?.currentQuestion ?? 0];
  const me = room?.players.find((player) => player.id === playerId);
  const syncedTheme = room ? normalizeRoomTheme(room.settings.theme ?? DEFAULT_ROOM_THEME) : null;
  const gameReactions = useGameReactions({ room, playerId, connected: connection === "live" });

  useEffect(() => {
    const timer = window.setTimeout(() => setPlayerId(getSessionId("player", code)), 0);
    return () => window.clearTimeout(timer);
  }, [code]);

  useEffect(() => {
    const hostId = getSessionId("host", code);
    const stop = subscribeRoom(code, (nextRoom) => {
      setRoom(nextRoom);
      setChecking(false);
      setConnection("live");
      if (nextRoom) setIsHost(nextRoom.hostId === hostId);
    });
    const timeout = window.setTimeout(() => setChecking(false), 900);
    const onOffline = () => setConnection("reconnecting");
    const onOnline = () => setConnection("live");
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      stop();
      window.clearTimeout(timeout);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [code]);

  useEffect(() => {
    if (!syncedTheme) return;
    document.documentElement.dataset.theme = syncedTheme;
    return () => {
      document.documentElement.dataset.theme = readThemePreference(window.localStorage);
    };
  }, [syncedTheme]);

  const revealAnswers = useCallback(() => {
    updateRoom(code, (active) => {
      const activeQuiz = getQuiz(active.settings.quizId);
      if (active.phase !== "question" || !activeQuiz) return active;
      const question = activeQuiz.questions[active.currentQuestion];
      const rankedBefore = sortPlayers(active.players);
      const timeLimitMs = active.settings.timePerQuestion * 1000;
      const players = active.players.map((player) => {
        const answer = active.answers[player.id];
        const correct = answer?.choiceIndex === question.correctIndex;
        const rank = rankedBefore.findIndex((item) => item.id === player.id);
        const nextStreak = correct ? player.streak + 1 : 0;
        const gain = calculateScore({
          correct,
          responseMs: answer?.responseMs ?? timeLimitMs,
          timeLimitMs,
          streak: player.streak,
          mode: active.settings.mode,
          rank,
          playerCount: active.players.length,
          questionIndex: active.currentQuestion,
          totalQuestions: activeQuiz.questions.length,
        });
        return {
          ...player,
          score: player.score + gain,
          streak: nextStreak,
          bestStreak: Math.max(player.bestStreak, nextStreak),
          correctCount: player.correctCount + (correct ? 1 : 0),
          totalResponseMs: player.totalResponseMs + (answer?.responseMs ?? timeLimitMs),
          lastGain: gain,
          lastMessage: feedbackMessage(correct, active.settings.roastIntensity, player.score + active.currentQuestion + player.nickname.length),
        };
      });
      return { ...active, phase: "reveal", players, questionStartedAt: null };
    });
  }, [code]);

  useEffect(() => {
    if (!room || room.phase !== "question" || !room.questionStartedAt) return;
    const tick = () => {
      const left = Math.max(0, room.settings.timePerQuestion * 1000 - (Date.now() - (room.questionStartedAt ?? 0)));
      setRemainingMs(left);
      if (left <= 0 && isHost) revealAnswers();
    };
    tick();
    const timer = window.setInterval(tick, 100);
    return () => window.clearInterval(timer);
  }, [room, isHost, revealAnswers]);

  useEffect(() => {
    if (!isHost || !room || room.phase !== "question" || room.players.length === 0) return;
    if (Object.keys(room.answers).length < room.players.length) return;
    const timer = window.setTimeout(revealAnswers, 550);
    return () => window.clearTimeout(timer);
  }, [isHost, room, revealAnswers]);

  useEffect(() => {
    if (!isHost || !room || room.phase !== "final" || room.resultSaved || !quiz) return;
    saveResult({
      id: `${room.code}-${room.createdAt}`,
      roomCode: room.code,
      quizTitle: quiz.title,
      completedAt: Date.now(),
      players: sortPlayers(room.players).map(({ nickname, avatarId, score, correctCount, bestStreak }) => ({
        nickname,
        avatarId,
        score,
        correctCount,
        bestStreak,
      })),
    });
    updateRoom(code, (active) => ({ ...active, resultSaved: true }));
  }, [isHost, room, quiz, code]);

  function startQuestion(index = room?.currentQuestion ?? 0) {
    updateRoom(code, (active) => ({
      ...active,
      phase: "question",
      currentQuestion: index,
      questionStartedAt: Date.now(),
      answers: {},
      pausedRemainingMs: undefined,
    }));
  }

  function answer(choiceIndex: number) {
    if (!room || room.phase !== "question" || !room.questionStartedAt || !me || room.answers[playerId]) return;
    updateRoom(code, (active) => {
      if (active.phase !== "question" || active.answers[playerId]) return active;
      const activeQuiz = getQuiz(active.settings.quizId);
      const now = Date.now();
      const timeLimitMs = active.settings.timePerQuestion * 1000;
      const responseMs = Math.min(timeLimitMs, now - (active.questionStartedAt ?? now));
      const answers = {
        ...active.answers,
        [playerId]: { choiceIndex, answeredAt: now, responseMs },
      };

      if (active.demo && activeQuiz) {
        const correctIndex = activeQuiz.questions[active.currentQuestion]?.correctIndex ?? 0;
        active.players
          .filter((player) => player.id !== playerId && !answers[player.id])
          .forEach((player, index) => {
            answers[player.id] = {
              choiceIndex: index % 3 === 0 ? correctIndex : (correctIndex + index + 1) % 4,
              answeredAt: now + 120 + index * 90,
              responseMs: Math.min(timeLimitMs, responseMs + 700 + index * 320),
            };
          });
      }

      return { ...active, answers };
    });
  }

  const answerBots = useCallback(() => {
    updateRoom(code, (active) => {
      if (active.phase !== "question" || !active.questionStartedAt) return active;
      const activeQuiz = getQuiz(active.settings.quizId);
      const question = activeQuiz?.questions[active.currentQuestion];
      if (!question) return active;

      const missingBots = active.players.filter((player) => player.bot && !active.answers[player.id]);
      if (!missingBots.length) return active;

      const now = Date.now();
      const timeLimitMs = active.settings.timePerQuestion * 1000;
      const answers = { ...active.answers };
      missingBots.forEach((player, index) => {
        const seed = active.currentQuestion + index + player.nickname.length;
        const correct = seed % 5 !== 0;
        answers[player.id] = {
          choiceIndex: correct ? question.correctIndex : (question.correctIndex + seed + 1) % 4,
          answeredAt: now + index * 85,
          responseMs: Math.min(timeLimitMs, 1100 + seed * 210),
        };
      });

      return { ...active, answers };
    });
  }, [code]);

  useEffect(() => {
    if (!isHost || !room || room.phase !== "question") return;
    if (!room.players.some((player) => player.bot && !room.answers[player.id])) return;
    const timer = window.setTimeout(answerBots, room.demo ? 520 : 850);
    return () => window.clearTimeout(timer);
  }, [answerBots, isHost, room]);

  function pauseGame() {
    updateRoom(code, (active) => ({
      ...active,
      previousPhase: active.phase,
      phase: "paused",
      pausedRemainingMs: Math.max(0, active.settings.timePerQuestion * 1000 - (Date.now() - (active.questionStartedAt ?? Date.now()))),
      questionStartedAt: null,
    }));
  }

  function resumeGame() {
    updateRoom(code, (active) => ({
      ...active,
      phase: active.previousPhase ?? "question",
      questionStartedAt:
        active.previousPhase === "question"
          ? Date.now() - (active.settings.timePerQuestion * 1000 - (active.pausedRemainingMs ?? active.settings.timePerQuestion * 1000))
          : active.questionStartedAt,
    }));
  }

  function nextQuestion() {
    if (!room || !quiz) return;
    if (room.currentQuestion >= quiz.questions.length - 1) updateRoom(code, (active) => ({ ...active, phase: "final" }));
    else startQuestion(room.currentQuestion + 1);
  }

  function endGame() {
    if (window.confirm("End the game and show final scores?")) {
      updateRoom(code, (active) => ({ ...active, phase: "final", questionStartedAt: null }));
    }
  }

  function kickPlayer(id: string) {
    updateRoom(code, (active) => ({ ...active, players: active.players.filter((player) => player.id !== id) }));
  }

  async function copyLink() {
    const link = `${window.location.origin}/join?code=${code}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copy this invite link:", link);
    }
  }

  if (checking) {
    return (
      <RoomBackdrop>
        <div className="grid min-h-screen place-items-center text-center">
          <div>
            <div className="mx-auto grid h-20 w-20 place-items-center rounded-[1.4rem] border border-orange-300/28 bg-orange-400/12 text-orange-100">
              RR
            </div>
            <p className="mt-5 font-bold text-white/45">Finding room {code}...</p>
          </div>
        </div>
      </RoomBackdrop>
    );
  }

  if (!room || !quiz) {
    return (
      <RoomBackdrop>
        <AppNav minimal />
        <div className="mx-auto grid min-h-[75vh] max-w-xl place-items-center px-5 text-center">
          <div>
            <h1 className="display-font mt-6 text-5xl font-black">ROOM NOT FOUND.</h1>
            <p className="mx-auto mt-4 max-w-md text-white/48">That code may be mistyped, expired, or living in another browser profile.</p>
            <Link href="/join" className="glow-button focus-ring mt-7 inline-flex min-h-14 items-center rounded-2xl bg-white px-6 font-black text-black">
              Try another code
            </Link>
          </div>
        </div>
      </RoomBackdrop>
    );
  }

  if (room.phase === "lobby") {
    return <Lobby room={room} quiz={quiz} isHost={isHost} me={me} code={code} copied={copied} connection={connection} copyLink={copyLink} kickPlayer={kickPlayer} startQuestion={() => startQuestion(0)} />;
  }

  if (!isHost && !me) {
    return (
      <RoomBackdrop>
        <AppNav minimal />
        <div className="mx-auto grid min-h-[75vh] max-w-lg place-items-center px-5 text-center">
          <div>
            <h1 className="display-font mt-5 text-5xl font-black">YOU ARE NOT IN YET.</h1>
            <p className="mt-3 text-white/45">Check in before trying to sneak into the game.</p>
            <Link href={`/join?code=${code}`} className="mt-7 inline-flex rounded-2xl bg-teal-400 px-6 py-4 font-black text-black">
              Join room {code}
            </Link>
          </div>
        </div>
      </RoomBackdrop>
    );
  }

  if (room.phase === "paused") return <Paused isHost={isHost} resumeGame={resumeGame} endGame={endGame} />;
  const reactionControls = gameReactions.currentRoundId ? (
    <ReactionControls
      key={`${room.phase}:${gameReactions.currentRoundId}`}
      available={gameReactions.available}
      coolingDown={gameReactions.coolingDown}
      sendReaction={gameReactions.sendReaction}
    />
  ) : null;
  const reactionLayer = <FloatingReactionLayer reactions={gameReactions.reactions} />;
  if (room.phase === "question" && currentQuestion) {
    return <QuestionScreen room={room} question={currentQuestion} quizLength={quiz.questions.length} isHost={isHost} me={me} remainingMs={remainingMs} answer={answer} reveal={revealAnswers} pause={pauseGame} end={endGame} reactionControls={reactionControls} reactionLayer={reactionLayer} />;
  }
  if (room.phase === "reveal" && currentQuestion) {
    return <RevealScreen room={room} question={currentQuestion} isHost={isHost} me={me} leaderboard={() => updateRoom(code, (active) => ({ ...active, phase: "leaderboard" }))} reactionControls={reactionControls} reactionLayer={reactionLayer} />;
  }
  if (room.phase === "leaderboard") return <Leaderboard room={room} quizLength={quiz.questions.length} isHost={isHost} next={nextQuestion} end={endGame} reactionControls={reactionControls} reactionLayer={reactionLayer} />;
  return <FinalScreen room={room} isHost={isHost} quizTitle={quiz.title} />;
}

function Lobby({
  room,
  quiz,
  isHost,
  me,
  code,
  copied,
  connection,
  copyLink,
  kickPlayer,
  startQuestion,
}: {
  room: GameRoom;
  quiz: NonNullable<ReturnType<typeof getQuiz>>;
  isHost: boolean;
  me?: Player;
  code: string;
  copied: boolean;
  connection: string;
  copyLink: () => void;
  kickPlayer: (id: string) => void;
  startQuestion: () => void;
}) {
  const canStart = room.players.length >= 2;
  return (
    <RoomBackdrop>
      <div className="relative z-20 flex items-center justify-between px-5 py-5 sm:px-8">
        <Brand />
        <span className={`rounded-full border px-3 py-1.5 text-xs font-bold ${connection === "live" ? "border-teal-400/20 bg-teal-400/8 text-teal-300" : "border-yellow-400/20 bg-yellow-400/8 text-yellow-200"}`}>
          {connection === "live" ? "Live room" : "Reconnecting"}
        </span>
      </div>
      <div className="relative z-10 mx-auto grid min-h-[calc(100vh-90px)] max-w-7xl gap-8 px-5 pb-10 sm:px-8 lg:grid-cols-[.82fr_1.18fr] lg:items-center">
        <section className="animate-slide-up text-center lg:text-left">
          <TinyPill color="orange">{room.demo ? "Demo lobby" : isHost ? "Your lobby" : "Waiting room"}</TinyPill>
          <p className="mt-6 text-xs font-black uppercase tracking-[.22em] text-white/35">Room code</p>
          <button onClick={copyLink} className="focus-ring group mt-1 rounded-2xl" title="Copy invite link" type="button">
            <span className="mono-font text-[clamp(4rem,10vw,7.5rem)] font-black leading-none tracking-[.05em] text-gradient">{code}</span>
            <span className="mt-3 block text-sm font-bold text-white/35 transition group-hover:text-white">{copied ? "Invite link copied" : "Click to copy invite link"}</span>
          </button>
          <div className="mx-auto mt-8 flex max-w-md items-center gap-4 rounded-2xl border border-white/8 bg-white/[.035] p-4 text-left lg:mx-0">
            <span className="grid h-12 w-12 place-items-center rounded-xl text-2xl" style={{ background: `${quiz.accent}22` }}>{quiz.emoji}</span>
            <span>
              <strong className="block">{quiz.title}</strong>
              <small className="text-white/35">{quiz.questions.length} questions / {MODE_INFO[room.settings.mode].label}</small>
            </span>
          </div>
          <div className="mx-auto mt-4 grid max-w-md grid-cols-2 gap-2 text-left lg:mx-0">
            <LobbyRule label="Timer" value={`${room.settings.timePerQuestion}s`} />
            <LobbyRule label="Roast Guard" value={room.settings.roastGuard ? "On" : "Off"} />
            <LobbyRule label="Intensity" value={room.settings.roastIntensity} />
            <LobbyRule label="Late join" value={room.settings.allowLateJoin ? "On" : "Off"} />
          </div>
          {isHost ? (
            <button disabled={!canStart} onClick={startQuestion} className="glow-button focus-ring mt-7 min-h-16 w-full max-w-md rounded-2xl bg-gradient-to-r from-orange-500 to-yellow-400 text-lg font-black text-black disabled:cursor-not-allowed disabled:opacity-35" type="button">
              {canStart ? "Start the game" : "Need at least 2 players"}
            </button>
          ) : (
            <div className="mx-auto mt-8 max-w-md rounded-2xl border border-violet-400/20 bg-violet-400/8 p-5 lg:mx-0">
              <p className="mt-2 font-black">You are in{me ? `, ${me.nickname}` : ""}.</p>
              <p className="mt-1 text-sm text-white/40">The host is choosing the perfect moment for dramatic tension.</p>
            </div>
          )}
        </section>
        <section className="glass min-h-[480px] rounded-[2.2rem] p-5 sm:p-7">
          <div className="flex items-center justify-between border-b border-white/8 pb-5">
            <div>
              <p className="text-xs font-black uppercase tracking-[.18em] text-white/35">Players in the room</p>
              <h2 className="display-font mt-1 text-3xl font-black">THE LINEUP</h2>
            </div>
            <span className="mono-font rounded-xl bg-white/5 px-3 py-2 text-sm font-bold text-white/45">
              <AnimatedNumber value={room.players.length} duration={180} />/{room.settings.maxPlayers}
            </span>
          </div>
          {room.players.length ? (
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {room.players.map((player, index) => (
                <div key={player.id} className={`animate-pop group flex items-center gap-3 rounded-2xl border border-white/8 bg-white/[.035] p-3 ${player.bot ? "bot-join-card" : ""}`} style={{ animationDelay: `${index * 70}ms` }}>
                  <span className="grid h-12 w-12 place-items-center rounded-xl text-2xl" style={{ background: `${avatarFor(player.avatarId).color}20` }}>{avatarFor(player.avatarId).emoji}</span>
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate">{player.nickname}</strong>
                    <small className="text-white/35">{player.bot ? "Auto-ready" : "Ready"}</small>
                  </span>
                  {player.bot && <span className="bot-badge">BOT</span>}
                  {player.id === me?.id && <span className="text-[10px] font-black uppercase text-teal-300">{isHost ? "Host" : "You"}</span>}
                  {isHost && player.id !== me?.id && (
                    <button onClick={() => kickPlayer(player.id)} title={`Remove ${player.nickname}`} className="focus-ring rounded-lg p-2 text-white/20 opacity-0 transition hover:bg-red-400/10 hover:text-red-200 group-hover:opacity-100" type="button">
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="grid h-80 place-items-center text-center">
              <div>
                <strong className="mt-3 block">The room is open.</strong>
                <p className="mt-2 text-sm text-white/35">Share the code to fill the lobby.</p>
              </div>
            </div>
          )}
        </section>
      </div>
    </RoomBackdrop>
  );
}

function LobbyRule({ label, value }: { label: string; value: string }) {
  return (
    <span className="rounded-xl border border-white/8 bg-white/[.035] px-3 py-2">
      <small className="block text-[10px] font-black uppercase tracking-[.12em] text-white/30">{label}</small>
      <strong className="mt-1 block text-sm capitalize text-white">{value}</strong>
    </span>
  );
}

function GameTop({ room, label, right }: { room: GameRoom; label: string; right?: React.ReactNode }) {
  return (
    <header className="relative z-20 flex items-center justify-between gap-4 px-5 py-5 sm:px-8">
      <Brand compact />
      <div className="text-center">
        <p className="text-[10px] font-black uppercase tracking-[.2em] text-white/30">{label}</p>
        <p className="mono-font text-sm font-black">{room.code}</p>
      </div>
      <div className="min-w-9 text-right">{right}</div>
    </header>
  );
}

function TimerRing({ remainingMs, timeLimitMs }: { remainingMs: number; timeLimitMs: number }) {
  const seconds = Math.ceil(remainingMs / 1000);
  const percent = Math.max(0, Math.min(100, (remainingMs / timeLimitMs) * 100));
  const radius = 25;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (percent / 100) * circumference;
  const critical = percent < 25;

  return (
    <div className={`timer-ring hud-bracketed ${critical ? "is-critical" : ""}`}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle className="timer-ring-track" cx="32" cy="32" r={radius} fill="none" strokeWidth="5" />
        <circle
          className="timer-ring-progress"
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          strokeLinecap="round"
          strokeWidth="5"
          style={{ strokeDasharray: circumference, strokeDashoffset: dashOffset } as CSSProperties}
        />
      </svg>
      <AnimatedNumber value={seconds} suffix="s" duration={120} className="timer-ring-number" />
    </div>
  );
}

function QuestionScreen({
  room,
  question,
  quizLength,
  isHost,
  me,
  remainingMs,
  answer,
  reveal,
  pause,
  end,
  reactionControls,
  reactionLayer,
}: {
  room: GameRoom;
  question: QuizQuestion;
  quizLength: number;
  isHost: boolean;
  me?: Player;
  remainingMs: number;
  answer: (index: number) => void;
  reveal: () => void;
  pause: () => void;
  end: () => void;
  reactionControls: React.ReactNode;
  reactionLayer: React.ReactNode;
}) {
  const selected = me ? room.answers[me.id]?.choiceIndex : undefined;
  const percent = Math.max(0, (remainingMs / (room.settings.timePerQuestion * 1000)) * 100);
  const ranked = sortPlayers(room.players).slice(0, 3);
  const wildTwist = room.settings.mode === "wild" ? wildTwistFor(room.currentQuestion, quizLength) : null;
  return (
    <RoomBackdrop overlay={reactionLayer}>
      <GameTop
        room={room}
        label={`${MODE_INFO[room.settings.mode].icon} ${MODE_INFO[room.settings.mode].label}`}
        right={
          <span className="mono-font text-sm font-bold text-white/45">
            <AnimatedNumber value={Object.keys(room.answers).length} duration={140} />/{room.players.length} locked
          </span>
        }
      />
      <div className="relative z-10 mx-auto grid min-h-[calc(100vh-90px)] max-w-7xl gap-6 px-5 pb-8 sm:px-8 lg:grid-cols-[1fr_280px]">
        <section className="flex flex-col justify-center">
          <div className="flex items-center gap-4">
            <span className="mono-font text-sm font-black text-white/40">{String(room.currentQuestion + 1).padStart(2, "0")}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/8">
              <div className={`h-full rounded-full transition-[width] duration-100 ${percent < 25 ? "bg-red-400" : "bg-gradient-to-r from-violet-500 to-orange-400"}`} style={{ width: `${percent}%` }} />
            </div>
            <TimerRing remainingMs={remainingMs} timeLimitMs={room.settings.timePerQuestion * 1000} />
          </div>
          <div className="mt-4 flex flex-wrap justify-center gap-2 text-xs font-black uppercase tracking-[.14em] text-white/45">
            <span className="rounded-full border border-orange-300/18 bg-orange-400/8 px-3 py-1.5">Roast Guard {room.settings.roastGuard ? "on" : "off"}</span>
            <span className="rounded-full border border-teal-300/18 bg-teal-400/8 px-3 py-1.5">Player streaks live</span>
            {wildTwist && (
              <span className="wild-twist-chip">
                <Icons.Jester size={14} /> Wild twist active: {wildTwist.label}
              </span>
            )}
          </div>
          <p className="mt-8 text-center text-xs font-black uppercase tracking-[.2em] text-orange-300">Question {room.currentQuestion + 1}</p>
          <h1 className="display-font mx-auto mt-4 max-w-4xl text-center text-[clamp(2.5rem,6vw,5.8rem)] font-black leading-[.98]">{question.prompt}</h1>
          <div className="mx-auto mt-10 grid w-full max-w-5xl gap-3 sm:grid-cols-2">
            {question.choices.map((choice, index) => (
              <button
                disabled={!me || selected !== undefined}
                onClick={() => answer(index)}
                key={choice}
                className={`focus-ring group flex min-h-24 items-center gap-4 rounded-2xl border p-4 text-left text-lg font-black transition-all sm:p-5 sm:text-xl ${answerStyles[index]} ${selected === index ? "scale-[1.015] border-white/80 ring-4 ring-white/10" : ""} ${selected !== undefined && selected !== index ? "opacity-35" : ""} disabled:cursor-default`}
                type="button"
              >
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-black/20 text-sm text-white/55">{String.fromCharCode(65 + index)}</span>
                <span>{choice}</span>
                {selected === index && <span className="ml-auto text-teal-300">Locked</span>}
              </button>
            ))}
          </div>
          {selected !== undefined && <p className="answer-lock-toast animate-pop mt-5 text-center text-sm font-bold text-teal-300">Answer locked. The room is catching up.</p>}
          {isHost && <HostBar><button onClick={pause}>Pause</button><button onClick={end}>End game</button><button onClick={reveal} className="primary">Reveal now</button></HostBar>}
        </section>
        <aside className="scoreboard-panel hud-cut-corner hud-bracketed self-center p-4">
          <p className="text-xs font-black uppercase tracking-[.16em] text-white/35">Mini leaderboard</p>
          <div className="mt-4 grid gap-2">
            {ranked.map((player, index) => (
              <div key={player.id} className="scoreboard-row hud-cut-corner flex items-center gap-3 p-3">
                <span className="mono-font text-sm text-white/35">{index + 1}</span>
                <strong className="min-w-0 flex-1 truncate text-sm">{player.nickname}</strong>
                {player.bot && <span className="bot-badge compact">BOT</span>}
                <span className="mono-font text-sm font-black">
                  <AnimatedNumber value={player.score} duration={300} />
                </span>
              </div>
            ))}
          </div>
          <div className="mt-4">{reactionControls}</div>
        </aside>
      </div>
    </RoomBackdrop>
  );
}

function RevealScreen({ room, question, isHost, me, leaderboard, reactionControls, reactionLayer }: { room: GameRoom; question: QuizQuestion; isHost: boolean; me?: Player; leaderboard: () => void; reactionControls: React.ReactNode; reactionLayer: React.ReactNode }) {
  const answer = me ? room.answers[me.id] : undefined;
  const correct = answer?.choiceIndex === question.correctIndex;
  const streakProgress = me ? Math.min(100, Math.max(8, me.streak * 20)) : 0;
  return (
    <RoomBackdrop overlay={reactionLayer}>
      <GameTop room={room} label="Answer reveal" right={<span className="text-sm font-bold text-white/45">Roast Guard {room.settings.roastGuard ? "on" : "off"}</span>} />
      <div className="relative z-10 mx-auto flex min-h-[calc(100vh-90px)] max-w-5xl flex-col justify-center px-5 pb-10 sm:px-8">
        <div className="text-center">
          <TinyPill color={correct ? "mint" : "orange"}>{isHost ? "Results are in" : correct ? "Correct answer" : "Plot twist"}</TinyPill>
          <h1 className="display-font mt-5 text-4xl font-black sm:text-6xl">{question.prompt}</h1>
        </div>
        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          {question.choices.map((choice, index) => (
            <div key={choice} className={`answer-reveal-card flex min-h-20 items-center gap-4 rounded-2xl border p-4 font-black ${index === question.correctIndex ? "is-correct border-teal-300/60 bg-teal-400/15 text-teal-100" : "is-wrong border-white/6 bg-white/[.025] text-white/25"}`}>
              <span>{String.fromCharCode(65 + index)}</span>
              <span>{choice}</span>
              {index === question.correctIndex && <span className="ml-auto text-xs uppercase tracking-wider">Correct</span>}
            </div>
          ))}
        </div>
        {question.explanation && (
          <div className="mx-auto mt-5 max-w-3xl rounded-2xl border border-white/8 bg-white/[.035] p-4 text-center text-sm text-white/48">
            <strong className="text-white/75">Quick fact:</strong> {question.explanation}
          </div>
        )}
        {me && (
          <div className={`mx-auto mt-6 w-full max-w-2xl animate-pop rounded-[2rem] border p-6 text-center ${correct ? "border-teal-400/25 bg-teal-400/8" : "border-orange-400/25 bg-orange-400/8"}`}>
            <p className="display-font text-2xl font-black">&quot;{me.lastMessage}&quot;</p>
            <div className="mt-4 flex justify-center gap-6 text-sm">
              <span><strong className="mono-font block text-xl text-white">+<AnimatedNumber value={me.lastGain} duration={360} /></strong><small className="text-white/35">points</small></span>
              <span><strong className="mono-font block text-xl text-white"><AnimatedNumber value={me.streak} suffix="x" duration={240} /></strong><small className="text-white/35">streak</small></span>
              <span><strong className="mono-font block text-xl text-white"><AnimatedNumber value={me.score} duration={520} /></strong><small className="text-white/35">total</small></span>
            </div>
            <div className="mx-auto mt-5 max-w-md text-left">
              <div className="mb-2 flex justify-between text-[10px] font-black uppercase tracking-[.16em] text-white/32">
                <span>Streak charge</span>
                <span>{Math.min(me.streak, 5)}/5</span>
              </div>
              <div className="reward-bar h-2.5">
                <div
                  key={`streak-${me.streak}`}
                  className="reward-bar-fill bg-gradient-to-r from-cyan-300 via-orange-300 to-yellow-200"
                  style={{ width: `${streakProgress}%` }}
                />
              </div>
            </div>
          </div>
        )}
        <div className="mx-auto mt-5 flex w-full max-w-2xl justify-end">{reactionControls}</div>
        {isHost && <HostBar><span className="text-sm text-white/35">Everyone gets the same answer reveal.</span><button onClick={leaderboard} className="primary">Show leaderboard</button></HostBar>}
      </div>
    </RoomBackdrop>
  );
}

function Leaderboard({ room, quizLength, isHost, next, end, reactionControls, reactionLayer }: { room: GameRoom; quizLength: number; isHost: boolean; next: () => void; end: () => void; reactionControls: React.ReactNode; reactionLayer: React.ReactNode }) {
  const ranked = sortPlayers(room.players);
  return (
    <RoomBackdrop overlay={reactionLayer}>
      <GameTop room={room} label="Live standings" />
      <div className="relative z-10 mx-auto max-w-4xl px-5 pb-10 sm:px-8">
        <div className="text-center">
          <TinyPill color="violet">After question {room.currentQuestion + 1}</TinyPill>
          <h1 className="display-font mt-4 text-5xl font-black sm:text-7xl">THE PECKING ORDER.</h1>
        </div>
        <div className="scoreboard-panel hud-cut-corner hud-bracketed mt-8 space-y-3 p-4 sm:p-6">
          {ranked.map((player, index) => (
            <div key={player.id} className="scoreboard-row hud-cut-corner animate-pop flex items-center gap-3 p-3 sm:p-4" style={{ animationDelay: `${index * 85}ms` }}>
              <span className={`mono-font grid h-10 w-10 place-items-center rounded-xl font-black ${index === 0 ? "bg-yellow-300 text-black" : "bg-white/5 text-white/35"}`}>{index + 1}</span>
              <span className="grid h-12 w-12 place-items-center rounded-xl text-2xl" style={{ background: `${avatarFor(player.avatarId).color}20` }}>{avatarFor(player.avatarId).emoji}</span>
              <span className="min-w-0 flex-1"><strong className="block truncate">{player.nickname} {player.bot && <em className="bot-inline">BOT</em>}</strong><small className="text-white/32">{player.lastMessage}</small></span>
              {player.lastGain > 0 && (
                <span className="hidden rounded-lg bg-teal-400/10 px-2 py-1 text-xs font-black text-teal-300 sm:block">
                  +<AnimatedNumber value={player.lastGain} duration={260} />
                </span>
              )}
              <span className="mono-font min-w-20 text-right text-lg font-black">
                <AnimatedNumber value={player.score} duration={440} />
              </span>
            </div>
          ))}
        </div>
        <div className="mt-5 flex justify-end">{reactionControls}</div>
        {isHost ? <HostBar><button onClick={end}>End game</button><button onClick={next} className="primary">{room.currentQuestion >= quizLength - 1 ? "Final results" : "Next question"}</button></HostBar> : <p className="mt-6 text-center text-sm font-bold text-white/35">Catch your breath. The host has the next move.</p>}
      </div>
    </RoomBackdrop>
  );
}

function Paused({ isHost, resumeGame, endGame }: { isHost: boolean; resumeGame: () => void; endGame: () => void }) {
  return (
    <RoomBackdrop>
      <AppNav minimal />
      <div className="relative z-10 grid min-h-[75vh] place-items-center px-5 text-center">
        <div>
          <h1 className="display-font mt-5 text-6xl font-black">INTERMISSION.</h1>
          <p className="mt-3 text-white/45">Hydrate. Regroup. Pretend you knew the last one.</p>
          {isHost ? <div className="mt-7 flex justify-center gap-3"><button onClick={endGame} className="focus-ring rounded-2xl border border-white/10 bg-white/5 px-5 py-4 font-bold">End game</button><button onClick={resumeGame} className="glow-button focus-ring rounded-2xl bg-white px-6 py-4 font-black text-black">Resume</button></div> : <p className="mt-7 text-sm font-bold text-violet-300">Waiting for the host...</p>}
        </div>
      </div>
    </RoomBackdrop>
  );
}

function FinalScreen({ room, isHost, quizTitle }: { room: GameRoom; isHost: boolean; quizTitle: string }) {
  const ranked = sortPlayers(room.players);
  const podium = [ranked[1], ranked[0], ranked[2]];
  const heights = ["h-32", "h-44", "h-24"];
  const awardLabels = ["Fastest Answer", "Biggest Comeback", "Hottest Streak"];
  return (
    <RoomBackdrop>
      <GameTop room={room} label="Final results" />
      <div className="relative z-10 mx-auto max-w-5xl px-5 pb-14 text-center sm:px-8">
        <TinyPill color="orange">{quizTitle} complete</TinyPill>
        <h1 className="display-font mt-4 text-5xl font-black sm:text-7xl">THE ROOM HAS <span className="text-orange-400">SPOKEN.</span></h1>
        {ranked.length > 0 ? (
          <>
            <div className="mx-auto mt-12 flex max-w-2xl items-end justify-center gap-2 sm:gap-4">
              {podium.map((player, index) => player ? (
                <div key={player.id} className="flex w-1/3 animate-slide-up flex-col items-center" style={{ animationDelay: `${index * 140}ms` }}>
                  <span className="mb-2 text-4xl sm:text-6xl">{index === 1 ? "1" : avatarFor(player.avatarId).emoji}</span>
                  <strong className="mb-3 max-w-full truncate text-sm sm:text-base">{player.nickname}</strong>
                  <div className={`flex w-full flex-col items-center justify-start rounded-t-2xl border border-b-0 border-white/10 pt-4 ${heights[index]} ${index === 1 ? "bg-gradient-to-b from-yellow-300/25 to-yellow-300/5" : "bg-white/[.045]"}`}>
                    <span className="mono-font text-lg font-black sm:text-2xl">
                      <AnimatedNumber value={player.score} duration={540} />
                    </span>
                    <span className="mt-2 text-2xl">{index === 1 ? "1" : index === 0 ? "2" : "3"}</span>
                  </div>
                </div>
              ) : <div key={index} className="w-1/3" />)}
            </div>
            <div className="glass mt-8 grid gap-3 rounded-[2rem] p-5 sm:grid-cols-3">
              {ranked.slice(0, 3).map((player, index) => {
                const badge = playerBadge(player, index);
                return (
                  <div key={player.id} className="rounded-2xl bg-white/[.035] p-4">
                    <span className="text-xs font-black uppercase tracking-[.14em] text-orange-200">{awardLabels[index] ?? badge.label}</span>
                    <strong className="mt-2 block">{badge.label}</strong>
                    <small className="mt-1 block text-white/35">
                      {player.nickname} / <AnimatedNumber value={player.correctCount} duration={220} /> correct / best streak <AnimatedNumber value={player.bestStreak} suffix="x" duration={220} />
                    </small>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <p className="mt-10 text-white/40">No players finished this round. The room remains unroasted.</p>
        )}
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link href="/" className="focus-ring rounded-2xl border border-white/10 bg-white/5 px-6 py-4 font-black">Back home</Link>
          {isHost && <Link href="/host" className="glow-button focus-ring rounded-2xl bg-gradient-to-r from-orange-500 to-yellow-400 px-6 py-4 font-black text-black">Host another game</Link>}
        </div>
        <p className="mt-6 text-xs font-bold uppercase tracking-[.18em] text-white/22">Screenshot it. The scoreboard remembers.</p>
      </div>
    </RoomBackdrop>
  );
}

function HostBar({ children }: { children: React.ReactNode }) {
  return <div className="sticky bottom-4 z-40 mx-auto mt-7 flex w-full max-w-3xl items-center justify-end gap-2 rounded-[1.3rem] border border-white/10 bg-[#151220]/92 p-2.5 shadow-2xl backdrop-blur-xl [&>button]:focus-ring [&>button]:rounded-xl [&>button]:px-4 [&>button]:py-3 [&>button]:text-sm [&>button]:font-black [&>button]:text-white/55 [&>button]:transition [&>button:hover]:bg-white/5 [&>.primary]:ml-auto [&>.primary]:bg-white [&>.primary]:text-black [&>.primary:hover]:bg-white/90">{children}</div>;
}

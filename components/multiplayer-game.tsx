"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Brand, TinyPill } from "@/components/brand";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Icons } from "@/components/ui/icons";
import { multiplayerRoomClient } from "@/lib/multiplayer/browser-room-client";
import { browserLobbyRealtimeTransport } from "@/lib/multiplayer/browser-lobby-realtime";
import {
  createCoalescedLobbyRefresh,
  createLobbyRealtimeController,
  type CoalescedLobbyRefresh,
} from "@/lib/multiplayer/lobby-realtime";
import { multiplayerErrorMessage, type MultiplayerClientError } from "@/lib/multiplayer/room-client";
import { createSubmissionGate } from "@/lib/multiplayer/submission-gate";
import type { GameStateRpcResponse } from "@/lib/multiplayer/rpc-types";
import { AVATARS } from "@/lib/quiz-data";

type GameLoadState =
  | { kind: "loading" }
  | { kind: "ready"; data: GameStateRpcResponse }
  | { kind: "error"; error: MultiplayerClientError };

function avatarFor(id: string) {
  return AVATARS.find((avatar) => avatar.id === id) ?? AVATARS[0];
}

function GameBackdrop({ children }: { children: React.ReactNode }) {
  return (
    <main className="room-theme-shell relative min-h-screen overflow-hidden">
      <div className="soft-grid pointer-events-none absolute inset-0" />
      <div className="room-theme-line room-theme-line-top pointer-events-none absolute left-0 top-24 h-px w-2/3" />
      <div className="room-theme-line room-theme-line-bottom pointer-events-none absolute bottom-24 right-0 h-px w-1/2" />
      {children}
    </main>
  );
}

function formatRemaining(milliseconds: number) {
  return Math.max(0, Math.ceil(milliseconds / 1000));
}

export function MultiplayerGame({ code }: { code: string }) {
  const [loadState, setLoadState] = useState<GameLoadState>({ kind: "loading" });
  const [retryKey, setRetryKey] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<number | null>(null);
  const [mutation, setMutation] = useState<"answering" | "advancing" | "refreshing" | null>(null);
  const [actionError, setActionError] = useState("");
  const [clock, setClock] = useState(() => Date.now());
  const [serverOffset, setServerOffset] = useState(0);
  const mounted = useRef(false);
  const latestState = useRef<GameStateRpcResponse | null>(null);
  const deadlineRefreshKey = useRef<string | null>(null);
  const deadlineRetryTimer = useRef<number | null>(null);
  const refreshCoordinator = useRef<CoalescedLobbyRefresh<Awaited<ReturnType<typeof multiplayerRoomClient.getGameState>>> | null>(null);
  const actionGate = useRef(createSubmissionGate()).current;

  const commitState = useCallback((state: GameStateRpcResponse) => {
    const previousRoundId = latestState.current?.room.roundId;
    const previousPhase = latestState.current?.room.phase;
    latestState.current = state;
    setServerOffset(state.room.serverNow - Date.now());
    setLoadState({ kind: "ready", data: state });
    if (previousRoundId !== state.room.roundId || previousPhase !== state.room.phase || state.room.myAnswer) {
      setSelectedChoice(null);
    }
  }, []);

  const loadGame = useCallback(async () => {
    const result = await multiplayerRoomClient.getGameState(code);
    if (!mounted.current) return result;
    if (result.ok) commitState(result.data);
    else if (!latestState.current) setLoadState({ kind: "error", error: result.error });
    return result;
  }, [code, commitState]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (deadlineRetryTimer.current !== null) window.clearTimeout(deadlineRetryTimer.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      latestState.current = null;
      setLoadState({ kind: "loading" });
      const result = await multiplayerRoomClient.getGameState(code);
      if (!active || !mounted.current) return;
      if (result.ok) commitState(result.data);
      else setLoadState({ kind: "error", error: result.error });
    });
    return () => {
      active = false;
    };
  }, [code, commitState, retryKey]);

  useEffect(() => {
    const coordinator = createCoalescedLobbyRefresh({
      refresh: () => multiplayerRoomClient.getGameState(code),
      onResult(result) {
        if (!mounted.current) return;
        if (result.ok) commitState(result.data);
        else setActionError(multiplayerErrorMessage(result.error));
      },
    });
    refreshCoordinator.current = coordinator;
    const realtime = createLobbyRealtimeController({
      roomCode: code,
      transport: browserLobbyRealtimeTransport,
      requestRefresh: () => coordinator.request(),
    });
    return () => {
      realtime?.dispose();
      coordinator.dispose();
      if (refreshCoordinator.current === coordinator) refreshCoordinator.current = null;
    };
  }, [code, commitState]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  const room = loadState.kind === "ready" ? loadState.data.room : null;
  const remainingMs = room?.answerDeadline === null || room?.answerDeadline === undefined
    ? 0
    : Math.max(0, room.answerDeadline - (clock + serverOffset));

  useEffect(() => {
    if (!room || room.phase !== "question" || remainingMs > 0) return;
    const key = `${room.roundId}:${room.currentQuestion}`;
    if (deadlineRefreshKey.current === key) return;
    deadlineRefreshKey.current = key;
    void refreshCoordinator.current?.request().then((result) => {
      if (!mounted.current || result?.ok) return;
      deadlineRetryTimer.current = window.setTimeout(() => {
        if (!mounted.current || deadlineRefreshKey.current !== key) return;
        deadlineRefreshKey.current = null;
        setClock(Date.now());
      }, 2000);
    });
  }, [clock, remainingMs, room]);

  async function refreshGame() {
    setMutation("refreshing");
    setActionError("");
    try {
      const result = refreshCoordinator.current
        ? await refreshCoordinator.current.request()
        : await loadGame();
      if (result && !result.ok && mounted.current) setActionError(multiplayerErrorMessage(result.error));
    } finally {
      if (mounted.current) setMutation(null);
    }
  }

  async function submitAnswer() {
    const current = latestState.current?.room;
    if (!current || current.phase !== "question" || !current.currentPlayerEligible || selectedChoice === null || current.myAnswer) return;
    await actionGate.run(async () => {
      if (!mounted.current) return;
      setMutation("answering");
      setActionError("");
      try {
        const result = await multiplayerRoomClient.submitAnswer({
          roomCode: current.code,
          roundId: current.roundId,
          questionIndex: current.currentQuestion,
          choiceIndex: selectedChoice,
        });
        if (!mounted.current) return;
        if (!result.ok) {
          setActionError(multiplayerErrorMessage(result.error));
          await refreshCoordinator.current?.request();
          return;
        }
        await refreshCoordinator.current?.request();
      } finally {
        if (mounted.current) setMutation(null);
      }
    });
  }

  async function advanceGame() {
    const current = latestState.current?.room;
    if (!current?.canAdvance) return;
    await actionGate.run(async () => {
      if (!mounted.current) return;
      setMutation("advancing");
      setActionError("");
      try {
        const result = await multiplayerRoomClient.advanceGame({
          roomCode: current.code,
          expectedRoundId: current.roundId,
          expectedQuestionIndex: current.currentQuestion,
        });
        if (!mounted.current) return;
        if (!result.ok) {
          setActionError(multiplayerErrorMessage(result.error));
          await refreshCoordinator.current?.request();
          return;
        }
        commitState(result.data);
      } finally {
        if (mounted.current) setMutation(null);
      }
    });
  }

  if (loadState.kind === "loading") {
    return (
      <GameBackdrop>
        <div className="grid min-h-screen place-items-center px-5 text-center" role="status" aria-live="polite">
          <div>
            <div className="mx-auto grid h-20 w-20 place-items-center rounded-[1.4rem] border border-orange-300/28 bg-orange-400/12 text-orange-100">RR</div>
            <p className="mt-5 font-bold text-white/45">Loading the authoritative game state...</p>
          </div>
        </div>
      </GameBackdrop>
    );
  }

  if (loadState.kind === "error") {
    return (
      <GameBackdrop>
        <div className="relative z-20 flex items-center justify-between px-5 py-5 sm:px-8"><Brand /></div>
        <div className="mx-auto grid min-h-[75vh] max-w-xl place-items-center px-5 text-center">
          <div>
            <TinyPill color="orange">Game unavailable</TinyPill>
            <h1 className="display-font mt-6 text-5xl font-black">SYNC FAILED.</h1>
            <p role="alert" className="mx-auto mt-4 max-w-md text-white/55">{multiplayerErrorMessage(loadState.error)}</p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              {loadState.error.retryable && (
                <button type="button" onClick={() => setRetryKey((value) => value + 1)} className="glow-button focus-ring min-h-14 rounded-2xl bg-white px-6 font-black text-black">Retry game sync</button>
              )}
              <Link href={`/join?code=${code}`} className="focus-ring inline-flex min-h-14 items-center rounded-2xl border border-white/12 bg-white/5 px-6 font-black text-white">Return to join</Link>
            </div>
          </div>
        </div>
      </GameBackdrop>
    );
  }

  const game = loadState.data.room;
  const question = game.currentQuestionData;
  const revealed = game.phase === "reveal" || game.phase === "leaderboard" || game.phase === "final";
  const ownChoice = game.myAnswer?.choiceIndex ?? null;
  const correctChoice = revealed ? game.revealedAnswer?.correctAnswerIndex ?? null : null;
  const answerLocked = game.myAnswer !== null;
  const controlsDisabled = mutation !== null;
  const rankedPlayers = game.players;

  if (game.phase === "final") {
    return (
      <GameBackdrop>
        <div className="relative z-20 flex items-center justify-between px-5 py-5 sm:px-8">
          <Brand />
          <span className="rounded-full border border-teal-400/20 bg-teal-400/8 px-3 py-1.5 text-xs font-bold text-teal-300">Completed</span>
        </div>
        <div className="relative z-10 mx-auto max-w-4xl px-5 pb-16 pt-8 sm:px-8">
          <div className="text-center">
            <TinyPill color="orange">Final leaderboard</TinyPill>
            <h1 className="display-font mt-5 text-5xl font-black sm:text-7xl">THE FINAL ROAST.</h1>
            <p className="mt-3 text-white/45">{game.quizTitle} / Room {game.code}</p>
          </div>
          <div className="glass mt-9 rounded-[2rem] p-5 sm:p-7">
            <div className="grid gap-3">
              {rankedPlayers.map((player, index) => {
                const avatar = avatarFor(player.avatarId);
                return (
                  <div key={player.id} className="flex items-center gap-4 rounded-2xl border border-white/8 bg-white/[.035] p-4">
                    <span className="mono-font w-8 text-center text-xl font-black text-orange-300">#{index + 1}</span>
                    <span className="grid h-12 w-12 place-items-center rounded-xl text-2xl" style={{ background: `${avatar.color}20` }}>{avatar.emoji}</span>
                    <span className="min-w-0 flex-1"><strong className="block truncate">{player.nickname}</strong><small className="text-white/38">{player.correctCount} correct</small></span>
                    <strong className="mono-font text-xl"><AnimatedNumber value={player.score} duration={240} /> pts</strong>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="mt-7 flex justify-center gap-3">
            <Link href="/host" className="glow-button focus-ring inline-flex min-h-14 items-center rounded-2xl bg-gradient-to-r from-orange-500 to-yellow-300 px-6 font-black text-[#1b0d08]">Host another</Link>
            <Link href="/" className="focus-ring inline-flex min-h-14 items-center rounded-2xl border border-white/12 bg-white/5 px-6 font-black text-white">Home</Link>
          </div>
        </div>
      </GameBackdrop>
    );
  }

  return (
    <GameBackdrop>
      <div className="relative z-20 flex items-center justify-between px-5 py-5 sm:px-8">
        <Brand />
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-teal-400/20 bg-teal-400/8 px-3 py-1.5 text-xs font-bold text-teal-300">Live server state</span>
          <button type="button" onClick={refreshGame} disabled={controlsDisabled} className="focus-ring grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/5 text-white/55 disabled:opacity-45" aria-label="Refresh game state"><Icons.RotateCcw size={15} /></button>
        </div>
      </div>

      <div className="relative z-10 mx-auto grid max-w-7xl gap-6 px-5 pb-12 sm:px-8 lg:grid-cols-[1fr_320px]">
        <section className="glass rounded-[2rem] p-5 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-5">
            <div>
              <p className="text-xs font-black uppercase tracking-[.18em] text-white/35">{game.quizTitle}</p>
              <h1 className="display-font mt-1 text-3xl font-black">QUESTION {game.currentQuestion + 1} / {game.totalQuestions}</h1>
            </div>
            <div className={`mono-font rounded-2xl border px-4 py-3 text-2xl font-black ${remainingMs <= 5000 && game.phase === "question" ? "border-red-300/30 bg-red-400/10 text-red-200" : "border-orange-300/20 bg-orange-400/8 text-orange-200"}`}>
              {game.phase === "question" ? `${formatRemaining(remainingMs)}s` : "REVEAL"}
            </div>
          </div>

          <p className="mt-8 text-2xl font-black leading-tight sm:text-4xl">{question.prompt}</p>
          <div className="mt-7 grid gap-3 sm:grid-cols-2">
            {question.choices.map((choice, index) => {
              const selected = (answerLocked ? ownChoice : selectedChoice) === index;
              const correct = revealed && correctChoice === index;
              const incorrectOwn = revealed && ownChoice === index && correctChoice !== index;
              return (
                <button
                  key={`${game.roundId}:${index}`}
                  type="button"
                  onClick={() => setSelectedChoice(index)}
                  disabled={controlsDisabled || !game.currentPlayerEligible || answerLocked || game.phase !== "question" || remainingMs <= 0}
                  className={`focus-ring min-h-20 rounded-2xl border p-4 text-left font-bold transition disabled:cursor-default ${
                    correct
                      ? "border-teal-300/55 bg-teal-300/15 text-teal-50"
                      : incorrectOwn
                        ? "border-red-300/45 bg-red-400/12 text-red-50"
                        : selected
                          ? "border-orange-300/55 bg-orange-400/14 text-orange-50"
                          : "border-white/10 bg-white/[.035] text-white/75 hover:border-white/20 hover:bg-white/[.06]"
                  }`}
                >
                  <span className="mono-font mr-3 text-orange-300/70">{String.fromCharCode(65 + index)}</span>{choice}
                </button>
              );
            })}
          </div>

          {game.phase === "question" ? (
            <div className="mt-6">
              {!game.currentPlayerEligible ? (
                <div role="status" className="rounded-2xl border border-violet-300/18 bg-violet-400/8 p-4 text-violet-100"><strong>Watching this round.</strong> You joined after its eligible-player snapshot; you can answer when the host starts the next question.</div>
              ) : answerLocked ? (
                <div role="status" className="rounded-2xl border border-teal-300/20 bg-teal-300/8 p-4 text-teal-100"><strong>Answer locked.</strong> Waiting for the remaining eligible players or the server deadline.</div>
              ) : (
                <button type="button" onClick={submitAnswer} disabled={controlsDisabled || selectedChoice === null || remainingMs <= 0} className="glow-button focus-ring min-h-14 w-full rounded-2xl bg-gradient-to-r from-orange-500 to-yellow-300 px-6 font-black text-[#1b0d08] disabled:cursor-not-allowed disabled:opacity-45">{mutation === "answering" ? "Submitting securely..." : "Lock answer"}</button>
              )}
              <p className="mt-3 text-center text-xs text-white/35">{game.answerCount}/{game.eligiblePlayerCount} eligible answers received by the server</p>
            </div>
          ) : (
            <div className="mt-6 rounded-2xl border border-violet-300/18 bg-violet-400/8 p-5">
              <strong className="text-lg">{game.myAnswer?.correct ? `Correct — +${game.myAnswer.pointsAwarded ?? 0} points` : game.myAnswer ? "Incorrect — no points" : "No answer submitted — no points"}</strong>
              {game.revealedAnswer?.explanation && <p className="mt-2 text-sm text-white/55">{game.revealedAnswer.explanation}</p>}
              {game.canAdvance ? (
                <button type="button" onClick={advanceGame} disabled={controlsDisabled} className="glow-button focus-ring mt-5 min-h-14 w-full rounded-2xl bg-white px-6 font-black text-black disabled:opacity-45">{mutation === "advancing" ? "Advancing securely..." : game.currentQuestion + 1 >= game.totalQuestions ? "Open final leaderboard" : "Next question"}</button>
              ) : (
                <p className="mt-4 text-sm text-white/42">Waiting for the verified host to advance.</p>
              )}
            </div>
          )}

          {actionError && <div role="alert" className="mt-4 rounded-xl border border-red-300/24 bg-red-400/10 p-3 text-sm font-semibold text-red-100">{actionError}</div>}
        </section>

        <aside className="glass h-fit rounded-[2rem] p-5">
          <div className="flex items-center justify-between border-b border-white/8 pb-4"><h2 className="display-font text-2xl font-black">SCORES</h2><span className="text-xs font-bold text-white/35">Room {game.code}</span></div>
          <div className="mt-4 grid gap-3">
            {rankedPlayers.map((player, index) => {
              const avatar = avatarFor(player.avatarId);
              return (
                <div key={player.id} className="flex items-center gap-3 rounded-xl border border-white/8 bg-white/[.035] p-3">
                  <span className="mono-font w-5 text-xs font-black text-orange-300">{index + 1}</span>
                  <span className="grid h-10 w-10 place-items-center rounded-lg text-xl" style={{ background: `${avatar.color}20` }}>{avatar.emoji}</span>
                  <span className="min-w-0 flex-1"><strong className="block truncate text-sm">{player.nickname}{player.id === game.currentPlayerId ? " (You)" : ""}</strong><small className={player.connectionState === "connected" ? "text-teal-300/65" : "text-white/30"}>{player.connectionState}</small></span>
                  <strong className="mono-font text-sm"><AnimatedNumber value={player.score} duration={180} /></strong>
                </div>
              );
            })}
          </div>
        </aside>
      </div>
    </GameBackdrop>
  );
}

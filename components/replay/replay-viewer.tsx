"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import { AppNav } from "@/components/app-nav";
import { Icons } from "@/components/ui/icons";
import { recordBrowserTelemetry } from "@/lib/analytics/browser-telemetry";
import { browserReplayClient } from "@/lib/replay/browser-client";
import {
  replayErrorMessage,
  type ReplayClientError,
} from "@/lib/replay/client";
import type { ReplayEvent, ReplayPage } from "@/lib/replay/contracts";
import {
  REPLAY_SPEEDS,
  replayStepDelayMs,
  type ReplaySpeed,
} from "@/lib/replay/playback";
import {
  initialReplayState,
  reduceReplayEvents,
  type ReplayState,
} from "@/lib/replay/reducer";

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; replay: ReplayPage }
  | { kind: "error"; error: ReplayClientError | null };

function eventLabel(eventType: ReplayEvent["eventType"]) {
  return eventType
    .split(".")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function reconstruct(replay: ReplayPage, cursor: number) {
  try {
    return {
      ok: true as const,
      state: reduceReplayEvents(
        initialReplayState(replay.replayId, replay.quizTitle),
        replay.events.slice(0, cursor),
      ),
    };
  } catch {
    return { ok: false as const };
  }
}

function visibleEventMetadata(
  event: ReplayEvent | null,
  state: ReplayState,
) {
  if (!event) return "Move through the timeline to inspect canonical events.";
  if (
    state.phase === "question" &&
    (event.eventType === "answer.accepted" ||
      event.eventType === "score.changed")
  ) {
    return "Sealed until the round reveal.";
  }
  return JSON.stringify(event.metadata, null, 2);
}

function playerName(state: ReplayState, playerId: string) {
  return state.players.find((player) => player.id === playerId)?.displayName ??
    "Player";
}

export function ReplayViewer({
  replayId,
  publicShare,
}: {
  replayId: string;
  publicShare: boolean;
}) {
  const [loadState, setLoadState] = useState<LoadState>({ kind: "loading" });
  const [retry, setRetry] = useState(0);
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<ReplaySpeed>(1);
  const [shareId, setShareId] = useState<string | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    let active = true;
    const load = publicShare
      ? browserReplayClient.loadPublic(replayId)
      : browserReplayClient.loadParticipant(replayId);
    void load.then((result) => {
      if (!active) return;
      if (result.ok) {
        setLoadState({ kind: "ready", replay: result.data });
        setShareId(result.data.activeShareId);
        setCursor(0);
        setPlaying(false);
        void recordBrowserTelemetry({
          eventType: "replay.opened",
          category: publicShare ? "public" : "participant",
        });
      } else {
        setLoadState({ kind: "error", error: result.error });
      }
    });
    return () => {
      active = false;
    };
  }, [publicShare, replayId, retry]);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const replay = loadState.kind === "ready" ? loadState.replay : null;
  const reconstructed = useMemo(
    () => replay ? reconstruct(replay, cursor) : null,
    [cursor, replay],
  );
  const state = reconstructed?.ok ? reconstructed.state : null;
  const currentEvent = replay?.events[cursor - 1] ?? null;

  useEffect(() => {
    if (!playing || !replay || cursor >= replay.events.length) return;
    const nextEvent = replay.events[cursor]!;
    const delay = replayStepDelayMs(
      currentEvent,
      nextEvent,
      speed,
      reducedMotion,
    );
    const timer = globalThis.setTimeout(() => {
      setCursor((current) => {
        const next = Math.min(replay.events.length, current + 1);
        if (next >= replay.events.length) setPlaying(false);
        return next;
      });
    }, delay);
    return () => globalThis.clearTimeout(timer);
  }, [
    currentEvent,
    cursor,
    playing,
    reducedMotion,
    replay,
    speed,
  ]);

  const step = useCallback((delta: number) => {
    if (!replay) return;
    setPlaying(false);
    setCursor((current) =>
      Math.min(replay.events.length, Math.max(0, current + delta))
    );
  }, [replay]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("input, select, button, a, textarea")
      ) return;
      if (event.code === "Space") {
        event.preventDefault();
        setPlaying((value) => !value);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        step(1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        step(-1);
      } else if (event.key === "Home") {
        event.preventDefault();
        setPlaying(false);
        setCursor(0);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [step]);

  const toggleShare = useCallback(async () => {
    if (!replay || !replay.canShare || publicShare || shareBusy) return;
    setShareBusy(true);
    const result = await browserReplayClient.setShare(
      replay.replayId,
      !shareId,
    );
    if (result.ok) setShareId(result.data.shareId);
    setShareBusy(false);
  }, [publicShare, replay, shareBusy, shareId]);

  const copyShare = useCallback(async () => {
    if (!shareId) return;
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/replay/${shareId}?share=1`,
      );
      setShareCopied(true);
      globalThis.setTimeout(() => setShareCopied(false), 2_000);
    } catch {
      setShareCopied(false);
    }
  }, [shareId]);

  if (loadState.kind === "loading") {
    return (
      <main className="min-h-screen bg-[#0d0914] text-white">
        <AppNav minimal />
        <div className="grid min-h-[75vh] place-items-center p-6 text-center" role="status">
          <div>
            <Icons.Loader className="mx-auto animate-spin text-orange-300" size={30} />
            <p className="mt-4 font-bold text-white/65">Loading authorized replay…</p>
          </div>
        </div>
      </main>
    );
  }

  if (loadState.kind === "error") {
    return (
      <main className="min-h-screen bg-[#0d0914] text-white">
        <AppNav minimal />
        <div className="mx-auto grid min-h-[75vh] max-w-xl place-items-center p-6 text-center">
          <div>
            <Icons.AlertCircle className="mx-auto text-orange-300" size={38} />
            <h1 className="mt-4 text-3xl font-black">Replay unavailable</h1>
            <p className="mt-3 text-white/60">
              {loadState.error
                ? replayErrorMessage(loadState.error)
                : "The replay could not be reconstructed safely."}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setLoadState({ kind: "loading" });
                  setRetry((value) => value + 1);
                }}
                className="focus-ring min-h-12 rounded-xl bg-white px-5 font-black text-black"
              >
                Retry
              </button>
              <Link
                href="/replays"
                className="focus-ring inline-flex min-h-12 items-center rounded-xl border border-white/15 px-5 font-bold"
              >
                My replays
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (!state || !reconstructed?.ok) {
    return (
      <main className="min-h-screen bg-[#0d0914] text-white">
        <AppNav minimal />
        <div className="grid min-h-[75vh] place-items-center p-6 text-center">
          <div>
            <Icons.Shield className="mx-auto text-orange-300" size={38} />
            <h1 className="mt-4 text-3xl font-black">Replay rejected</h1>
            <p className="mt-3 max-w-lg text-white/60">
              The canonical event order was invalid, so RoomRoast stopped
              playback instead of inventing state.
            </p>
          </div>
        </div>
      </main>
    );
  }

  const sortedPlayers = [...state.players].sort((left, right) =>
    right.score - left.score ||
    right.correctCount - left.correctCount ||
    left.totalResponseMs - right.totalResponseMs ||
    left.id.localeCompare(right.id)
  );
  const revealVisible =
    state.phase === "reveal" || state.phase === "completed";

  return (
    <main id="main-content" className="min-h-screen bg-[#0d0914] text-white">
      <AppNav />
      <div className="soft-grid pointer-events-none fixed inset-0 opacity-40" />
      <div className="relative mx-auto max-w-7xl px-4 pb-16 pt-28 sm:px-6">
        <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-violet-300/20 bg-violet-300/10 px-3 py-1 text-xs font-black uppercase tracking-[.16em] text-violet-200">
                Deterministic replay
              </span>
              <span className="rounded-full bg-white/5 px-3 py-1 text-xs font-bold text-white/45">
                {loadState.replay.accessMode === "public"
                  ? "Public share"
                  : "Participant access"}
              </span>
            </div>
            <h1 className="mt-4 text-3xl font-black sm:text-5xl">
              {state.quizTitle}
            </h1>
            <p className="mt-2 text-sm text-white/50">
              Event {cursor} of {loadState.replay.events.length} ·{" "}
              {state.phase}
            </p>
          </div>
          {loadState.replay.canShare && !publicShare ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void toggleShare()}
                disabled={shareBusy}
                className="focus-ring min-h-11 rounded-xl border border-white/15 px-4 text-sm font-bold disabled:opacity-45"
              >
                {shareId ? "Disable public link" : "Create public link"}
              </button>
              {shareId ? (
                <button
                  type="button"
                  onClick={() => void copyShare()}
                  className="focus-ring min-h-11 rounded-xl bg-white px-4 text-sm font-black text-black"
                >
                  {shareCopied ? "Copied" : "Copy link"}
                </button>
              ) : null}
            </div>
          ) : null}
        </header>

        <section className="mt-7 rounded-3xl border border-white/10 bg-white/[0.04] p-4 shadow-2xl shadow-black/25 sm:p-5">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (cursor >= loadState.replay.events.length) setCursor(0);
                setPlaying((value) => !value);
              }}
              className="focus-ring grid h-12 w-12 place-items-center rounded-full bg-gradient-to-r from-orange-500 to-yellow-300 text-black"
              aria-label={playing ? "Pause replay" : "Play replay"}
            >
              {playing ? "Ⅱ" : <Icons.Play size={18} />}
            </button>
            <button
              type="button"
              onClick={() => step(-1)}
              disabled={cursor === 0}
              className="focus-ring min-h-11 rounded-xl bg-white/10 px-4 text-sm font-bold disabled:opacity-35"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              disabled={cursor >= loadState.replay.events.length}
              className="focus-ring min-h-11 rounded-xl bg-white/10 px-4 text-sm font-bold disabled:opacity-35"
            >
              Next
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setCursor(0);
              }}
              className="focus-ring min-h-11 rounded-xl bg-white/5 px-4 text-sm text-white/65"
            >
              Restart
            </button>
            <label className="ml-auto flex items-center gap-2 text-xs font-bold text-white/50">
              Speed
              <select
                value={speed}
                onChange={(event) =>
                  setSpeed(Number(event.target.value) as ReplaySpeed)
                }
                className="focus-ring min-h-10 rounded-xl border border-white/10 bg-[#191224] px-3 text-white"
              >
                {REPLAY_SPEEDS.map((value) => (
                  <option key={value} value={value}>{value}×</option>
                ))}
              </select>
            </label>
          </div>
          <label className="mt-4 block text-xs font-bold text-white/45">
            Timeline
            <input
              type="range"
              min="0"
              max={loadState.replay.events.length}
              value={cursor}
              onChange={(event) => {
                setPlaying(false);
                setCursor(Number(event.target.value));
              }}
              className="mt-2 w-full accent-orange-400"
              aria-label="Replay timeline"
            />
          </label>
          <p className="mt-2 text-[11px] text-white/35">
            Keyboard: Space play/pause · ←/→ step · Home restart
          </p>
        </section>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1.5fr_.8fr]">
          <section className="space-y-6">
            <div className="min-h-[22rem] rounded-3xl border border-white/10 bg-gradient-to-br from-violet-500/10 to-orange-400/5 p-5 sm:p-8">
              {state.currentRound?.prompt ? (
                <>
                  <p className="text-xs font-black uppercase tracking-[.18em] text-orange-300">
                    Question {state.currentRound.questionIndex + 1} of{" "}
                    {state.totalQuestions}
                  </p>
                  <h2 className="mt-4 text-2xl font-black leading-tight sm:text-4xl">
                    {state.currentRound.prompt}
                  </h2>
                  <div className="mt-6 grid gap-3 sm:grid-cols-2">
                    {state.currentRound.choices.map((choice, index) => (
                      <div
                        key={`${index}:${choice}`}
                        className={`rounded-2xl border p-4 font-bold ${
                          revealVisible &&
                          state.currentRound?.correctAnswerIndex === index
                            ? "border-emerald-300 bg-emerald-300/15 text-emerald-100"
                            : "border-white/10 bg-white/5 text-white/70"
                        }`}
                      >
                        <span className="mr-2 text-white/35">
                          {String.fromCharCode(65 + index)}.
                        </span>
                        {choice}
                      </div>
                    ))}
                  </div>
                  <div className="mt-6 rounded-2xl bg-black/20 p-4">
                    {revealVisible ? (
                      <div className="space-y-2">
                        <p className="text-xs font-black uppercase tracking-wider text-white/40">
                          Player answers
                        </p>
                        {state.currentRound.answers.map((answer) => (
                          <div
                            key={answer.playerId}
                            className="flex items-center justify-between gap-3 text-sm"
                          >
                            <span>{playerName(state, answer.playerId)}</span>
                            <span className={answer.correct ? "text-emerald-300" : "text-white/50"}>
                              {state.currentRound?.choices[answer.choiceIndex]} ·{" "}
                              {answer.correct ? `+${answer.pointsAwarded}` : "0"}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-white/50">
                        {state.currentRound.answers.length} answer
                        {state.currentRound.answers.length === 1 ? "" : "s"}{" "}
                        accepted · choices remain sealed until reveal
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <div className="grid min-h-[18rem] place-items-center text-center">
                  <div>
                    <Icons.Clock className="mx-auto text-violet-300" size={32} />
                    <h2 className="mt-4 text-2xl font-black">
                      {state.phase === "completed"
                        ? "Match complete"
                        : "Lobby timeline"}
                    </h2>
                    <p className="mt-2 text-white/50">
                      Step forward to reconstruct the next canonical event.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {state.reactions.length > 0 || state.markers.length > 0 ? (
              <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-5">
                <h2 className="font-black">Match activity</h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  {state.reactions.slice(-8).map((reaction) => (
                    <span
                      key={reaction.eventId}
                      className="rounded-full bg-orange-300/10 px-3 py-1.5 text-xs text-orange-100"
                    >
                      {playerName(state, reaction.playerId)} ·{" "}
                      {reaction.reactionId}
                    </span>
                  ))}
                  {state.markers.slice(-8).map((marker) => (
                    <span
                      key={marker.eventId}
                      className="rounded-full bg-violet-300/10 px-3 py-1.5 text-xs text-violet-100"
                    >
                      {eventLabel(marker.eventType)}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </section>

          <aside className="space-y-6">
            <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-5">
              <h2 className="font-black">Scoreboard</h2>
              <div className="mt-4 space-y-2">
                {sortedPlayers.map((player, index) => (
                  <div
                    key={player.id}
                    className="flex items-center gap-3 rounded-2xl bg-white/5 p-3"
                  >
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-white/10 text-xs font-black">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">
                        {player.displayName}
                      </p>
                      <p className="text-[11px] text-white/40">
                        {player.connected ? "Connected" : "Disconnected"}
                      </p>
                    </div>
                    <span className="font-black text-orange-300">
                      {player.score.toLocaleString()}
                    </span>
                  </div>
                ))}
                {sortedPlayers.length === 0 ? (
                  <p className="py-6 text-center text-sm text-white/45">
                    Players appear as join events are applied.
                  </p>
                ) : null}
              </div>
            </section>

            <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-5">
              <h2 className="font-black">Event details</h2>
              <p className="mt-1 text-xs text-white/40">
                {currentEvent
                  ? `#${currentEvent.serverSequence} · ${eventLabel(currentEvent.eventType)}`
                  : "Initial state"}
              </p>
              <pre className="mt-4 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-2xl bg-black/25 p-4 text-[11px] leading-relaxed text-white/55">
                {visibleEventMetadata(currentEvent, state)}
              </pre>
            </section>
          </aside>
        </div>
      </div>
    </main>
  );
}

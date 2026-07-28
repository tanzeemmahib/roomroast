"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { Brand } from "@/components/brand";
import { Icons } from "@/components/ui/icons";
import { browserLobbyRealtimeTransport } from "@/lib/multiplayer/browser-lobby-realtime";
import {
  createCoalescedLobbyRefresh,
  createLobbyRealtimeController,
  type CoalescedLobbyRefresh,
} from "@/lib/multiplayer/lobby-realtime";
import { browserSpectatorClient } from "@/lib/spectator/browser-client";
import {
  spectatorErrorMessage,
  type SpectatorClientError,
} from "@/lib/spectator/client";
import type {
  SpectatorActivity,
  SpectatorState,
} from "@/lib/spectator/contracts";

type ViewState =
  | { kind: "loading" }
  | { kind: "ready"; data: SpectatorState }
  | { kind: "error"; error: SpectatorClientError };

const activityLabels: Record<SpectatorActivity["eventType"], string> = {
  "player.joined": "joined the room",
  "player.reconnected": "reconnected",
  "player.disconnected": "lost connection",
  "player.left": "left the room",
  "game.started": "The game started",
  "round.started": "A new round started",
  "round.completed": "The round was revealed",
  "game.completed": "The game finished",
  "reaction.added": "sent a reaction",
  "spectator.joined": "joined the gallery",
  "spectator.left": "left the gallery",
};

function remainingSeconds(deadline: number | null, now: number) {
  if (deadline === null) return 0;
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

function activityDescription(activity: SpectatorActivity) {
  const label = activityLabels[activity.eventType];
  return activity.displayName ? `${activity.displayName} ${label}` : label;
}

function SpectatorShell({ children }: { children: React.ReactNode }) {
  return (
    <main
      id="main-content"
      className="room-theme-shell relative min-h-screen overflow-hidden"
    >
      <div className="soft-grid pointer-events-none absolute inset-0" />
      <div className="room-theme-line room-theme-line-top pointer-events-none absolute left-0 top-24 h-px w-2/3" />
      {children}
    </main>
  );
}

export function SpectatorRoom({ code }: { code: string }) {
  const [view, setView] = useState<ViewState>({ kind: "loading" });
  const [retry, setRetry] = useState(0);
  const [clock, setClock] = useState(() => Date.now());
  const [serverOffset, setServerOffset] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [feedStatus, setFeedStatus] = useState<
    "connecting" | "live" | "recovering"
  >("connecting");
  const mounted = useRef(false);
  const latest = useRef<SpectatorState | null>(null);
  const coordinator = useRef<
    CoalescedLobbyRefresh<
      Awaited<ReturnType<typeof browserSpectatorClient.getState>>
    > | null
  >(null);

  const commit = useCallback((data: SpectatorState) => {
    latest.current = data;
    setServerOffset(data.room.serverNow - Date.now());
    setView({ kind: "ready", data });
    setFeedStatus("live");
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    void browserSpectatorClient.getState(code).then(async (result) => {
      if (!active) return;
      if (!result.ok) {
        setView({ kind: "error", error: result.error });
        return;
      }
      commit(result.data);
      if (result.data.spectator.connectionState === "disconnected") {
        const reconnected = await browserSpectatorClient.updateConnection(
          code,
          "connected",
        );
        if (active && reconnected.ok) commit(reconnected.data);
      }
    });
    return () => {
      active = false;
    };
  }, [code, commit, retry]);

  useEffect(() => {
    const refresh = createCoalescedLobbyRefresh({
      refresh: () => browserSpectatorClient.getState(code),
      onResult(result) {
        if (!mounted.current) return;
        if (result.ok) {
          commit(result.data);
          setFeedStatus("live");
        } else {
          setFeedStatus("recovering");
        }
      },
    });
    coordinator.current = refresh;
    const realtime = createLobbyRealtimeController({
      roomCode: code,
      transport: browserLobbyRealtimeTransport,
      requestRefresh: () => refresh.request(),
    });
    return () => {
      realtime?.dispose();
      refresh.dispose();
      if (coordinator.current === refresh) coordinator.current = null;
    };
  }, [code, commit]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const markConnected = () => {
      setFeedStatus("connecting");
      void browserSpectatorClient
        .updateConnection(code, "connected")
        .then((result) => {
          if (mounted.current && result.ok) commit(result.data);
          void coordinator.current?.request();
        });
    };
    const markDisconnected = () => setFeedStatus("recovering");
    window.addEventListener("online", markConnected);
    window.addEventListener("offline", markDisconnected);
    return () => {
      window.removeEventListener("online", markConnected);
      window.removeEventListener("offline", markDisconnected);
    };
  }, [code, commit]);

  async function leave() {
    if (leaving) return;
    setLeaving(true);
    const result = await browserSpectatorClient.leave(code);
    if (result.ok) {
      window.location.assign("/spectate");
      return;
    }
    setView({ kind: "error", error: result.error });
    setLeaving(false);
  }

  if (view.kind === "loading") {
    return (
      <SpectatorShell>
        <div
          className="grid min-h-screen place-items-center px-5 text-center"
          role="status"
          aria-live="polite"
        >
          <div>
            <Icons.Loader className="mx-auto animate-spin text-violet-200" />
            <p className="mt-4 font-bold text-white/55">
              Opening the canonical spectator feed...
            </p>
          </div>
        </div>
      </SpectatorShell>
    );
  }

  if (view.kind === "error") {
    const joinRequired = view.error.code === "ROOMROAST_NOT_A_SPECTATOR";
    return (
      <SpectatorShell>
        <div className="relative z-20 px-5 py-5 sm:px-8">
          <Brand />
        </div>
        <div className="mx-auto grid min-h-[75vh] max-w-xl place-items-center px-5 text-center">
          <div>
            <Icons.Eye className="mx-auto text-violet-200" size={36} />
            <h1 className="display-font mt-5 text-5xl font-black">
              GALLERY CLOSED.
            </h1>
            <p role="alert" className="mt-4 text-white/55">
              {spectatorErrorMessage(view.error)}
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              {joinRequired ? (
                <Link
                  href={`/spectate?code=${code}`}
                  className="glow-button focus-ring inline-flex min-h-14 items-center rounded-2xl bg-white px-6 font-black text-black"
                >
                  Join gallery
                </Link>
              ) : null}
              {view.error.retryable ? (
                <button
                  type="button"
                  onClick={() => {
                    setView({ kind: "loading" });
                    setRetry((value) => value + 1);
                  }}
                  className="focus-ring min-h-14 rounded-2xl border border-white/12 bg-white/5 px-6 font-black"
                >
                  Retry
                </button>
              ) : null}
              <Link
                href="/"
                className="focus-ring inline-flex min-h-14 items-center rounded-2xl border border-white/12 bg-white/5 px-6 font-black"
              >
                Home
              </Link>
            </div>
          </div>
        </div>
      </SpectatorShell>
    );
  }

  const state = view.data;
  const room = state.room;
  const reveal = (
    room.phase === "reveal" ||
    room.phase === "leaderboard" ||
    room.phase === "final"
  );
  const now = clock + serverOffset;
  const seconds = remainingSeconds(room.answerDeadline, now);

  return (
    <SpectatorShell>
      <header className="relative z-20 flex flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-8">
        <Brand />
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-violet-300/25 bg-violet-300/10 px-3 py-1.5 text-xs font-black uppercase tracking-[.12em] text-violet-100">
            <Icons.Eye size={14} /> Spectator
          </span>
          <span
            role="status"
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold ${
              feedStatus === "live"
                ? "border-teal-300/20 bg-teal-300/8 text-teal-200"
                : "border-orange-300/20 bg-orange-300/8 text-orange-100"
            }`}
          >
            <Icons.Wifi size={14} />
            {feedStatus === "live" ? "Live" : "Reconnecting"}
          </span>
          <button
            type="button"
            onClick={() => void coordinator.current?.request()}
            className="focus-ring grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/5 text-white/55"
            aria-label="Refresh spectator state"
          >
            <Icons.RotateCcw size={15} />
          </button>
        </div>
      </header>

      <div className="relative z-10 mx-auto grid max-w-7xl gap-6 px-5 pb-12 sm:px-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="glass rounded-[2rem] p-5 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/8 pb-5">
            <div>
              <p className="text-xs font-black uppercase tracking-[.18em] text-white/35">
                {room.quizTitle} / {room.code}
              </p>
              <h1 className="display-font mt-1 text-3xl font-black">
                {room.phase === "final"
                  ? "FINAL LEADERBOARD"
                  : `QUESTION ${room.currentQuestion + 1} / ${room.totalQuestions}`}
              </h1>
            </div>
            {room.phase === "question" ? (
              <div className="mono-font rounded-2xl border border-orange-300/20 bg-orange-400/8 px-4 py-3 text-2xl font-black text-orange-200">
                {seconds}s
              </div>
            ) : (
              <span className="rounded-full border border-violet-300/20 bg-violet-300/10 px-3 py-1.5 text-xs font-black uppercase text-violet-100">
                {room.phase === "final" ? "Completed" : "Reveal"}
              </span>
            )}
          </div>

          {room.currentQuestionData ? (
            <>
              <p className="mt-8 text-2xl font-black leading-tight sm:text-4xl">
                {room.currentQuestionData.prompt}
              </p>
              <div className="mt-7 grid gap-3 sm:grid-cols-2">
                {room.currentQuestionData.choices.map((choice, index) => {
                  const correct = (
                    reveal &&
                    room.revealedAnswer?.correctAnswerIndex === index
                  );
                  return (
                    <div
                      key={`${room.currentQuestion}:${index}`}
                      className={`min-h-20 rounded-2xl border p-4 font-bold ${
                        correct
                          ? "border-teal-300/55 bg-teal-300/15 text-teal-50"
                          : "border-white/10 bg-white/[.035] text-white/72"
                      }`}
                    >
                      <span className="mono-font mr-3 text-orange-300/70">
                        {String.fromCharCode(65 + index)}
                      </span>
                      {choice}
                    </div>
                  );
                })}
              </div>
              {room.phase === "question" ? (
                <p
                  className="mt-5 text-center text-sm text-white/40"
                  aria-live="polite"
                >
                  {room.answerCount}/{room.eligiblePlayerCount} eligible answers
                  received
                </p>
              ) : null}
              {reveal && room.revealedAnswer?.explanation ? (
                <div className="mt-5 rounded-2xl border border-teal-300/18 bg-teal-300/8 p-4 text-sm text-teal-50">
                  {room.revealedAnswer.explanation}
                </div>
              ) : null}
            </>
          ) : (
            <div className="grid min-h-72 place-items-center text-center">
              <p className="text-white/50">
                The host is preparing the next public question.
              </p>
            </div>
          )}
        </section>

        <aside className="space-y-5">
          <section className="glass rounded-[2rem] p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-black">Live scores</h2>
              <span className="text-xs text-white/38">
                {room.players.length} players
              </span>
            </div>
            <ol className="mt-4 space-y-2">
              {room.players.map((player, index) => (
                <li
                  key={player.id}
                  className="flex items-center gap-3 rounded-xl border border-white/7 bg-white/[.025] px-3 py-3"
                >
                  <span className="mono-font w-6 text-center text-sm font-black text-orange-300">
                    {index + 1}
                  </span>
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      player.connectionState === "connected"
                        ? "bg-teal-300"
                        : "bg-white/20"
                    }`}
                    title={player.connectionState}
                  />
                  <span className="min-w-0 flex-1 truncate font-bold">
                    {player.nickname}
                  </span>
                  <span className="mono-font text-sm font-black">
                    {player.score}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section className="glass rounded-[2rem] p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-black">Match activity</h2>
              <span className="text-xs text-white/38">
                {room.spectatorCount} watching
              </span>
            </div>
            <ol className="mt-4 max-h-72 space-y-3 overflow-y-auto">
              {room.activity.length ? (
                room.activity.map((activity) => (
                  <li key={activity.eventId} className="text-sm text-white/55">
                    <span className="mr-2 text-violet-300">•</span>
                    {activityDescription(activity)}
                    <time
                      dateTime={activity.serverTimestamp}
                      className="ml-2 text-[10px] text-white/28"
                    >
                      {new Date(activity.serverTimestamp).toLocaleTimeString(
                        [],
                        { hour: "2-digit", minute: "2-digit" },
                      )}
                    </time>
                  </li>
                ))
              ) : (
                <li className="text-sm text-white/35">
                  Public activity will appear here.
                </li>
              )}
            </ol>
          </section>

          <button
            type="button"
            onClick={leave}
            disabled={leaving}
            className="focus-ring min-h-12 w-full rounded-2xl border border-white/10 bg-white/5 px-5 font-bold text-white/65 hover:bg-white/[.08] disabled:opacity-45"
          >
            {leaving ? "Leaving..." : "Leave spectator gallery"}
          </button>
          <p className="text-center text-xs leading-relaxed text-white/30">
            Spectators are read-only. This feed refetches canonical server
            state after realtime invalidations.
          </p>
        </aside>
      </div>
    </SpectatorShell>
  );
}

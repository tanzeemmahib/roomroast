"use client";

import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { Icons } from "@/components/ui/icons";
import { browserAIGameMasterClient } from "@/lib/ai-game-master/browser-client";
import {
  aiGameMasterErrorMessage,
  type AIGameMasterClientError,
} from "@/lib/ai-game-master/client";
import type { AIGameMasterFeed } from "@/lib/ai-game-master/contracts";
import { browserLobbyRealtimeTransport } from "@/lib/multiplayer/browser-lobby-realtime";
import {
  createCoalescedLobbyRefresh,
  createLobbyRealtimeController,
} from "@/lib/multiplayer/lobby-realtime";

const LOCAL_DISABLED_KEY = "roomroast:ai-game-master:disabled:v1";
const featureAvailable =
  process.env.NEXT_PUBLIC_ROOMROAST_AI_GM_AVAILABLE === "true";

function readLocalDisabled() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(LOCAL_DISABLED_KEY) === "true";
  } catch {
    return false;
  }
}

function writeLocalDisabled(disabled: boolean) {
  try {
    if (disabled) window.localStorage.setItem(LOCAL_DISABLED_KEY, "true");
    else window.localStorage.removeItem(LOCAL_DISABLED_KEY);
  } catch {
    // A user preference failure does not affect gameplay or server state.
  }
}

export function GameMasterRoom({
  code,
  children,
}: {
  code: string;
  children: ReactNode;
}) {
  const [feed, setFeed] = useState<AIGameMasterFeed | null>(null);
  const [error, setError] = useState<AIGameMasterClientError | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localDisabled, setLocalDisabled] = useState(readLocalDisabled);
  const [hiddenMessages, setHiddenMessages] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const mounted = useRef(false);

  const commit = useCallback((next: AIGameMasterFeed) => {
    setFeed(next);
    setError(null);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!featureAvailable || localDisabled) return;
    let active = true;
    void browserAIGameMasterClient.getFeed(code).then((result) => {
      if (!active) return;
      if (result.ok) commit(result.data);
      else setError(result.error);
    });
    return () => {
      active = false;
    };
  }, [code, commit, localDisabled]);

  useEffect(() => {
    if (!featureAvailable || localDisabled) return;
    const refresh = createCoalescedLobbyRefresh({
      refresh: () => browserAIGameMasterClient.getFeed(code),
      onResult(result) {
        if (!mounted.current) return;
        if (result.ok) commit(result.data);
      },
    });
    const realtime = createLobbyRealtimeController({
      roomCode: code,
      transport: browserLobbyRealtimeTransport,
      requestRefresh: () => refresh.request(),
    });
    return () => {
      realtime?.dispose();
      refresh.dispose();
    };
  }, [code, commit, localDisabled]);

  if (!featureAvailable) return children;

  function setUserDisabled(disabled: boolean) {
    writeLocalDisabled(disabled);
    setLocalDisabled(disabled);
    if (disabled) setOpen(false);
  }

  async function toggleRoom() {
    if (!feed?.isHost || busy) return;
    setBusy(true);
    const result = await browserAIGameMasterClient.setEnabled(
      code,
      !feed.enabled,
    );
    if (mounted.current) {
      if (result.ok) {
        setFeed((current) => current
          ? { ...current, enabled: result.data.enabled }
          : current);
        setError(null);
      } else {
        setError(result.error);
      }
      setBusy(false);
    }
  }

  async function report(messageId: string) {
    const result = await browserAIGameMasterClient.report(
      code,
      messageId,
      "harmful",
    );
    if (!mounted.current) return;
    if (result.ok) {
      setFeed((current) => current
        ? {
            ...current,
            messages: current.messages.map((message) =>
              message.id === messageId
                ? { ...message, reportedByMe: true }
                : message
            ),
          }
        : current);
    } else {
      setError(result.error);
    }
  }

  const visibleMessages = feed?.messages.filter(
    (message) => !hiddenMessages.has(message.id),
  ) ?? [];

  return (
    <>
      {children}
      <aside className="fixed bottom-4 left-4 z-50 w-[min(24rem,calc(100vw-2rem))] text-white sm:bottom-6 sm:left-6">
        {localDisabled ? (
          <button
            type="button"
            onClick={() => setUserDisabled(false)}
            className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-full border border-violet-300/20 bg-[#120d1d]/95 px-4 text-sm font-black shadow-xl backdrop-blur-xl"
            aria-label="Show AI Game Master commentary"
          >
            <Icons.Sparkles size={17} /> Game Master off
          </button>
        ) : open ? (
          <section className="overflow-hidden rounded-3xl border border-violet-300/20 bg-[#120d1d]/95 shadow-2xl shadow-black/50 backdrop-blur-xl">
            <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Icons.Sparkles size={18} className="text-violet-200" />
                  <h2 className="font-black">AI Game Master</h2>
                  <span className="rounded-full bg-white/8 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-white/45">
                    optional
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-white/45">
                  Asynchronous personality only—not game authority
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="focus-ring grid h-9 w-9 place-items-center rounded-full text-white/55 hover:bg-white/10"
                aria-label="Collapse Game Master"
              >
                <Icons.X size={16} />
              </button>
            </header>

            <div className="max-h-[60vh] space-y-3 overflow-y-auto p-4">
              {feed?.isHost ? (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
                  <div>
                    <p className="text-sm font-bold">Room commentary</p>
                    <p className="text-xs text-white/45">
                      Never blocks a round.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleRoom()}
                    disabled={busy}
                    className={`focus-ring min-h-10 rounded-xl px-3 text-xs font-black ${
                      feed.enabled
                        ? "bg-violet-300 text-violet-950"
                        : "bg-white/10 text-white"
                    } disabled:opacity-45`}
                  >
                    {busy
                      ? "Saving..."
                      : feed.enabled
                        ? "Enabled"
                        : "Enable"}
                  </button>
                </div>
              ) : null}

              {error ? (
                <p
                  role="status"
                  className="rounded-2xl border border-orange-300/20 bg-orange-300/10 p-3 text-xs text-orange-100"
                >
                  {aiGameMasterErrorMessage(error)}
                </p>
              ) : null}

              {feed && !feed.enabled ? (
                <p className="rounded-2xl border border-white/8 bg-white/[.035] p-4 text-sm text-white/50">
                  The host has left AI commentary off for this room.
                </p>
              ) : visibleMessages.length ? (
                <ol
                  className="space-y-3"
                  aria-live="polite"
                  aria-label="Game Master commentary"
                >
                  {visibleMessages.slice(-8).map((message) => (
                    <li
                      key={message.id}
                      className="rounded-2xl border border-violet-300/12 bg-violet-300/[.06] p-3"
                    >
                      <p className="text-sm leading-relaxed text-white/78">
                        {message.text}
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-3">
                        <span className="text-[10px] uppercase tracking-wider text-white/30">
                          {message.source === "fallback"
                            ? "Safe fallback"
                            : message.tone}
                        </span>
                        <span className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setHiddenMessages((current) => {
                              const next = new Set(current);
                              next.add(message.id);
                              return next;
                            })}
                            className="focus-ring rounded px-1.5 py-1 text-[10px] text-white/38 hover:text-white"
                          >
                            Hide
                          </button>
                          <button
                            type="button"
                            onClick={() => void report(message.id)}
                            disabled={message.reportedByMe}
                            className="focus-ring rounded px-1.5 py-1 text-[10px] text-white/38 hover:text-white disabled:text-teal-300/60"
                          >
                            {message.reportedByMe ? "Reported" : "Report"}
                          </button>
                        </span>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="rounded-2xl border border-white/8 bg-white/[.035] p-4 text-sm text-white/45">
                  Commentary appears here after canonical match events. The
                  game never waits for it.
                </p>
              )}

              <button
                type="button"
                onClick={() => setUserDisabled(true)}
                className="focus-ring min-h-10 w-full rounded-xl border border-white/8 text-xs font-bold text-white/42 hover:bg-white/5"
              >
                Hide Game Master for me
              </button>
            </div>
          </section>
        ) : (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="focus-ring inline-flex min-h-12 items-center gap-2 rounded-full border border-violet-300/25 bg-[#120d1d]/95 px-4 font-black shadow-xl shadow-black/35 backdrop-blur-xl"
            aria-label="Open AI Game Master commentary"
          >
            <Icons.Sparkles size={18} className="text-violet-200" />
            Game Master
            {feed?.enabled && visibleMessages.length ? (
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-violet-300 px-1 text-[10px] text-violet-950">
                {Math.min(visibleMessages.length, 9)}
              </span>
            ) : null}
          </button>
        )}
      </aside>
    </>
  );
}

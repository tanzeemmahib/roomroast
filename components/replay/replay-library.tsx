"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { AppNav } from "@/components/app-nav";
import { Icons } from "@/components/ui/icons";
import { browserReplayClient } from "@/lib/replay/browser-client";
import { replayErrorMessage, type ReplayClientError } from "@/lib/replay/client";
import type { ReplaySummary } from "@/lib/replay/contracts";

type LibraryState =
  | { kind: "loading" }
  | {
      kind: "ready";
      items: ReplaySummary[];
      nextBefore: string | null;
    }
  | { kind: "error"; error: ReplayClientError };

export function ReplayLibrary() {
  const [state, setState] = useState<LibraryState>({ kind: "loading" });
  const [loadingMore, setLoadingMore] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    void browserReplayClient.listMine().then((result) => {
      if (!active) return;
      setState(
        result.ok
          ? {
              kind: "ready",
              items: result.data.items,
              nextBefore: result.data.nextBefore,
            }
          : { kind: "error", error: result.error },
      );
    });
    return () => {
      active = false;
    };
  }, [retry]);

  async function loadMore() {
    if (state.kind !== "ready" || !state.nextBefore || loadingMore) return;
    setLoadingMore(true);
    const result = await browserReplayClient.listMine(state.nextBefore);
    if (result.ok) {
      setState({
        kind: "ready",
        items: [...state.items, ...result.data.items],
        nextBefore: result.data.nextBefore,
      });
    }
    setLoadingMore(false);
  }

  return (
    <main id="main-content" className="min-h-screen bg-[#0d0914] text-white">
      <AppNav />
      <div className="soft-grid pointer-events-none fixed inset-0 opacity-40" />
      <div className="relative mx-auto max-w-6xl px-5 pb-16 pt-28">
        <span className="rounded-full border border-violet-300/20 bg-violet-300/10 px-3 py-1 text-xs font-black uppercase tracking-[.16em] text-violet-200">
          Match history
        </span>
        <h1 className="mt-4 text-4xl font-black sm:text-6xl">Your replays</h1>
        <p className="mt-3 max-w-2xl text-white/55">
          Completed matches reconstructed from ordered server events—not
          browser snapshots or recordings.
        </p>

        {state.kind === "loading" ? (
          <div className="mt-10 rounded-3xl border border-white/10 bg-white/5 p-10 text-center" role="status">
            <Icons.Loader className="mx-auto animate-spin text-orange-300" />
            <p className="mt-3 text-white/55">Loading match history…</p>
          </div>
        ) : null}

        {state.kind === "error" ? (
          <div className="mt-10 rounded-3xl border border-orange-300/20 bg-orange-300/10 p-8 text-center">
            <Icons.AlertCircle className="mx-auto text-orange-200" />
            <p className="mt-3 text-orange-100">
              {replayErrorMessage(state.error)}
            </p>
            <button
              type="button"
              onClick={() => {
                setState({ kind: "loading" });
                setRetry((value) => value + 1);
              }}
              className="focus-ring mt-5 min-h-11 rounded-xl bg-white px-5 font-black text-black"
            >
              Retry
            </button>
          </div>
        ) : null}

        {state.kind === "ready" ? (
          state.items.length > 0 ? (
            <>
              <div className="mt-10 grid gap-4 md:grid-cols-2">
                {state.items.map((item) => (
                  <Link
                    key={item.matchId}
                    href={`/replay/${item.matchId}`}
                    className="focus-ring group rounded-3xl border border-white/10 bg-white/[0.04] p-6 transition hover:-translate-y-0.5 hover:border-orange-300/30 hover:bg-white/[0.07]"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-xs font-black uppercase tracking-[.15em] text-orange-300">
                          {item.isHost ? "Hosted" : "Played"}
                        </p>
                        <h2 className="mt-2 text-xl font-black">
                          {item.quizTitle}
                        </h2>
                        <p className="mt-2 text-sm text-white/45">
                          {new Date(item.completedAt).toLocaleDateString()} ·{" "}
                          as {item.displayName}
                        </p>
                      </div>
                      <span className="rounded-2xl bg-white/5 px-3 py-2 text-right">
                        <span className="block text-lg font-black text-orange-300">
                          {item.score.toLocaleString()}
                        </span>
                        <span className="text-[10px] uppercase text-white/35">
                          points
                        </span>
                      </span>
                    </div>
                    <span className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-white/60 group-hover:text-white">
                      Watch replay <Icons.ArrowRight size={15} />
                    </span>
                  </Link>
                ))}
              </div>
              {state.nextBefore ? (
                <button
                  type="button"
                  onClick={() => void loadMore()}
                  disabled={loadingMore}
                  className="focus-ring mx-auto mt-8 block min-h-12 rounded-xl border border-white/15 px-6 font-bold disabled:opacity-45"
                >
                  {loadingMore ? "Loading…" : "Load older matches"}
                </button>
              ) : null}
            </>
          ) : (
            <div className="mt-10 rounded-3xl border border-white/10 bg-white/[0.04] p-10 text-center">
              <Icons.Play className="mx-auto text-violet-300" size={34} />
              <h2 className="mt-4 text-2xl font-black">No completed replays yet</h2>
              <p className="mt-2 text-white/50">
                Finish an authoritative multiplayer match to create one.
              </p>
              <Link
                href="/host"
                className="glow-button focus-ring mt-6 inline-flex min-h-12 items-center rounded-xl bg-gradient-to-r from-orange-500 to-yellow-300 px-6 font-black text-black"
              >
                Host a game
              </Link>
            </div>
          )
        ) : null}
      </div>
    </main>
  );
}

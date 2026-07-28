"use client";

import { useEffect, useMemo, useState } from "react";

import { PageShell } from "@/components/page-shell";
import { Icons } from "@/components/ui/icons";
import { browserAnalyticsClient } from "@/lib/analytics/browser-client";
import type { AnalyticsClientError } from "@/lib/analytics/client";
import type { AnalyticsDashboard } from "@/lib/analytics/contracts";
import { ANALYTICS_METRIC_DEFINITIONS } from "@/lib/analytics/metric-definitions";

type DashboardState =
  | { kind: "loading" }
  | { kind: "ready"; data: AnalyticsDashboard }
  | { kind: "error"; error: AnalyticsClientError };

function dateInputValue(date: Date) {
  return date.toISOString().slice(0, 10);
}

function initialRange() {
  const to = new Date();
  const from = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
  return { from: dateInputValue(from), to: dateInputValue(to) };
}

function MetricCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <article
      className="rounded-3xl border border-white/8 bg-white/[.035] p-5"
      title={detail}
    >
      <p className="text-xs font-black uppercase tracking-[.14em] text-white/38">
        {label}
      </p>
      <strong className="mono-font mt-3 block text-3xl text-white">
        {value}
      </strong>
      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-white/35">
        {detail}
      </p>
    </article>
  );
}

export function AnalyticsDashboardView() {
  const [{ from, to }, setRange] = useState(initialRange);
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  const [state, setState] = useState<DashboardState>({ kind: "loading" });
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    const start = new Date(`${from}T00:00:00.000Z`);
    const end = new Date(`${to}T00:00:00.000Z`);
    end.setUTCDate(end.getUTCDate() + 1);
    void browserAnalyticsClient.getDashboard({
      from: start,
      to: end,
    }).then((result) => {
      if (!active) return;
      setState(
        result.ok
          ? { kind: "ready", data: result.data }
          : { kind: "error", error: result.error },
      );
    });
    return () => {
      active = false;
    };
  }, [from, to, reload]);

  const maximumDaily = useMemo(() => {
    if (state.kind !== "ready") return 1;
    return Math.max(
      1,
      ...state.data.dailyFunnel.map((day) => day.roomsCreated),
    );
  }, [state]);

  return (
    <PageShell wide>
      <div className="pt-8 sm:pt-12">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <span className="rounded-full border border-teal-300/20 bg-teal-300/8 px-3 py-1 text-xs font-black uppercase tracking-[.16em] text-teal-200">
              Restricted operations
            </span>
            <h1 className="display-font mt-5 text-5xl font-black sm:text-6xl">
              PRODUCT HEALTH.
            </h1>
            <p className="mt-3 max-w-2xl text-white/50">
              Aggregate canonical match events and separately identified
              operational telemetry. No raw event history is loaded here.
            </p>
          </div>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setState({ kind: "loading" });
              setRange({ from: draftFrom, to: draftTo });
            }}
          >
            <label className="text-xs font-bold text-white/45">
              From
              <input
                type="date"
                value={draftFrom}
                onChange={(event) => setDraftFrom(event.target.value)}
                className="focus-ring mt-1 block rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-white"
              />
            </label>
            <label className="text-xs font-bold text-white/45">
              Through
              <input
                type="date"
                value={draftTo}
                onChange={(event) => setDraftTo(event.target.value)}
                className="focus-ring mt-1 block rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-white"
              />
            </label>
            <button
              type="submit"
              className="focus-ring min-h-10 rounded-xl bg-white px-4 font-black text-black"
            >
              Apply
            </button>
          </form>
        </div>

        {state.kind === "loading" ? (
          <div
            className="glass mt-9 grid min-h-72 place-items-center rounded-[2rem]"
            role="status"
          >
            <div className="text-center">
              <Icons.Loader className="mx-auto animate-spin text-teal-200" />
              <p className="mt-3 text-white/45">Aggregating server events...</p>
            </div>
          </div>
        ) : null}

        {state.kind === "error" ? (
          <div
            role="alert"
            className="mt-9 rounded-[2rem] border border-red-300/20 bg-red-400/10 p-8 text-center text-red-50"
          >
            <Icons.Shield className="mx-auto text-red-200" />
            <p className="mt-3">{state.error.message}</p>
            {state.error.retryable ? (
              <button
                type="button"
                onClick={() => {
                  setState({ kind: "loading" });
                  setReload((value) => value + 1);
                }}
                className="focus-ring mt-5 min-h-11 rounded-xl bg-white px-5 font-black text-black"
              >
                Retry
              </button>
            ) : null}
          </div>
        ) : null}

        {state.kind === "ready" ? (
          <>
            <section
              className="mt-9 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
              aria-label="Core metrics"
            >
              <MetricCard
                label="Rooms created"
                value={state.data.metrics.roomsCreated.toLocaleString()}
                detail={ANALYTICS_METRIC_DEFINITIONS.gamesCreated}
              />
              <MetricCard
                label="Games completed"
                value={state.data.metrics.gamesCompleted.toLocaleString()}
                detail={ANALYTICS_METRIC_DEFINITIONS.gamesCompleted}
              />
              <MetricCard
                label="Completion"
                value={`${state.data.metrics.completionRate}%`}
                detail={ANALYTICS_METRIC_DEFINITIONS.completionRate}
              />
              <MetricCard
                label="Median answer"
                value={`${Math.round(state.data.metrics.medianAnswerTimeMs / 100) / 10}s`}
                detail={ANALYTICS_METRIC_DEFINITIONS.medianAnswerTime}
              />
              <MetricCard
                label="Players / game"
                value={String(state.data.metrics.averagePlayersPerStartedGame)}
                detail={ANALYTICS_METRIC_DEFINITIONS.averagePlayersPerGame}
              />
              <MetricCard
                label="Rounds completed"
                value={String(state.data.metrics.averageRoundsPerCompletedGame)}
                detail={ANALYTICS_METRIC_DEFINITIONS.averageRoundsCompleted}
              />
              <MetricCard
                label="Reconnect success"
                value={`${state.data.reconnect.successRate}%`}
                detail={ANALYTICS_METRIC_DEFINITIONS.reconnectionSuccessRate}
              />
              <MetricCard
                label="Returning players"
                value={`${state.data.metrics.returningPlayerRate}%`}
                detail={ANALYTICS_METRIC_DEFINITIONS.returningPlayerRate}
              />
            </section>

            <div className="mt-6 grid gap-6 lg:grid-cols-[1.35fr_.65fr]">
              <section className="glass rounded-[2rem] p-5 sm:p-7">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-black uppercase tracking-[.14em] text-white/35">
                      UTC event time
                    </p>
                    <h2 className="mt-1 text-xl font-black">Game funnel</h2>
                  </div>
                  <span className="text-xs text-white/35">
                    {state.data.dailyFunnel.length} days
                  </span>
                </div>
                {state.data.dailyFunnel.length ? (
                  <div className="mt-6 flex min-h-56 items-end gap-1 overflow-x-auto pb-2">
                    {state.data.dailyFunnel.map((day) => (
                      <div
                        key={day.date}
                        className="group flex min-w-5 flex-1 flex-col justify-end"
                        title={`${day.date}: ${day.roomsCreated} created, ${day.gamesStarted} started, ${day.gamesCompleted} completed`}
                      >
                        <div
                          className="min-h-px rounded-t bg-gradient-to-t from-orange-500 to-yellow-300"
                          style={{
                            height: `${Math.max(2, (day.roomsCreated / maximumDaily) * 180)}px`,
                          }}
                        />
                        <span className="mt-2 hidden text-center text-[9px] text-white/25 group-first:block group-last:block md:block">
                          {day.date.slice(5)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-10 text-center text-white/35">
                    No canonical rooms were created in this range.
                  </p>
                )}
              </section>

              <section className="glass rounded-[2rem] p-5 sm:p-7">
                <p className="text-xs font-black uppercase tracking-[.14em] text-white/35">
                  Reliability
                </p>
                <h2 className="mt-1 text-xl font-black">Voice & reconnect</h2>
                <dl className="mt-6 space-y-4">
                  <div className="flex justify-between gap-4">
                    <dt className="text-white/50">Voice join success</dt>
                    <dd className="font-black">
                      {state.data.voice.joinSuccessRate}%
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-white/50">Voice degraded</dt>
                    <dd className="font-black">{state.data.voice.degraded}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-white/50">Permission denied</dt>
                    <dd className="font-black">
                      {state.data.voice.permissionDenied}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-white/50">Spectator joins</dt>
                    <dd className="font-black">{state.data.spectator.joins}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-white/50">Replay opens</dt>
                    <dd className="font-black">{state.data.replay.opens}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-white/50">AI GM produced</dt>
                    <dd className="font-black">
                      {state.data.ai.produced}/{state.data.ai.requested}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-white/50">AI GM median latency</dt>
                    <dd className="font-black">
                      {Math.round(state.data.ai.medianLatencyMs / 100) / 10}s
                    </dd>
                  </div>
                </dl>
              </section>
            </div>

            <div className="mt-6 grid gap-6 lg:grid-cols-2">
              <section className="glass rounded-[2rem] p-5 sm:p-7">
                <h2 className="text-xl font-black">Popular modes</h2>
                {state.data.popularModes.length ? (
                  <ol className="mt-5 space-y-3">
                    {state.data.popularModes.map((mode, index) => (
                      <li
                        key={mode.mode}
                        className="flex items-center gap-3 rounded-xl bg-white/[.03] p-3"
                      >
                        <span className="mono-font text-orange-300">
                          {index + 1}
                        </span>
                        <span className="flex-1 capitalize">{mode.mode}</span>
                        <strong>{mode.gamesCreated}</strong>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-5 text-white/35">No room mode data yet.</p>
                )}
              </section>

              <section className="glass rounded-[2rem] p-5 sm:p-7">
                <h2 className="text-xl font-black">Operational errors</h2>
                <p className="mt-1 text-xs text-white/35">
                  Authenticated, bounded client telemetry—not canonical game
                  outcomes.
                </p>
                {state.data.errors.length ? (
                  <ol className="mt-5 space-y-3">
                    {state.data.errors.map((error) => (
                      <li
                        key={`${error.eventType}:${error.category}`}
                        className="flex items-center gap-3 rounded-xl bg-white/[.03] p-3 text-sm"
                      >
                        <span className="min-w-0 flex-1 truncate">
                          {error.eventType} / {error.category}
                        </span>
                        <strong>{error.count}</strong>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-5 text-white/35">
                    No recorded failures in this range.
                  </p>
                )}
              </section>
            </div>

            <p className="mt-6 text-center text-xs text-white/28">
              Generated{" "}
              {new Date(state.data.generatedAt).toLocaleString()} · latest
              canonical event{" "}
              {state.data.health.latestCanonicalEventAt
                ? new Date(
                    state.data.health.latestCanonicalEventAt,
                  ).toLocaleString()
                : "not yet available"}
            </p>
          </>
        ) : null}
      </div>
    </PageShell>
  );
}

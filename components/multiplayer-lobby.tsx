"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/app-nav";
import { Brand, TinyPill } from "@/components/brand";
import { MultiplayerGame } from "@/components/multiplayer-game";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Icons } from "@/components/ui/icons";
import { useAuth } from "@/hooks/useAuth";
import {
  normalizeProductionRoomCode,
  PRODUCTION_ROOM_CODE_PATTERN,
} from "@/lib/multiplayer/lifecycle-validation";
import {
  applyStartGameResponse,
  authoritativeStartInput,
  leaveResponseMatchesCurrentPlayer,
  leaveRoomErrorMessage,
  lobbyPlayerRole,
  multiplayerErrorMessage,
  refreshMultiplayerLobby,
  restoreMultiplayerLobby,
  startGameErrorMessage,
  type MultiplayerClientError,
  type MultiplayerClientResult,
  type RestoredLobby,
} from "@/lib/multiplayer/room-client";
import { multiplayerRoomClient } from "@/lib/multiplayer/browser-room-client";
import { browserLobbyRealtimeTransport } from "@/lib/multiplayer/browser-lobby-realtime";
import {
  createCoalescedLobbyRefresh,
  createLobbyRealtimeController,
  type CoalescedLobbyRefresh,
} from "@/lib/multiplayer/lobby-realtime";
import {
  clearMultiplayerReconnectHint,
  createMultiplayerClientSessionId,
  getBrowserReconnectStorage,
  readMultiplayerReconnectHint,
  writeMultiplayerReconnectHint,
} from "@/lib/multiplayer/reconnect-storage";
import { createLatestRequestGuard, createSubmissionGate } from "@/lib/multiplayer/submission-gate";
import { AVATARS, MODE_INFO } from "@/lib/quiz-data";
import type { RoomConnectionState } from "@/lib/multiplayer/rpc-types";

type LobbyLoadState =
  | { kind: "loading" }
  | { kind: "ready"; data: RestoredLobby }
  | { kind: "error"; error: MultiplayerClientError };

type LobbyMutation = "starting" | "leaving" | "updating-presence" | "refreshing" | null;

function RoomBackdrop({ children }: { children: React.ReactNode }) {
  return (
    <main className="room-theme-shell relative min-h-screen overflow-hidden">
      <div className="soft-grid pointer-events-none absolute inset-0" />
      <div className="room-theme-line room-theme-line-top pointer-events-none absolute left-0 top-24 h-px w-2/3" />
      <div className="room-theme-line room-theme-line-bottom pointer-events-none absolute bottom-24 right-0 h-px w-1/2" />
      {children}
    </main>
  );
}

function avatarFor(id: string | null) {
  return AVATARS.find((avatar) => avatar.id === id) ?? AVATARS[0];
}

function lobbySessionKey(lobby: RestoredLobby) {
  return `${lobby.lobby.room.code}:${lobby.currentPlayerId}:${lobby.session.actor.clientSessionId}`;
}

export function MultiplayerLobby({ code: routeCode }: { code: string }) {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const authenticatedUserId = user?.id ?? null;
  const authProvider = user?.provider ?? null;
  const code = useMemo(() => normalizeProductionRoomCode(routeCode), [routeCode]);
  const [loadState, setLoadState] = useState<LobbyLoadState>({ kind: "loading" });
  const [retryKey, setRetryKey] = useState(0);
  const [copied, setCopied] = useState(false);
  const [mutation, setMutation] = useState<LobbyMutation>(null);
  const [actionError, setActionError] = useState("");
  const [presenceWarning, setPresenceWarning] = useState("");
  const copiedTimer = useRef<number | null>(null);
  const mounted = useRef(false);
  const redirecting = useRef(false);
  const autoConnectedKey = useRef<string | null>(null);
  const actionGate = useRef(createSubmissionGate()).current;
  const refreshGuard = useRef(createLatestRequestGuard());
  const activeLobby = useRef<RestoredLobby | null>(null);
  const activeLobbyKey = useRef<string | null>(null);
  const refreshCoordinator = useRef<{
    key: string;
    value: CoalescedLobbyRefresh<MultiplayerClientResult<RestoredLobby>>;
  } | null>(null);
  const stopRealtime = useRef<() => void>(() => undefined);

  const commitAuthoritativeLobby = useCallback((nextLobby: RestoredLobby) => {
    activeLobby.current = nextLobby;
    activeLobbyKey.current = lobbySessionKey(nextLobby);
    setLoadState({ kind: "ready", data: nextLobby });
  }, []);

  const clearActiveLobby = useCallback(() => {
    activeLobby.current = null;
    activeLobbyKey.current = null;
  }, []);

  useEffect(() => {
    const guard = refreshGuard.current;
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopRealtime.current();
      guard.invalidate();
      if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (authLoading) return () => { active = false; };

    async function loadLobby() {
      await Promise.resolve();
      if (!active) return;
      clearActiveLobby();
      refreshGuard.current.invalidate();
      if (!PRODUCTION_ROOM_CODE_PATTERN.test(code)) {
        setLoadState({ kind: "error", error: { code: "MULTIPLAYER_INVALID_REQUEST", retryable: false } });
        return;
      }
      if (!authenticatedUserId || authProvider !== "supabase") {
        setLoadState({ kind: "error", error: { code: "MULTIPLAYER_AUTH_REQUIRED", retryable: false } });
        return;
      }

      setLoadState({ kind: "loading" });
      try {
        const reconnectStorage = getBrowserReconnectStorage();
        const hint = readMultiplayerReconnectHint(code, reconnectStorage);
        const clientSessionId = hint?.clientSessionId ?? createMultiplayerClientSessionId();
        const result = await restoreMultiplayerLobby({
          roomCode: code,
          clientSessionId,
          authenticatedUserId,
        }, multiplayerRoomClient);
        if (!active) return;
        if (!result.ok) {
          setLoadState({ kind: "error", error: result.error });
          return;
        }
        if (!result.data) {
          clearMultiplayerReconnectHint(code, reconnectStorage);
          const lookup = await multiplayerRoomClient.lookupRoom(code);
          if (!active) return;
          if (!lookup.ok) {
            setLoadState({ kind: "error", error: lookup.error });
          } else if (!lookup.data) {
            setLoadState({ kind: "error", error: { code: "ROOMROAST_ROOM_NOT_FOUND", retryable: false } });
          } else {
            setLoadState({ kind: "error", error: { code: "MULTIPLAYER_INVALID_SESSION", retryable: false } });
          }
          return;
        }

        writeMultiplayerReconnectHint({
          roomCode: result.data.lobby.room.code,
          clientSessionId: result.data.session.actor.clientSessionId,
        }, reconnectStorage);
        commitAuthoritativeLobby(result.data);
      } catch {
        if (active) {
          setLoadState({ kind: "error", error: { code: "MULTIPLAYER_NETWORK_ERROR", retryable: true } });
        }
      }
    }

    void loadLobby();

    return () => {
      active = false;
    };
  }, [authLoading, authenticatedUserId, authProvider, clearActiveLobby, code, commitAuthoritativeLobby, retryKey]);

  const refreshAuthoritativeLobby = useCallback(async (current: RestoredLobby) => {
    const request = refreshGuard.current.begin();
    const result = await refreshMultiplayerLobby(current, multiplayerRoomClient);
    if (!mounted.current || redirecting.current || !refreshGuard.current.isCurrent(request)) return null;
    if (result.ok) commitAuthoritativeLobby(result.data);
    return result;
  }, [commitAuthoritativeLobby]);

  const requestAuthoritativeLobbyRefresh = useCallback((current: RestoredLobby) => {
    const key = lobbySessionKey(current);
    const coordinator = refreshCoordinator.current;
    if (coordinator?.key === key) return coordinator.value.request();
    return refreshAuthoritativeLobby(current);
  }, [refreshAuthoritativeLobby]);

  const realtimeSessionKey = loadState.kind === "ready" && loadState.data.lobby.room.phase === "lobby"
    ? lobbySessionKey(loadState.data)
    : null;

  useEffect(() => {
    if (
      !realtimeSessionKey ||
      authLoading ||
      !authenticatedUserId ||
      authProvider !== "supabase" ||
      redirecting.current
    ) {
      return;
    }

    const current = activeLobby.current;
    if (
      !current ||
      lobbySessionKey(current) !== realtimeSessionKey ||
      current.lobby.room.code !== code ||
      current.session.actor.authUserId !== authenticatedUserId
    ) {
      return;
    }

    const coordinator = createCoalescedLobbyRefresh({
      refresh: () => refreshMultiplayerLobby(current, multiplayerRoomClient),
      onResult(result) {
        if (
          !result.ok ||
          !mounted.current ||
          redirecting.current ||
          activeLobbyKey.current !== realtimeSessionKey
        ) {
          return;
        }
        commitAuthoritativeLobby(result.data);
      },
    });
    refreshCoordinator.current = { key: realtimeSessionKey, value: coordinator };

    const realtime = createLobbyRealtimeController({
      roomCode: current.lobby.room.code,
      transport: browserLobbyRealtimeTransport,
      requestRefresh: () => coordinator.request(),
    });

    const cleanup = () => {
      realtime?.dispose();
      coordinator.dispose();
      refreshGuard.current.invalidate();
      if (refreshCoordinator.current?.value === coordinator) refreshCoordinator.current = null;
    };
    stopRealtime.current = cleanup;

    return () => {
      if (stopRealtime.current === cleanup) stopRealtime.current = () => undefined;
      cleanup();
    };
  }, [authLoading, authenticatedUserId, authProvider, code, commitAuthoritativeLobby, realtimeSessionKey]);

  async function refreshLobby() {
    if (loadState.kind !== "ready") return;
    const current = loadState.data;
    await actionGate.run(async () => {
      if (!mounted.current || redirecting.current) return;
      setMutation("refreshing");
      setActionError("");
      try {
        const result = await requestAuthoritativeLobbyRefresh(current);
        if (result && !result.ok) setActionError(multiplayerErrorMessage(result.error));
      } finally {
        if (mounted.current && !redirecting.current) setMutation(null);
      }
    });
  }

  async function startRoom() {
    if (loadState.kind !== "ready") return;
    const current = loadState.data;
    const input = authoritativeStartInput(current);
    if (!input) {
      setActionError(
        !current.isHost
          ? "Only the verified room host can start this room."
          : current.lobby.room.players.length < 2
            ? "At least two players are required to start."
            : "This room cannot be started from its current authoritative state.",
      );
      return;
    }

    await actionGate.run(async () => {
      if (!mounted.current || redirecting.current) return;
      setMutation("starting");
      setActionError("");
      try {
        const started = await multiplayerRoomClient.startGame(input);
        if (!mounted.current || redirecting.current) return;
        if (!started.ok) {
          setActionError(startGameErrorMessage(started.error));
          return;
        }

        const latestLobby = activeLobbyKey.current === lobbySessionKey(current)
          ? activeLobby.current ?? current
          : current;
        const applied = applyStartGameResponse(latestLobby, started.data);
        if (!applied.ok) {
          setActionError(multiplayerErrorMessage(applied.error));
          return;
        }
        commitAuthoritativeLobby(applied.data);
        const refreshed = await requestAuthoritativeLobbyRefresh(applied.data);
        if (refreshed && !refreshed.ok) {
          setActionError("The room started securely, but its latest lobby details could not be refreshed yet.");
        }
      } finally {
        if (mounted.current && !redirecting.current) setMutation(null);
      }
    });
  }

  async function leaveRoom() {
    if (loadState.kind !== "ready") return;
    const current = loadState.data;
    await actionGate.run(async () => {
      if (!mounted.current || redirecting.current) return;
      setMutation("leaving");
      setActionError("");
      try {
        const left = await multiplayerRoomClient.leaveRoom({ roomCode: current.lobby.room.code });
        if (!mounted.current || redirecting.current) return;
        if (!left.ok) {
          setActionError(leaveRoomErrorMessage(left.error));
          return;
        }
        if (!leaveResponseMatchesCurrentPlayer(current, left.data)) {
          setActionError("The room returned an invalid leave confirmation. Your session was preserved.");
          return;
        }

        redirecting.current = true;
        stopRealtime.current();
        stopRealtime.current = () => undefined;
        refreshGuard.current.invalidate();
        clearActiveLobby();
        clearMultiplayerReconnectHint(current.lobby.room.code, getBrowserReconnectStorage());
        router.push("/join");
      } finally {
        if (mounted.current && !redirecting.current) setMutation(null);
      }
    });
  }

  const updatePresence = useCallback(async (
    current: RestoredLobby,
    connectionState: RoomConnectionState,
    automatic = false,
  ) => {
    await actionGate.run(async () => {
      if (!mounted.current || redirecting.current) return;
      setMutation("updating-presence");
      if (!automatic) setPresenceWarning("");
      try {
        const updated = await multiplayerRoomClient.updateConnection({
          roomCode: current.lobby.room.code,
          connectionState,
        });
        if (!mounted.current || redirecting.current) return;
        if (!updated.ok) {
          setPresenceWarning(multiplayerErrorMessage(updated.error));
          return;
        }
        if (updated.data.player.id !== current.currentPlayerId) {
          setPresenceWarning("The connection update could not be reconciled with your participant session.");
          return;
        }
        const refreshed = await requestAuthoritativeLobbyRefresh(current);
        if (refreshed && !refreshed.ok) {
          setPresenceWarning("Your presence changed, but the latest player list could not be refreshed yet.");
        }
      } finally {
        if (mounted.current && !redirecting.current) setMutation(null);
      }
    });
  }, [actionGate, requestAuthoritativeLobbyRefresh]);

  useEffect(() => {
    if (loadState.kind !== "ready") return;
    const current = loadState.data;
    const player = current.lobby.room.players.find((candidate) => candidate.id === current.currentPlayerId);
    if (!player) return;
    const key = `${current.lobby.room.code}:${current.currentPlayerId}`;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active || autoConnectedKey.current === key) return;
      autoConnectedKey.current = key;
      if (player.connectionState === "disconnected") {
        void updatePresence(current, "connected", true);
      }
    });
    return () => {
      active = false;
    };
  }, [loadState, updatePresence]);

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copy this room code:", code);
    }
  }

  if (authLoading || loadState.kind === "loading") {
    return (
      <RoomBackdrop>
        <div className="grid min-h-screen place-items-center px-5 text-center" role="status" aria-live="polite">
          <div>
            <div className="mx-auto grid h-20 w-20 place-items-center rounded-[1.4rem] border border-orange-300/28 bg-orange-400/12 text-orange-100">
              RR
            </div>
            <p className="mt-5 font-bold text-white/45">Restoring your session and loading room {code}...</p>
          </div>
        </div>
      </RoomBackdrop>
    );
  }

  if (loadState.kind === "error") {
    return (
      <RoomBackdrop>
        <AppNav minimal />
        <div className="mx-auto grid min-h-[75vh] max-w-xl place-items-center px-5 text-center">
          <div>
            <TinyPill color="orange">Lobby unavailable</TinyPill>
            <h1 className="display-font mt-6 text-5xl font-black">ROOM CHECK FAILED.</h1>
            <p role="alert" className="mx-auto mt-4 max-w-md text-white/55">
              {multiplayerErrorMessage(loadState.error)}
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              {loadState.error.retryable && (
                <button
                  type="button"
                  onClick={() => setRetryKey((value) => value + 1)}
                  className="glow-button focus-ring min-h-14 rounded-2xl bg-white px-6 font-black text-black"
                >
                  Retry room check
                </button>
              )}
              <Link href={`/join?code=${code}`} className="focus-ring inline-flex min-h-14 items-center rounded-2xl border border-white/12 bg-white/5 px-6 font-black text-white">
                Join this room
              </Link>
              {loadState.error.code === "MULTIPLAYER_AUTH_REQUIRED" && (
                <Link href="/auth/login" className="focus-ring inline-flex min-h-14 items-center rounded-2xl bg-teal-300 px-6 font-black text-black">
                  Sign in
                </Link>
              )}
            </div>
          </div>
        </div>
      </RoomBackdrop>
    );
  }

  const { lobby, currentPlayerId, isHost } = loadState.data;
  const room = lobby.room;
  if (room.phase !== "lobby") return <MultiplayerGame code={room.code} />;
  const mode = MODE_INFO[room.settings.mode];
  const currentPlayer = room.players.find((player) => player.id === currentPlayerId);
  const startInput = authoritativeStartInput(loadState.data);
  const startedAwaitingGameplay = room.status === "in_progress" && room.phase === "lobby";
  const controlsDisabled = mutation !== null;

  return (
    <RoomBackdrop>
      <div className="relative z-20 flex items-center justify-between px-5 py-5 sm:px-8">
        <Brand />
        <span className="rounded-full border border-teal-400/20 bg-teal-400/8 px-3 py-1.5 text-xs font-bold text-teal-300">
          Backend room loaded
        </span>
      </div>
      <div className="relative z-10 mx-auto grid min-h-[calc(100vh-90px)] max-w-7xl gap-8 px-5 pb-10 sm:px-8 lg:grid-cols-[.82fr_1.18fr] lg:items-center">
        <section className="animate-slide-up text-center lg:text-left">
          <TinyPill color="orange">{isHost ? "Your lobby" : "Waiting room"}</TinyPill>
          <p className="mt-6 text-xs font-black uppercase tracking-[.22em] text-white/35">Room code</p>
          <button onClick={copyCode} className="focus-ring group mt-1 rounded-2xl" title="Copy room code" type="button">
            <span className="mono-font text-[clamp(4rem,10vw,7.5rem)] font-black leading-none tracking-[.05em] text-gradient">{room.code}</span>
            <span className="mt-3 block text-sm font-bold text-white/35 transition group-hover:text-white">
              {copied ? "Room code copied" : "Click to copy room code"}
            </span>
          </button>

          <div className="mx-auto mt-8 max-w-md rounded-2xl border border-white/8 bg-white/[.035] p-4 text-left lg:mx-0">
            <strong className="block">Quiz room ready</strong>
            <small className="mt-1 block text-white/35">{room.settings.quizId} / {mode.label}</small>
          </div>
          <div className="mx-auto mt-4 grid max-w-md grid-cols-2 gap-2 text-left lg:mx-0">
            <LobbyRule label="Status" value={room.status.replace("_", " ")} />
            <LobbyRule label="Phase" value={room.phase} />
            <LobbyRule label="Timer" value={`${room.settings.timePerQuestion}s`} />
            <LobbyRule label="Capacity" value={`${room.players.length}/${room.settings.maxPlayers}`} />
            <LobbyRule label="Roast Guard" value={room.settings.roastGuard ? "On" : "Off"} />
            <LobbyRule label="Late join" value={room.settings.allowLateJoin ? "On" : "Off"} />
          </div>
          <div className="mx-auto mt-8 max-w-md rounded-2xl border border-violet-400/20 bg-violet-400/8 p-5 text-left lg:mx-0">
            <p className="font-black">
              {startedAwaitingGameplay
                ? "The game was started securely."
                : isHost
                  ? "Your host identity is verified."
                  : "Your membership is verified."}
            </p>
            <p className="mt-1 text-sm text-white/45">
              {startedAwaitingGameplay
                ? "RoomRoast is preparing gameplay. No timer or question has started yet."
                : "Room controls use the authoritative backend lobby and verified participant identity."}
            </p>
          </div>
        </section>

        <section className="glass min-h-[480px] rounded-[2.2rem] p-5 sm:p-7">
          <div className="flex items-center justify-between border-b border-white/8 pb-5">
            <div>
              <p className="text-xs font-black uppercase tracking-[.18em] text-white/35">Active players</p>
              <h2 className="display-font mt-1 text-3xl font-black">THE LINEUP</h2>
            </div>
            <span className="mono-font rounded-xl bg-white/5 px-3 py-2 text-sm font-bold text-white/45">
              <AnimatedNumber value={room.players.length} duration={180} />/{room.settings.maxPlayers}
            </span>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {room.players.map((player, index) => {
              const avatar = avatarFor(player.avatarId);
              const role = lobbyPlayerRole(player.id, currentPlayerId, room.hostPlayerId);
              return (
                <div
                  key={player.id}
                  className="animate-pop group flex items-center gap-3 rounded-2xl border border-white/8 bg-white/[.035] p-3"
                  style={{ animationDelay: `${index * 70}ms` }}
                >
                  <span className="grid h-12 w-12 place-items-center rounded-xl text-2xl" style={{ background: `${avatar.color}20` }}>
                    {avatar.emoji}
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate">{player.nickname}</strong>
                    <small className={player.connectionState === "connected" ? "text-teal-300/70" : "text-white/35"}>
                      {player.connectionState === "connected" ? "Connected" : "Disconnected"}
                    </small>
                  </span>
                  <span className="text-[10px] font-black uppercase text-teal-300">
                    {role === "host-current" ? "Host / You" : role === "host" ? "Host" : role === "current" ? "You" : ""}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="mt-6 rounded-2xl border border-white/8 bg-black/15 p-4">
            {startedAwaitingGameplay ? (
              <div role="status" className="rounded-xl border border-teal-300/20 bg-teal-300/8 p-4 text-sm text-teal-100">
                <strong className="block">Game started — preparing the secure gameplay handoff.</strong>
                <span className="mt-1 block text-teal-50/55">This lobby will not fabricate questions, timers, or scores.</span>
              </div>
            ) : isHost && room.status === "open" && room.phase === "lobby" ? (
              <div>
                <button
                  type="button"
                  onClick={startRoom}
                  disabled={controlsDisabled || !startInput}
                  className="glow-button focus-ring min-h-14 w-full rounded-xl bg-gradient-to-r from-orange-500 to-yellow-300 px-5 font-black text-[#1b0d08] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {mutation === "starting" ? "Starting securely..." : "Start game"}
                </button>
                {!startInput && room.players.length < 2 && (
                  <p className="mt-2 text-xs text-white/38">At least two active players are required.</p>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-white/8 bg-white/[.035] p-4 text-sm text-white/50">
                {room.status === "open" && room.phase === "lobby"
                  ? "Waiting for the verified host to start the room."
                  : "Room controls are unavailable in the current authoritative state."}
              </div>
            )}

            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={refreshLobby}
                disabled={controlsDisabled}
                className="focus-ring min-h-12 rounded-xl border border-white/10 bg-white/5 px-3 text-sm font-black text-white/70 transition hover:bg-white/8 disabled:cursor-wait disabled:opacity-45"
              >
                {mutation === "refreshing" ? "Refreshing..." : "Refresh lobby"}
              </button>
              <button
                type="button"
                onClick={() => currentPlayer && updatePresence(
                  loadState.data,
                  currentPlayer.connectionState === "connected" ? "disconnected" : "connected",
                )}
                disabled={controlsDisabled || !currentPlayer}
                className="focus-ring min-h-12 rounded-xl border border-teal-300/18 bg-teal-300/8 px-3 text-sm font-black text-teal-100 transition hover:bg-teal-300/12 disabled:cursor-wait disabled:opacity-45"
              >
                {mutation === "updating-presence"
                  ? "Updating..."
                  : currentPlayer?.connectionState === "connected"
                    ? "Mark away"
                    : "Mark connected"}
              </button>
              <button
                type="button"
                onClick={leaveRoom}
                disabled={controlsDisabled}
                className="focus-ring min-h-12 rounded-xl border border-red-300/18 bg-red-400/8 px-3 text-sm font-black text-red-100 transition hover:bg-red-400/12 disabled:cursor-wait disabled:opacity-45"
              >
                {mutation === "leaving" ? "Leaving..." : "Leave room"}
              </button>
            </div>

            {actionError && (
              <div role="alert" className="mt-3 rounded-xl border border-red-300/24 bg-red-400/10 p-3 text-sm font-semibold text-red-100">
                {actionError}
              </div>
            )}
            {presenceWarning && (
              <div role="status" className="mt-3 rounded-xl border border-yellow-300/20 bg-yellow-300/8 p-3 text-sm text-yellow-100/80">
                {presenceWarning}
              </div>
            )}
          </div>

          <div className="mt-4 flex items-center gap-2 rounded-2xl border border-white/8 bg-black/15 p-3 text-xs text-white/38">
            <Icons.RotateCcw size={14} /> Use Refresh lobby if a live update appears delayed.
          </div>
        </section>
      </div>
    </RoomBackdrop>
  );
}

function LobbyRule({ label, value }: { label: string; value: string }) {
  return (
    <span className="rounded-xl border border-white/8 bg-white/[.035] px-3 py-2">
      <small className="block text-[10px] font-black uppercase tracking-[.12em] text-white/28">{label}</small>
      <strong className="mt-1 block truncate text-sm capitalize text-white/72">{value}</strong>
    </span>
  );
}

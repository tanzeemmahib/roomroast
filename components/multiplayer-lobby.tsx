"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppNav } from "@/components/app-nav";
import { Brand, TinyPill } from "@/components/brand";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Icons } from "@/components/ui/icons";
import { useAuth } from "@/hooks/useAuth";
import {
  normalizeProductionRoomCode,
  PRODUCTION_ROOM_CODE_PATTERN,
} from "@/lib/multiplayer/lifecycle-validation";
import {
  lobbyPlayerRole,
  multiplayerErrorMessage,
  restoreMultiplayerLobby,
  type MultiplayerClientError,
  type RestoredLobby,
} from "@/lib/multiplayer/room-client";
import { multiplayerRoomClient } from "@/lib/multiplayer/browser-room-client";
import {
  clearMultiplayerReconnectHint,
  createMultiplayerClientSessionId,
  getBrowserReconnectStorage,
  readMultiplayerReconnectHint,
  writeMultiplayerReconnectHint,
} from "@/lib/multiplayer/reconnect-storage";
import { AVATARS, MODE_INFO } from "@/lib/quiz-data";

type LobbyLoadState =
  | { kind: "loading" }
  | { kind: "ready"; data: RestoredLobby }
  | { kind: "error"; error: MultiplayerClientError };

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

export function MultiplayerLobby({ code: routeCode }: { code: string }) {
  const { user, loading: authLoading } = useAuth();
  const authenticatedUserId = user?.id ?? null;
  const authProvider = user?.provider ?? null;
  const code = useMemo(() => normalizeProductionRoomCode(routeCode), [routeCode]);
  const [loadState, setLoadState] = useState<LobbyLoadState>({ kind: "loading" });
  const [retryKey, setRetryKey] = useState(0);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    if (authLoading) return () => { active = false; };

    async function loadLobby() {
      await Promise.resolve();
      if (!active) return;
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
        setLoadState({ kind: "ready", data: result.data });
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
  }, [authLoading, authenticatedUserId, authProvider, code, retryKey]);

  useEffect(() => () => {
    if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
  }, []);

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
  const mode = MODE_INFO[room.settings.mode];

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
            <p className="font-black">{isHost ? "Your host identity is verified." : "Your membership is verified."}</p>
            <p className="mt-1 text-sm text-white/45">
              This checkpoint loads the authoritative lobby. Game controls arrive in the next secure lifecycle step.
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
          <div className="mt-5 flex items-center gap-2 rounded-2xl border border-white/8 bg-black/15 p-3 text-xs text-white/38">
            <Icons.RotateCcw size={14} /> Refresh this page to load newly joined players until realtime is enabled.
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

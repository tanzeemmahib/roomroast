"use client";

import { DEMO_QUIZZES } from "./quiz-data";
import {
  LANDING_DEMO_CODE,
  normalizeRoomCode,
  validateRoomCode,
} from "./room-code";
import { DEFAULT_ROOM_THEME, normalizeRoomTheme } from "./theme";
import type { BotOption, GameResult, GameRoom, Player, Quiz, RoomSettings } from "./types";

export {
  LANDING_DEMO_CODE,
  LANDING_DEMO_ROOM_CODE,
  normalizeRoomCode,
  validateRoomCode,
} from "./room-code";

const QUIZZES_KEY = "roomroast:quizzes:v1";
const RESULTS_KEY = "roomroast:results:v1";
const ROOM_PREFIX = "roomroast:room:";
const CHANNEL_NAME = "roomroast:sync:v1";

const BOT_PROFILES = [
  { nickname: "NoraBot", avatarId: "brain", lastMessage: "Auto-ready and suspiciously confident." },
  { nickname: "Theo.exe", avatarId: "rocket", lastMessage: "Calculating comeback arc." },
  { nickname: "Mina-3000", avatarId: "bot", lastMessage: "Ready. Beep softly." },
  { nickname: "JesterBot", avatarId: "alien", lastMessage: "Chaos rules loaded." },
  { nickname: "RoastUnit", avatarId: "blaze", lastMessage: "Friendly fire protocols online." },
];

function safeParse<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try { return JSON.parse(value) as T; } catch { return fallback; }
}

export function getQuizzes(): Quiz[] {
  if (typeof window === "undefined") return DEMO_QUIZZES;
  const custom = safeParse<Quiz[]>(localStorage.getItem(QUIZZES_KEY), []);
  return [...DEMO_QUIZZES, ...custom];
}

export function getQuiz(id: string) {
  return getQuizzes().find((quiz) => quiz.id === id);
}

export function saveQuiz(quiz: Quiz) {
  const custom = safeParse<Quiz[]>(localStorage.getItem(QUIZZES_KEY), []);
  const next = [...custom.filter((item) => item.id !== quiz.id), { ...quiz, builtIn: false, updatedAt: Date.now() }];
  localStorage.setItem(QUIZZES_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event("roomroast:quizzes"));
}

export function deleteQuiz(id: string) {
  const custom = safeParse<Quiz[]>(localStorage.getItem(QUIZZES_KEY), []);
  localStorage.setItem(QUIZZES_KEY, JSON.stringify(custom.filter((item) => item.id !== id)));
  window.dispatchEvent(new Event("roomroast:quizzes"));
}

export function getResults(): GameResult[] {
  if (typeof window === "undefined") return [];
  return safeParse<GameResult[]>(localStorage.getItem(RESULTS_KEY), []);
}

export function saveResult(result: GameResult) {
  const results = getResults().filter((item) => item.id !== result.id);
  localStorage.setItem(RESULTS_KEY, JSON.stringify([result, ...results].slice(0, 20)));
  window.dispatchEvent(new Event("roomroast:results"));
}

export function makeId(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function makeRoomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

function withRoomDefaults(settings: RoomSettings): RoomSettings {
  return {
    ...settings,
    theme: normalizeRoomTheme(settings.theme ?? DEFAULT_ROOM_THEME),
    roastGuard: settings.roastGuard ?? true,
    showCorrectAnswer: settings.showCorrectAnswer ?? "after-all",
    allowLateJoin: settings.allowLateJoin ?? true,
    botOption: settings.botOption ?? 0,
  };
}

function botCountFor(settings: RoomSettings, occupiedSeats = 0) {
  const seats = Math.max(0, settings.maxPlayers - occupiedSeats);
  if (settings.botOption === "auto") return Math.min(seats, BOT_PROFILES.length);
  return Math.min(settings.botOption, seats, BOT_PROFILES.length);
}

export function botOptionLabel(option: BotOption) {
  if (option === "auto") return "Auto-fill room";
  return option === 1 ? "1 bot" : `${option} bots`;
}

function createBotPlayers(settings: RoomSettings, occupiedSeats = 0): Player[] {
  const count = botCountFor(settings, occupiedSeats);
  const now = Date.now();
  return BOT_PROFILES.slice(0, count).map((profile, index) => ({
    id: makeId("bot"),
    nickname: profile.nickname,
    avatarId: profile.avatarId,
    bot: true,
    ready: true,
    score: 0,
    streak: 0,
    bestStreak: 0,
    correctCount: 0,
    totalResponseMs: 0,
    lastGain: 0,
    lastMessage: profile.lastMessage,
    joinedAt: now + index + occupiedSeats,
  }));
}

export function getSessionId(role: "host" | "player", code?: string) {
  const key = `roomroast:${role}:${code ?? "global"}`;
  let id = sessionStorage.getItem(key);
  if (!id) {
    id = makeId(role);
    sessionStorage.setItem(key, id);
  }
  return id;
}

export function createRoom(settings: RoomSettings) {
  let code = makeRoomCode();
  while (getRoom(code)) code = makeRoomCode();
  const now = Date.now();
  const normalizedSettings = withRoomDefaults(settings);
  const room: GameRoom = {
    code,
    hostId: getSessionId("host", code),
    createdAt: now,
    updatedAt: now,
    settings: normalizedSettings,
    phase: "lobby",
    currentQuestion: 0,
    questionStartedAt: null,
    players: createBotPlayers(normalizedSettings),
    answers: {},
  };
  saveRoom(room);
  return room;
}

export function createDemoRoom(settings: RoomSettings) {
  const normalizedSettings = withRoomDefaults(settings);
  const room = createRoom({ ...normalizedSettings, botOption: 0 });
  const demoPlayers: Player[] = [
    {
      id: getSessionId("player", room.code),
      nickname: "You",
      avatarId: "blaze",
      ready: true,
      score: 0,
      streak: 0,
      bestStreak: 0,
      correctCount: 0,
      totalResponseMs: 0,
      lastGain: 0,
      lastMessage: "Host badge equipped.",
      joinedAt: Date.now(),
    },
    ...createBotPlayers(normalizedSettings, 1),
  ];
  return saveRoom({ ...room, demo: true, settings: normalizedSettings, players: demoPlayers });
}

/**
 * Creates the fixed landing-page demo without replacing an in-progress copy.
 * The landing tab owns the host session, so joining RR482 in the same tab is
 * immediately playable while other tabs still behave like normal players.
 */
export function ensureLandingDemoRoom() {
  try {
    const existing = getRoom(LANDING_DEMO_CODE);
    if (existing) return existing;

    const now = Date.now();
    const settings = withRoomDefaults({
      quizId: DEMO_QUIZZES[0]?.id ?? "general-knowledge",
      theme: DEFAULT_ROOM_THEME,
      timePerQuestion: 15,
      maxPlayers: 8,
      mode: "classic",
      roastIntensity: "mild",
      roastGuard: true,
      showCorrectAnswer: "after-all",
      allowLateJoin: true,
      botOption: 0,
    });
    const players: Player[] = BOT_PROFILES.slice(0, 3).map((profile, index) => ({
      id: `landing-demo-bot-${index + 1}`,
      nickname: profile.nickname,
      avatarId: profile.avatarId,
      bot: true,
      ready: true,
      score: 0,
      streak: 0,
      bestStreak: 0,
      correctCount: 0,
      totalResponseMs: 0,
      lastGain: 0,
      lastMessage: profile.lastMessage,
      joinedAt: now + index,
    }));
    const room: GameRoom = {
      code: LANDING_DEMO_CODE,
      demo: true,
      hostId: getSessionId("host", LANDING_DEMO_CODE),
      createdAt: now,
      updatedAt: now,
      settings,
      phase: "lobby",
      currentQuestion: 0,
      questionStartedAt: null,
      players,
      answers: {},
    };
    return saveRoom(room);
  } catch {
    // Storage can be unavailable in privacy modes. The join page will surface
    // its normal room-not-found state instead of crashing the landing page.
    return null;
  }
}

export function getRoom(code: string): GameRoom | null {
  if (typeof window === "undefined") return null;
  const room = safeParse<GameRoom | null>(localStorage.getItem(`${ROOM_PREFIX}${normalizeRoomCode(code)}`), null);
  return room ? { ...room, settings: withRoomDefaults(room.settings) } : null;
}

export function saveRoom(room: GameRoom) {
  const next = { ...room, updatedAt: Date.now() };
  localStorage.setItem(`${ROOM_PREFIX}${next.code}`, JSON.stringify(next));
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.postMessage({ type: "room", code: next.code });
    channel.close();
  }
  window.dispatchEvent(new CustomEvent("roomroast:room", { detail: next.code }));
  return next;
}

export function updateRoom(code: string, updater: (room: GameRoom) => GameRoom) {
  const room = getRoom(code);
  if (!room) return null;
  return saveRoom(updater(room));
}

export function joinRoom(code: string, player: Pick<Player, "id" | "nickname" | "avatarId">) {
  const validation = validateRoomCode(code);
  if (!validation.valid) return { error: "That room code does not look right." };
  const room = getRoom(validation.code);
  if (!room) return { error: "That room code is off roasting somewhere else." };
  const existing = room.players.find((item) => item.id === player.id);
  if (!existing && room.phase !== "lobby" && !room.settings.allowLateJoin) return { error: "That game has already started." };
  if (!existing && room.players.length >= room.settings.maxPlayers) return { error: "The room is packed tighter than a group project deadline." };
  if (room.players.some((item) => item.nickname.toLowerCase() === player.nickname.toLowerCase() && item.id !== player.id)) {
    return { error: "That nickname is already in the room." };
  }
  const fullPlayer: Player = existing ?? {
    ...player,
    ready: true,
    score: 0,
    streak: 0,
    bestStreak: 0,
    correctCount: 0,
    totalResponseMs: 0,
    lastGain: 0,
    lastMessage: "Ready to cook.",
    joinedAt: Date.now(),
  };
  const updated = saveRoom({ ...room, players: [...room.players.filter((item) => item.id !== player.id), fullPlayer] });
  return { room: updated, player: fullPlayer };
}

export function subscribeRoom(code: string, callback: (room: GameRoom | null) => void) {
  const normalized = normalizeRoomCode(code);
  const emit = () => callback(getRoom(normalized));
  const onStorage = (event: StorageEvent) => {
    if (event.key === `${ROOM_PREFIX}${normalized}`) emit();
  };
  const onLocal = (event: Event) => {
    if (normalizeRoomCode((event as CustomEvent<string>).detail ?? "") === normalized) emit();
  };
  const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL_NAME) : null;
  if (channel) channel.onmessage = (event) => {
    if (event.data?.type === "room" && normalizeRoomCode(String(event.data.code ?? "")) === normalized) emit();
  };
  // BroadcastChannel is the primary cross-tab transport. The storage event is
  // a fallback for browsers without it; listening to both duplicates updates.
  if (!channel) window.addEventListener("storage", onStorage);
  window.addEventListener("roomroast:room", onLocal);
  emit();
  return () => {
    if (!channel) window.removeEventListener("storage", onStorage);
    window.removeEventListener("roomroast:room", onLocal);
    channel?.close();
  };
}

const TRANSIENT_ROOM_EVENT = "roomroast:transient-room-event";

type TransientRoomEventEnvelope = {
  type: "transient-room-event";
  code: string;
  eventType: string;
  payload: unknown;
};

/**
 * Sends a non-persistent event over the room's existing same-browser channel.
 * This intentionally does not write to localStorage, so events are not replayed.
 */
export function broadcastTransientRoomEvent(code: string, eventType: string, payload: unknown) {
  const envelope: TransientRoomEventEnvelope = {
    type: "transient-room-event",
    code: normalizeRoomCode(code),
    eventType,
    payload,
  };
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.postMessage(envelope);
    channel.close();
  }
  window.dispatchEvent(new CustomEvent(TRANSIENT_ROOM_EVENT, { detail: envelope }));
}

export function subscribeTransientRoomEvent(
  code: string,
  eventType: string,
  callback: (payload: unknown) => void,
) {
  const normalized = normalizeRoomCode(code);
  const accept = (value: unknown) => {
    const envelope = value as Partial<TransientRoomEventEnvelope> | null;
    if (
      envelope?.type === "transient-room-event" &&
      normalizeRoomCode(String(envelope.code ?? "")) === normalized &&
      envelope.eventType === eventType
    ) callback(envelope.payload);
  };
  const onLocal = (event: Event) => accept((event as CustomEvent<TransientRoomEventEnvelope>).detail);
  const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL_NAME) : null;
  if (channel) channel.onmessage = (event) => accept(event.data);
  window.addEventListener(TRANSIENT_ROOM_EVENT, onLocal);
  return () => {
    window.removeEventListener(TRANSIENT_ROOM_EVENT, onLocal);
    channel?.close();
  };
}

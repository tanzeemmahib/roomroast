import {
  VOICE_MAX_PARTICIPANTS,
  VOICE_ICE_CONFIG_SCHEMA_VERSION,
  VOICE_SCHEMA_VERSION,
  VOICE_SESSION_STATUSES,
  VOICE_SIGNAL_KINDS,
  type VoiceIceCandidatePayload,
  type VoiceIceConfiguration,
  type VoiceIceServer,
  type VoiceParticipant,
  type VoiceSignal,
  type VoiceSignalKind,
  type VoiceSignalPayload,
  type VoiceSignalReceipt,
  type VoiceState,
} from "./contracts";
import { isRfc3339Timestamp } from "../runtime/timestamp";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;
const SIGNAL_KIND_SET = new Set<string>(VOICE_SIGNAL_KINDS);
const SESSION_STATUS_SET = new Set<string>(VOICE_SESSION_STATUSES);
const ROOM_STATUS_SET = new Set(["open", "in_progress", "completed", "closed"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]) {
  const actual = Object.keys(value);
  return actual.length === keys.length && actual.every((key) => keys.includes(key));
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function parseDescriptionPayload(value: unknown) {
  if (!isRecord(value) || !hasExactKeys(value, ["sdp"])) return null;
  if (typeof value.sdp !== "string" || value.sdp.length < 1 || value.sdp.length > 32_768) return null;
  return { sdp: value.sdp };
}

function parseIceCandidatePayload(value: unknown): VoiceIceCandidatePayload | null {
  if (!isRecord(value) || !hasExactKeys(value, [
    "candidate",
    "sdpMid",
    "sdpMLineIndex",
    "usernameFragment",
  ])) return null;
  if (
    typeof value.candidate !== "string" ||
    value.candidate.length > 4_096 ||
    (value.sdpMid !== null && (typeof value.sdpMid !== "string" || value.sdpMid.length > 128)) ||
    (
      value.sdpMLineIndex !== null &&
      (
        typeof value.sdpMLineIndex !== "number" ||
        !Number.isInteger(value.sdpMLineIndex) ||
        value.sdpMLineIndex < 0 ||
        value.sdpMLineIndex > 32
      )
    ) ||
    (
      value.usernameFragment !== null &&
      (typeof value.usernameFragment !== "string" || value.usernameFragment.length > 256)
    )
  ) return null;
  return {
    candidate: value.candidate,
    sdpMid: value.sdpMid,
    sdpMLineIndex: value.sdpMLineIndex,
    usernameFragment: value.usernameFragment,
  };
}

export function parseVoiceSignalPayload(kind: VoiceSignalKind, value: unknown): VoiceSignalPayload | null {
  if (kind === "offer" || kind === "answer") return parseDescriptionPayload(value);
  if (kind === "ice-candidate") return parseIceCandidatePayload(value);
  return isRecord(value) && Object.keys(value).length === 0 ? {} : null;
}

export function parseVoiceSignal(value: unknown): VoiceSignal | null {
  if (!isRecord(value) || !hasExactKeys(value, [
    "id",
    "schemaVersion",
    "roomId",
    "senderSessionId",
    "recipientSessionId",
    "kind",
    "payload",
    "serverSequence",
    "correlationId",
    "createdAt",
    "expiresAt",
  ])) return null;
  if (
    !isUuid(value.id) ||
    value.schemaVersion !== VOICE_SCHEMA_VERSION ||
    !isUuid(value.roomId) ||
    !isUuid(value.senderSessionId) ||
    !isUuid(value.recipientSessionId) ||
    typeof value.kind !== "string" ||
    !SIGNAL_KIND_SET.has(value.kind) ||
    typeof value.serverSequence !== "number" ||
    !Number.isSafeInteger(value.serverSequence) ||
    value.serverSequence < 1 ||
    !isUuid(value.correlationId) ||
    !isRfc3339Timestamp(value.createdAt) ||
    !isRfc3339Timestamp(value.expiresAt) ||
    Date.parse(value.expiresAt) <= Date.parse(value.createdAt)
  ) return null;
  const kind = value.kind as VoiceSignalKind;
  const payload = parseVoiceSignalPayload(kind, value.payload);
  if (!payload) return null;
  return { ...value, kind, payload } as VoiceSignal;
}

export function parseVoiceSignalList(value: unknown): VoiceSignal[] | null {
  if (!Array.isArray(value) || value.length > 128) return null;
  const signals = value.map(parseVoiceSignal);
  if (signals.some((signal) => signal === null)) return null;
  const ids = signals.map((signal) => signal!.id);
  if (new Set(ids).size !== ids.length) return null;
  return signals as VoiceSignal[];
}

function parseParticipant(value: unknown): VoiceParticipant | null {
  if (!isRecord(value) || !hasExactKeys(value, [
    "playerId",
    "voiceSessionId",
    "nickname",
    "avatarId",
    "status",
    "hostMuted",
    "isHost",
    "isSelf",
  ])) return null;
  if (
    !isUuid(value.playerId) ||
    !isUuid(value.voiceSessionId) ||
    typeof value.nickname !== "string" ||
    value.nickname.trim().length < 2 ||
    value.nickname.trim().length > 18 ||
    typeof value.avatarId !== "string" ||
    value.avatarId.length > 40 ||
    typeof value.status !== "string" ||
    !SESSION_STATUS_SET.has(value.status) ||
    typeof value.hostMuted !== "boolean" ||
    typeof value.isHost !== "boolean" ||
    typeof value.isSelf !== "boolean"
  ) return null;
  return value as VoiceParticipant;
}

export function parseVoiceState(value: unknown): VoiceState | null {
  if (!isRecord(value) || !hasExactKeys(value, [
    "roomCode",
    "enabled",
    "roomStatus",
    "currentPlayerId",
    "isHost",
    "restricted",
    "maxParticipants",
    "serverNow",
    "session",
    "participants",
  ])) return null;
  if (
    typeof value.roomCode !== "string" ||
    !ROOM_CODE_PATTERN.test(value.roomCode) ||
    typeof value.enabled !== "boolean" ||
    typeof value.roomStatus !== "string" ||
    !ROOM_STATUS_SET.has(value.roomStatus) ||
    !isUuid(value.currentPlayerId) ||
    typeof value.isHost !== "boolean" ||
    typeof value.restricted !== "boolean" ||
    value.maxParticipants !== VOICE_MAX_PARTICIPANTS ||
    !isRfc3339Timestamp(value.serverNow) ||
    !Array.isArray(value.participants) ||
    value.participants.length > VOICE_MAX_PARTICIPANTS
  ) return null;

  const participants = value.participants.map(parseParticipant);
  if (participants.some((participant) => participant === null)) return null;
  const sessionIds = participants.map((participant) => participant!.voiceSessionId);
  const playerIds = participants.map((participant) => participant!.playerId);
  if (new Set(sessionIds).size !== sessionIds.length || new Set(playerIds).size !== playerIds.length) return null;

  if (value.session !== null) {
    if (!isRecord(value.session) || !hasExactKeys(value.session, ["id", "status", "expiresAt"])) return null;
    if (
      !isUuid(value.session.id) ||
      typeof value.session.status !== "string" ||
      !SESSION_STATUS_SET.has(value.session.status) ||
      !isRfc3339Timestamp(value.session.expiresAt)
    ) return null;
    const self = participants.find((participant) => participant?.isSelf);
    if (!self || self.voiceSessionId !== value.session.id || self.playerId !== value.currentPlayerId) return null;
  } else if (participants.some((participant) => participant?.isSelf)) {
    return null;
  }

  if (participants.filter((participant) => participant?.isHost).length > 1) return null;
  return value as VoiceState;
}

export function parseVoiceSignalReceipt(value: unknown): VoiceSignalReceipt | null {
  if (!isRecord(value) || !hasExactKeys(value, [
    "accepted",
    "duplicate",
    "messageId",
    "serverSequence",
  ])) return null;
  if (
    typeof value.accepted !== "boolean" ||
    typeof value.duplicate !== "boolean" ||
    !isUuid(value.messageId) ||
    typeof value.serverSequence !== "number" ||
    !Number.isSafeInteger(value.serverSequence) ||
    value.serverSequence < 1 ||
    (value.accepted && value.duplicate)
  ) return null;
  return value as VoiceSignalReceipt;
}

export function parseVoiceSignalRow(value: unknown): VoiceSignal | null {
  if (!isRecord(value)) return null;
  return parseVoiceSignal({
    id: value.id,
    schemaVersion: value.schema_version,
    roomId: value.room_id,
    senderSessionId: value.sender_session_id,
    recipientSessionId: value.recipient_session_id,
    kind: value.kind,
    payload: value.payload,
    serverSequence: value.server_sequence,
    correlationId: value.correlation_id,
    createdAt: value.created_at,
    expiresAt: value.expires_at,
  });
}

function parseIceServer(value: unknown): VoiceIceServer | null {
  if (!isRecord(value)) return null;
  const keys = Object.keys(value);
  const hasCredentials = keys.includes("username") || keys.includes("credential");
  if (
    !hasExactKeys(
      value,
      hasCredentials ? ["urls", "username", "credential"] : ["urls"],
    ) ||
    !Array.isArray(value.urls) ||
    value.urls.length < 1 ||
    value.urls.length > 8 ||
    value.urls.some(
      (url) =>
        typeof url !== "string" ||
        url.length > 512 ||
        !/^(?:stun|stuns|turn|turns):/i.test(url),
    )
  ) {
    return null;
  }
  if (hasCredentials) {
    if (
      typeof value.username !== "string" ||
      value.username.length < 1 ||
      value.username.length > 256 ||
      typeof value.credential !== "string" ||
      value.credential.length < 1 ||
      value.credential.length > 512 ||
      value.urls.some((url) => !/^turns?:/i.test(url))
    ) {
      return null;
    }
    return {
      urls: value.urls as string[],
      username: value.username,
      credential: value.credential,
    };
  }
  if (value.urls.some((url) => !/^stuns?:/i.test(url))) return null;
  return { urls: value.urls as string[] };
}

export function parseVoiceIceConfiguration(
  value: unknown,
): VoiceIceConfiguration | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, [
      "schemaVersion",
      "expiresAt",
      "turnConfigured",
      "iceServers",
    ]) ||
    value.schemaVersion !== VOICE_ICE_CONFIG_SCHEMA_VERSION ||
    !isRfc3339Timestamp(value.expiresAt) ||
    typeof value.turnConfigured !== "boolean" ||
    !Array.isArray(value.iceServers) ||
    value.iceServers.length < 1 ||
    value.iceServers.length > 2
  ) {
    return null;
  }
  const iceServers = value.iceServers.map(parseIceServer);
  if (iceServers.some((server) => server === null)) return null;
  const hasTurn = iceServers.some((server) =>
    server!.urls.some((url) => /^turns?:/i.test(url)),
  );
  if (hasTurn !== value.turnConfigured) return null;
  return {
    schemaVersion: VOICE_ICE_CONFIG_SCHEMA_VERSION,
    expiresAt: value.expiresAt,
    turnConfigured: value.turnConfigured,
    iceServers: iceServers as VoiceIceServer[],
  };
}

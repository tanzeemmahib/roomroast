import { createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

import {
  authenticateServerRequest,
  type VerifiedServerRequest,
} from "../auth/server-request-auth";
import { isValidSupabaseConfig } from "../supabase-config";
import {
  VOICE_ICE_CONFIG_SCHEMA_VERSION,
  type VoiceIceConfiguration,
  type VoiceIceServer,
} from "./contracts";
import { parseVoiceState } from "./validation";

const REQUEST_BODY_LIMIT_BYTES = 2_048;
const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STUN_URL_PATTERN =
  /^stuns?:[a-z0-9.-]+(?::[1-9][0-9]{0,4})?$/i;
const TURN_URL_PATTERN =
  /^turns?:[a-z0-9.-]+(?::[1-9][0-9]{0,4})?(?:\?transport=(?:udp|tcp))?$/i;
const DEFAULT_STUN_URLS = [
  "stun:stun.cloudflare.com:3478",
  "stun:stun.l.google.com:19302",
] as const;

export type VoiceIceEnvironment = {
  NODE_ENV?: string;
  NEXT_PUBLIC_SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
  VOICE_STUN_URLS?: string;
  VOICE_TURN_URLS?: string;
  VOICE_TURN_SHARED_SECRET?: string;
  VOICE_TURN_CREDENTIAL_TTL_SECONDS?: string;
};

type VoiceIceRequest = {
  roomCode: string;
  voiceSessionId: string;
};

type VoiceIceHandlerDependencies = {
  authenticateRequest?: (
    request: Request,
  ) => Promise<VerifiedServerRequest | null>;
  verifyVoiceSession?: (
    authentication: VerifiedServerRequest,
    input: VoiceIceRequest,
    environment: VoiceIceEnvironment,
  ) => Promise<boolean>;
  environment?: VoiceIceEnvironment;
  now?: () => number;
};

function safeJson(
  status: number,
  code: string,
  message: string,
): Response {
  return Response.json(
    { ok: false, error: { code, message } },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/json; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}

function parseCsvUrls(
  configured: string | undefined,
  pattern: RegExp,
  fallback: readonly string[] = [],
): string[] | null {
  const values = configured
    ? configured.split(",").map((value) => value.trim()).filter(Boolean)
    : [...fallback];
  if (
    values.length < 1 ||
    values.length > 8 ||
    values.some((value) => value.length > 512 || !pattern.test(value))
  ) {
    return null;
  }
  return [...new Set(values)];
}

function credentialTtlSeconds(value: string | undefined) {
  if (!value) return 300;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 60 && parsed <= 600
    ? parsed
    : null;
}

function buildIceConfiguration(
  authentication: VerifiedServerRequest,
  voiceSessionId: string,
  environment: VoiceIceEnvironment,
  nowMs: number,
): VoiceIceConfiguration | null {
  const stunUrls = parseCsvUrls(
    environment.VOICE_STUN_URLS,
    STUN_URL_PATTERN,
    DEFAULT_STUN_URLS,
  );
  const ttlSeconds = credentialTtlSeconds(
    environment.VOICE_TURN_CREDENTIAL_TTL_SECONDS,
  );
  if (!stunUrls || ttlSeconds === null) return null;

  const turnConfigured =
    Boolean(environment.VOICE_TURN_URLS) ||
    Boolean(environment.VOICE_TURN_SHARED_SECRET);
  if (turnConfigured) {
    const turnUrls = parseCsvUrls(
      environment.VOICE_TURN_URLS,
      TURN_URL_PATTERN,
    );
    const sharedSecret = environment.VOICE_TURN_SHARED_SECRET;
    if (!turnUrls || !sharedSecret || sharedSecret.length < 32) return null;

    const expiresAtSeconds = Math.floor(nowMs / 1_000) + ttlSeconds;
    const opaqueIdentity = createHmac("sha256", sharedSecret)
      .update(`${authentication.userId}:${voiceSessionId}`)
      .digest("base64url")
      .slice(0, 24);
    const username = `${expiresAtSeconds}:${opaqueIdentity}`;
    const credential = createHmac("sha1", sharedSecret)
      .update(username)
      .digest("base64");
    const iceServers: VoiceIceServer[] = [
      { urls: stunUrls },
      { urls: turnUrls, username, credential },
    ];
    return {
      schemaVersion: VOICE_ICE_CONFIG_SCHEMA_VERSION,
      expiresAt: new Date(expiresAtSeconds * 1_000).toISOString(),
      turnConfigured: true,
      iceServers,
    };
  }

  if (environment.NODE_ENV === "production") return null;
  return {
    schemaVersion: VOICE_ICE_CONFIG_SCHEMA_VERSION,
    expiresAt: new Date(nowMs + ttlSeconds * 1_000).toISOString(),
    turnConfigured: false,
    iceServers: [{ urls: stunUrls }],
  };
}

function parseVoiceIceRequest(text: string): VoiceIceRequest | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (
    Object.keys(record).length !== 2 ||
    !Object.hasOwn(record, "roomCode") ||
    !Object.hasOwn(record, "voiceSessionId") ||
    typeof record.roomCode !== "string" ||
    typeof record.voiceSessionId !== "string"
  ) {
    return null;
  }
  const roomCode = record.roomCode.toUpperCase().replace(/[\s-]+/g, "");
  if (
    !ROOM_CODE_PATTERN.test(roomCode) ||
    !UUID_PATTERN.test(record.voiceSessionId)
  ) {
    return null;
  }
  return { roomCode, voiceSessionId: record.voiceSessionId };
}

async function verifyVoiceSessionWithSupabase(
  authentication: VerifiedServerRequest,
  input: VoiceIceRequest,
  environment: VoiceIceEnvironment,
) {
  const url = environment.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    environment.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    environment.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!isValidSupabaseConfig(url, key)) return false;

  const client = createClient(url!, key!, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: { Authorization: `Bearer ${authentication.accessToken}` },
    },
  });
  const { data, error } = await client.rpc("roomroast_get_voice_state", {
    p_room_code: input.roomCode,
  });
  if (error) return false;
  const state = parseVoiceState(data);
  return Boolean(
    state?.enabled &&
    !state.restricted &&
    state.session?.id === input.voiceSessionId,
  );
}

export async function handleVoiceIceConfigRequest(
  request: Request,
  dependencies: VoiceIceHandlerDependencies = {},
) {
  const authenticate = dependencies.authenticateRequest ??
    authenticateServerRequest;
  const authentication = await authenticate(request).catch(() => null);
  if (!authentication) {
    return safeJson(401, "VOICE_UNAUTHORIZED", "Sign in to use voice.");
  }

  const declaredLength = Number(request.headers.get("content-length"));
  if (
    Number.isFinite(declaredLength) &&
    declaredLength > REQUEST_BODY_LIMIT_BYTES
  ) {
    return safeJson(413, "VOICE_REQUEST_TOO_LARGE", "The voice request is too large.");
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return safeJson(400, "VOICE_INVALID_REQUEST", "The voice request is invalid.");
  }
  if (
    new TextEncoder().encode(text).byteLength > REQUEST_BODY_LIMIT_BYTES
  ) {
    return safeJson(413, "VOICE_REQUEST_TOO_LARGE", "The voice request is too large.");
  }
  const input = parseVoiceIceRequest(text);
  if (!input) {
    return safeJson(400, "VOICE_INVALID_REQUEST", "The voice request is invalid.");
  }

  const environment = dependencies.environment ?? {
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    VOICE_STUN_URLS: process.env.VOICE_STUN_URLS,
    VOICE_TURN_URLS: process.env.VOICE_TURN_URLS,
    VOICE_TURN_SHARED_SECRET: process.env.VOICE_TURN_SHARED_SECRET,
    VOICE_TURN_CREDENTIAL_TTL_SECONDS:
      process.env.VOICE_TURN_CREDENTIAL_TTL_SECONDS,
  };
  const verifySession = dependencies.verifyVoiceSession ??
    verifyVoiceSessionWithSupabase;
  const authorized = await verifySession(
    authentication,
    input,
    environment,
  ).catch(() => false);
  if (!authorized) {
    return safeJson(
      403,
      "VOICE_SESSION_FORBIDDEN",
      "The active voice session could not be verified.",
    );
  }

  const configuration = buildIceConfiguration(
    authentication,
    input.voiceSessionId,
    environment,
    dependencies.now?.() ?? Date.now(),
  );
  if (!configuration) {
    return safeJson(
      503,
      "VOICE_CONFIGURATION_UNAVAILABLE",
      "Voice relay configuration is unavailable.",
    );
  }

  return Response.json(configuration, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

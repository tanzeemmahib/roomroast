import { createClient, type Session, type SupabaseClient, type User } from "@supabase/supabase-js";
import { isValidSupabaseConfig } from "../supabase-config";

export const MULTIPLAYER_AUTH_STORAGE_KEY = "roomroast:multiplayer-auth:v1";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabasePublicKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let multiplayerClient: SupabaseClient | null = null;

export type MultiplayerGuestSessionErrorCode =
  | "configuration_missing"
  | "captcha_required"
  | "anonymous_sign_ins_disabled"
  | "session_restore_failed"
  | "anonymous_sign_in_failed";

export type MultiplayerGuestSessionResult =
  | { ok: true; session: Session; user: User; restored: boolean }
  | {
      ok: false;
      error: {
        code: MultiplayerGuestSessionErrorCode;
        message: string;
      };
    };

export type EnsureMultiplayerGuestSessionOptions = {
  captchaToken?: string;
};

/** Matches the default storage key used by the untouched main Supabase client. */
export function defaultSupabaseAuthStorageKey(projectUrl: string) {
  try {
    return `sb-${new URL(projectUrl).hostname.split(".")[0]}-auth-token`;
  } catch {
    return null;
  }
}

/** Lazy by design: importing this module performs no client creation or sign-in. */
export function getMultiplayerSupabaseClient(): SupabaseClient | null {
  if (!isValidSupabaseConfig(supabaseUrl, supabasePublicKey)) return null;
  if (!multiplayerClient) {
    multiplayerClient = createClient(supabaseUrl!, supabasePublicKey!, {
      auth: {
        storageKey: MULTIPLAYER_AUTH_STORAGE_KEY,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
  }
  return multiplayerClient;
}

export function isMultiplayerSupabaseClientInitialized() {
  return multiplayerClient !== null;
}

/**
 * Restores the isolated guest session before considering a new anonymous sign-in.
 * This function is intentionally not called by any page during Checkpoint 1.
 */
export async function ensureMultiplayerGuestSession({
  captchaToken,
}: EnsureMultiplayerGuestSessionOptions = {}): Promise<MultiplayerGuestSessionResult> {
  const client = getMultiplayerSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: { code: "configuration_missing", message: "Supabase multiplayer is not configured." },
    };
  }

  const { data: existing, error: restoreError } = await client.auth.getSession();
  if (restoreError) {
    return {
      ok: false,
      error: { code: "session_restore_failed", message: "The multiplayer session could not be restored." },
    };
  }
  if (existing.session?.user) {
    return { ok: true, session: existing.session, user: existing.session.user, restored: true };
  }

  if (!captchaToken) {
    return {
      ok: false,
      error: { code: "captcha_required", message: "Complete CAPTCHA verification before joining multiplayer." },
    };
  }

  const { data, error } = await client.auth.signInAnonymously({ options: { captchaToken } });
  if (error || !data.session || !data.user) {
    if (error?.code === "anonymous_provider_disabled") {
      return {
        ok: false,
        error: { code: "anonymous_sign_ins_disabled", message: "Anonymous multiplayer sign-ins are disabled." },
      };
    }
    if (error?.code === "captcha_failed") {
      return {
        ok: false,
        error: { code: "captcha_required", message: "CAPTCHA verification is required or expired." },
      };
    }
    return {
      ok: false,
      error: { code: "anonymous_sign_in_failed", message: "The multiplayer guest session could not be created." },
    };
  }

  return { ok: true, session: data.session, user: data.user, restored: false };
}


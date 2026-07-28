import { createClient } from "@supabase/supabase-js";
import { isValidSupabaseConfig } from "../supabase-config";

export type ServerAuthEnvironment = {
  NEXT_PUBLIC_SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
};

export type VerifiedServerRequest = {
  userId: string;
  accessToken: string;
};

export type ServerRequestAuthDependencies = {
  env?: ServerAuthEnvironment;
  verifyAccessToken?: (accessToken: string) => Promise<string | null>;
};

const bearerTokenPattern = /^Bearer ([A-Za-z0-9._~-]{20,8192})$/i;

export function bearerAccessToken(request: Request) {
  return request.headers.get("Authorization")?.match(bearerTokenPattern)?.[1] ?? null;
}

async function verifyWithSupabase(
  accessToken: string,
  environment: ServerAuthEnvironment,
) {
  const url = environment.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    environment.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    environment.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!isValidSupabaseConfig(url, key)) return null;

  const client = createClient(url!, key!, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const { data, error } = await client.auth.getUser(accessToken);
  return error ? null : data.user?.id ?? null;
}

export async function authenticateServerRequest(
  request: Request,
  dependencies: ServerRequestAuthDependencies = {},
): Promise<VerifiedServerRequest | null> {
  const accessToken = bearerAccessToken(request);
  if (!accessToken) return null;
  try {
    const environment = dependencies.env ?? {
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    };
    const userId = await (dependencies.verifyAccessToken
      ? dependencies.verifyAccessToken(accessToken)
      : verifyWithSupabase(accessToken, environment));
    return userId ? { userId, accessToken } : null;
  } catch {
    return null;
  }
}

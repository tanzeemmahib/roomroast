import { createClient } from "@supabase/supabase-js";
import { isValidSupabaseConfig } from "../supabase-config";

type AuthEnvironment = {
  NEXT_PUBLIC_SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
};

type RequestAuthDependencies = {
  env?: AuthEnvironment;
  verifyAccessToken?: (accessToken: string) => Promise<string | null>;
};

const bearerTokenPattern = /^Bearer ([A-Za-z0-9._~-]{20,8192})$/i;

export function bearerAccessToken(request: Request) {
  return request.headers.get("Authorization")?.match(bearerTokenPattern)?.[1] ?? null;
}

async function verifyWithSupabase(accessToken: string, env: AuthEnvironment) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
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

export async function authenticateAIQuizRequest(
  request: Request,
  dependencies: RequestAuthDependencies = {},
) {
  const accessToken = bearerAccessToken(request);
  if (!accessToken) return null;
  try {
    const env = dependencies.env ?? {
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    };
    return await (dependencies.verifyAccessToken
      ? dependencies.verifyAccessToken(accessToken)
      : verifyWithSupabase(accessToken, env));
  } catch {
    return null;
  }
}

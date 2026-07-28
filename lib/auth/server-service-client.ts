import { createClient } from "@supabase/supabase-js";

import { isSupabaseProjectUrl } from "../supabase-config";

export type SupabaseServiceEnvironment = {
  NEXT_PUBLIC_SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  NODE_ENV?: string;
};

function isServerCredential(value: string | undefined) {
  if (!value || value.length > 4096) return false;
  return (
    /^sb_secret_[A-Za-z0-9_-]{20,}$/.test(value) ||
    (
      value.length > 80 &&
      /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)
    )
  );
}

export function createSupabaseServiceRoleClient(
  environment: SupabaseServiceEnvironment = process.env,
) {
  const url = environment.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = environment.SUPABASE_SERVICE_ROLE_KEY;
  if (
    !isSupabaseProjectUrl(url, environment.NODE_ENV) ||
    !isServerCredential(serviceRoleKey)
  ) return null;
  return createClient(url!, serviceRoleKey!, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

const SUPABASE_PROJECT_URL = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i;
const SUPABASE_PUBLISHABLE_KEY = /^sb_publishable_[A-Za-z0-9_-]{20,}$/;
const LEGACY_ANON_JWT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const LOCAL_SUPABASE_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

function isLocalSupabaseUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "http:" &&
      LOCAL_SUPABASE_HOSTS.has(url.hostname) &&
      Boolean(url.port) &&
      url.username === "" &&
      url.password === "" &&
      (url.pathname === "" || url.pathname === "/") &&
      url.search === "" &&
      url.hash === ""
    );
  } catch {
    return false;
  }
}

export function isSupabaseProjectUrl(
  value: string | undefined,
  environment: string | undefined = process.env.NODE_ENV,
) {
  if (!value) return false;
  if (SUPABASE_PROJECT_URL.test(value)) return true;
  return (environment === "development" || environment === "test") && isLocalSupabaseUrl(value);
}

export function isSupabasePublicKey(value: string | undefined) {
  if (!value) return false;
  return SUPABASE_PUBLISHABLE_KEY.test(value) || (value.length > 80 && LEGACY_ANON_JWT.test(value));
}

export function isValidSupabaseConfig(
  url: string | undefined,
  publicKey: string | undefined,
  environment: string | undefined = process.env.NODE_ENV,
) {
  return isSupabaseProjectUrl(url, environment) && isSupabasePublicKey(publicKey);
}

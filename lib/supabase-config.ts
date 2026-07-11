const SUPABASE_PROJECT_URL = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i;
const SUPABASE_PUBLISHABLE_KEY = /^sb_publishable_[A-Za-z0-9_-]{20,}$/;
const LEGACY_ANON_JWT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

export function isSupabaseProjectUrl(value: string | undefined) {
  return Boolean(value && SUPABASE_PROJECT_URL.test(value));
}

export function isSupabasePublicKey(value: string | undefined) {
  if (!value) return false;
  return SUPABASE_PUBLISHABLE_KEY.test(value) || (value.length > 80 && LEGACY_ANON_JWT.test(value));
}

export function isValidSupabaseConfig(url: string | undefined, publicKey: string | undefined) {
  return isSupabaseProjectUrl(url) && isSupabasePublicKey(publicKey);
}

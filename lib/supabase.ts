import { createClient } from "@supabase/supabase-js";
import { isValidSupabaseConfig } from "@/lib/supabase-config";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabasePublicKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = isValidSupabaseConfig(supabaseUrl, supabasePublicKey);

export const supabase = isSupabaseConfigured ? createClient(supabaseUrl!, supabasePublicKey!) : null;

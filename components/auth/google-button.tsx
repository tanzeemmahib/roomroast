"use client";

import { useState } from "react";
import { friendlyAuthError, getAuthRedirectUrl } from "@/lib/auth";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { Icons } from "@/components/ui/icons";
import styles from "./auth.module.css";

function GoogleMark() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.8 3-4.3 3-7.3Z" />
      <path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.5L15.4 17c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22Z" />
      <path fill="#FBBC05" d="M6.4 13.9A6 6 0 0 1 6.1 12c0-.7.1-1.3.3-1.9V7.5H3.1A10 10 0 0 0 2 12c0 1.6.4 3.1 1.1 4.5l3.3-2.6Z" />
      <path fill="#EA4335" d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.8A9.7 9.7 0 0 0 12 2a10 10 0 0 0-8.9 5.5l3.3 2.6A6 6 0 0 1 12 6Z" />
    </svg>
  );
}

export function GoogleButton({ next = "/dashboard" }: { next?: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleGoogle() {
    if (!isSupabaseConfigured || !supabase) {
      setError("Google sign-in needs real Supabase OAuth configuration.");
      return;
    }
    setLoading(true);
    setError("");
    const { error: authError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: getAuthRedirectUrl(`/auth/callback?next=${encodeURIComponent(next)}`) },
    });
    if (authError) {
      setError(friendlyAuthError(authError));
      setLoading(false);
    }
  }

  return (
    <>
      <button className={styles.googleButton} type="button" onClick={handleGoogle} disabled={loading || !isSupabaseConfigured} aria-busy={loading}>
        {loading ? <Icons.Loader className={styles.spinner} size={19} /> : <GoogleMark />}
        <span>{loading ? "Opening Google..." : "Continue with Google"}</span>
      </button>
      {error && (
        <p className={styles.inlineError} role="alert">
          <Icons.AlertCircle size={16} />
          {error}
        </p>
      )}
    </>
  );
}

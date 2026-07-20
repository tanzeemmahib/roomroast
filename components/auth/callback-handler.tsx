"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { EmailOtpType } from "@supabase/supabase-js";
import { Icons } from "@/components/ui/icons";
import { friendlyAuthError, safeRedirectPath } from "@/lib/auth";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import styles from "./auth.module.css";

const otpTypes = new Set(["signup", "invite", "magiclink", "recovery", "email_change", "email"]);

export function CallbackHandler({ next }: { next?: string }) {
  const router = useRouter();
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function completeAuth() {
      if (!isSupabaseConfigured || !supabase) {
        if (active) setError("Email verification is disabled in local demo auth.");
        return;
      }
      const params = new URLSearchParams(window.location.search);
      const providerError = params.get("error_description");
      if (providerError) return active && setError(friendlyAuthError(new Error(providerError)));
      const code = params.get("code");
      const tokenHash = params.get("token_hash");
      const type = params.get("type");
      let authError = null;
      if (code) ({ error: authError } = await supabase.auth.exchangeCodeForSession(code));
      else if (tokenHash && type && otpTypes.has(type)) ({ error: authError } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as EmailOtpType }));
      const { data } = await supabase.auth.getSession();
      if (authError && !data.session) return active && setError(friendlyAuthError(authError));
      if (!data.session) return active && setError("We could not finish that secure sign-in. The link may have expired.");
      router.replace(safeRedirectPath(next ?? params.get("next")));
      router.refresh();
    }
    completeAuth();
    return () => { active = false; };
  }, [next, router]);

  return (
    <div className={styles.state} role={error ? "alert" : "status"}>
      {error ? (
        <>
          <span className={`${styles.stateIcon} ${styles.stateIconError}`}><Icons.AlertCircle size={32} /></span>
          <h2>We could not complete sign-in.</h2>
          <p>{error}</p>
          <Link className={`${styles.buttonLink} ${styles.primaryButton}`} href="/auth/login"><span>Back to sign in</span><Icons.ArrowRight size={18} /></Link>
        </>
      ) : (
        <>
          <span className={styles.stateIcon}><Icons.Flame size={32} /></span>
          <h2>Finishing sign-in...</h2>
          <p>Securing your session and opening your dashboard.</p>
          <div className={styles.loadingLine}><i /></div>
        </>
      )}
    </div>
  );
}

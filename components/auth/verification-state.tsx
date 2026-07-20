"use client";

import Link from "next/link";
import { useState } from "react";
import { GlowButton } from "@/components/ui/glow-button";
import { Icons } from "@/components/ui/icons";
import { friendlyAuthError, getAuthRedirectUrl } from "@/lib/auth";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import styles from "./auth.module.css";

export function VerificationState({ email }: { email?: string }) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function resend() {
    if (!email) return;
    if (!isSupabaseConfigured || !supabase) {
      setError("Email verification requires backend authentication. Local demo accounts skip verification.");
      return;
    }
    setLoading(true);
    setMessage("");
    setError("");
    const { error: resendError } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: getAuthRedirectUrl("/auth/callback?next=/account") } });
    if (resendError) setError(friendlyAuthError(resendError));
    else setMessage("A fresh link is on the way. Check your inbox and spam folder.");
    setLoading(false);
  }

  return (
    <div className={styles.state}>
      <div className={styles.stateIcon} aria-hidden="true"><Icons.Mail size={34} /></div>
      <div><h2>Verify your email to unlock your account.</h2><p>We sent a verification link{email ? <> to <strong>{email}</strong></> : " to your inbox"}. Open it to finish signing up.</p></div>
      <div className={styles.stateTips}><span><Icons.Check size={15} />Secure link</span><span><Icons.Clock size={15} />Check it soon</span></div>
      {message && <div className={`${styles.notice} ${styles.noticeSuccess}`} role="status"><Icons.Check size={17} />{message}</div>}
      {error && <div className={`${styles.notice} ${styles.noticeError}`} role="alert"><Icons.AlertCircle size={17} />{error}</div>}
      <GlowButton className={styles.secondaryButton} type="button" variant="secondary" loading={loading} loadingLabel="Sending a fresh link..." onClick={resend} disabled={!email} icon={<Icons.RotateCcw size={18} />}>Resend email</GlowButton>
      <Link className={styles.textLink} href="/auth/login"><Icons.ArrowLeft size={16} />Back to sign in</Link>
    </div>
  );
}

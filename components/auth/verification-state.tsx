"use client";

import Link from "next/link";
import { useState } from "react";
import { GlowButton } from "@/components/ui/glow-button";
import { Icons } from "@/components/ui/icons";
import { friendlyAuthError, getAuthRedirectUrl } from "@/lib/auth";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export function VerificationState({ email }: { email?: string }) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function resend() {
    if (!email) return;
    if (!isSupabaseConfigured || !supabase) {
      setError("Email verification needs real backend auth. Local demo auth skips verification.");
      return;
    }
    setLoading(true);
    setMessage("");
    setError("");
    const { error: resendError } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: getAuthRedirectUrl("/auth/callback?next=/account") } });
    if (resendError) setError(friendlyAuthError(resendError));
    else setMessage("Fresh link sent. Check your inbox—and maybe the spam dungeon.");
    setLoading(false);
  }

  return (
    <div className="verification-state">
      <div className="verification-icon" aria-hidden="true"><Icons.Mail size={34} /><span><Icons.Flame size={18} /></span><i /><b /></div>
      <div className="verification-copy"><h2>Verify your email to unlock the room.</h2><p>We sent a verification link{email ? <> to <strong>{email}</strong></> : " to your inbox"}. Tap it and your seat in the arena is ready.</p></div>
      <div className="verification-tips"><span><Icons.Check size={15} /> Link is secure</span><span><Icons.Clock size={15} /> Check it soon</span></div>
      {message && <div className="auth-notice success" role="status"><Icons.Check size={17} />{message}</div>}
      {error && <div className="auth-notice error" role="alert"><Icons.AlertCircle size={17} />{error}</div>}
      <GlowButton type="button" variant="secondary" loading={loading} loadingLabel="Sending a fresh link…" onClick={resend} disabled={!email} icon={<Icons.RotateCcw size={18} />}>Resend email</GlowButton>
      <Link className="auth-text-link" href="/auth/login"><Icons.ArrowLeft size={16} /> Back to login</Link>
    </div>
  );
}

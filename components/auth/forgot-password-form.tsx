"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { GlowButton } from "@/components/ui/glow-button";
import { GlowInput } from "@/components/ui/glow-input";
import { Icons } from "@/components/ui/icons";
import { friendlyAuthError, getAuthRedirectUrl } from "@/lib/auth";
import { isValidEmail } from "@/lib/demo-auth";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!isValidEmail(email)) return setError("Add the email connected to your RoomRoast account.");
    if (!isSupabaseConfigured || !supabase) {
      setError("Password reset needs real backend auth. For this local demo, create a new demo account or sign in with your saved password.");
      return;
    }
    setLoading(true);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: getAuthRedirectUrl("/auth/reset-password") });
    if (resetError) setError(friendlyAuthError(resetError));
    else setSent(true);
    setLoading(false);
  }

  if (sent) return <div className="verification-state compact"><div className="verification-icon" aria-hidden="true"><Icons.Send size={34} /><span><Icons.Flame size={18} /></span><i /><b /></div><div className="verification-copy"><h2>Password reset link sent.</h2><p>Check <strong>{email}</strong>. Your comeback link is on the way.</p></div><button className="auth-text-link centered" type="button" onClick={() => setSent(false)}><Icons.RotateCcw size={16} /> Send to a different email</button><Link className="auth-text-link" href="/auth/login"><Icons.ArrowLeft size={16} /> Back to login</Link></div>;

  return <form className="auth-form-stack" onSubmit={handleSubmit} noValidate><GlowInput label="Account email" type="email" inputMode="email" autoComplete="email" placeholder="you@school.com" value={email} onChange={(event) => setEmail(event.target.value)} icon={<Icons.Mail size={19} />} required />{error && <div className="auth-notice error" role="alert"><Icons.AlertCircle size={17} />{error}</div>}<GlowButton type="submit" loading={loading} loadingLabel="Sending your comeback link…" icon={<Icons.Send size={18} />}>Send reset link</GlowButton><Link className="auth-text-link" href="/auth/login"><Icons.ArrowLeft size={16} /> I remembered it</Link></form>;
}

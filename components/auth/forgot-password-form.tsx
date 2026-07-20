"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { GlowButton } from "@/components/ui/glow-button";
import { GlowInput } from "@/components/ui/glow-input";
import { Icons } from "@/components/ui/icons";
import { friendlyAuthError, getAuthRedirectUrl } from "@/lib/auth";
import { isValidEmail } from "@/lib/demo-auth";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import styles from "./auth.module.css";

export function ForgotPasswordForm() {
  const emailRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [fieldError, setFieldError] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!isValidEmail(email)) {
      setFieldError("Enter the email address connected to your account.");
      emailRef.current?.focus();
      return;
    }
    if (!isSupabaseConfigured || !supabase) {
      setError("Password reset requires backend authentication. Demo accounts do not send reset emails.");
      return;
    }
    setLoading(true);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: getAuthRedirectUrl("/auth/reset-password") });
    if (resetError) setError(friendlyAuthError(resetError));
    else setSent(true);
    setLoading(false);
  }

  if (sent) {
    return (
      <div className={styles.state}>
        <div className={`${styles.stateIcon} ${styles.stateIconSuccess}`} aria-hidden="true"><Icons.Send size={32} /></div>
        <div><h2>Password reset link sent.</h2><p>Check <strong>{email}</strong>. Open the secure link to choose a new password.</p></div>
        <button className={styles.textLink} type="button" onClick={() => setSent(false)}><Icons.RotateCcw size={16} />Send to a different email</button>
        <Link className={styles.textLink} href="/auth/login"><Icons.ArrowLeft size={16} />Back to sign in</Link>
      </div>
    );
  }

  return (
    <form className={styles.formStack} onSubmit={handleSubmit} noValidate aria-busy={loading}>
      <GlowInput
        ref={emailRef}
        id="reset-email"
        label="Account email"
        type="email"
        inputMode="email"
        autoComplete="email"
        placeholder="you@example.com"
        value={email}
        onChange={(event) => { setEmail(event.target.value); if (fieldError) setFieldError(""); }}
        icon={<Icons.Mail size={19} />}
        error={fieldError}
        required
      />
      {error && <div className={`${styles.notice} ${styles.noticeError}`} role="alert"><Icons.AlertCircle size={17} />{error}</div>}
      <GlowButton className={styles.primaryButton} type="submit" loading={loading} loadingLabel="Sending reset link..." icon={<Icons.Send size={18} />}>Send reset link</GlowButton>
      <Link className={styles.textLink} href="/auth/login"><Icons.ArrowLeft size={16} />Back to sign in</Link>
    </form>
  );
}

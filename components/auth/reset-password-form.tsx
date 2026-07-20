"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { PasswordStrength } from "@/components/auth/password-strength";
import { GlowButton } from "@/components/ui/glow-button";
import { GlowInput } from "@/components/ui/glow-input";
import { Icons } from "@/components/ui/icons";
import { friendlyAuthError, getPasswordStrength } from "@/lib/auth";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import styles from "./auth.module.css";

type ResetFieldErrors = { password?: string; confirmation?: string };

export function ResetPasswordForm() {
  const router = useRouter();
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<ResetFieldErrors>({});
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (!isSupabaseConfigured || !supabase) {
      const demoTimer = window.setTimeout(() => {
        setError("Password reset requires backend authentication. Local demo accounts do not send reset emails.");
        setChecking(false);
      }, 0);
      return () => { active = false; window.clearTimeout(demoTimer); };
    }
    const client = supabase;
    const fallbackTimer = window.setTimeout(() => {
      if (!active) return;
      setError("Open the reset link from your email before choosing a new password.");
      setChecking(false);
    }, 2500);
    async function prepareRecovery() {
      const code = new URLSearchParams(window.location.search).get("code");
      if (code) {
        const { error: exchangeError } = await client.auth.exchangeCodeForSession(code);
        if (exchangeError) {
          const { data } = await client.auth.getSession();
          if (!data.session && active) setError("This reset link has expired or has already been used. Request a fresh one.");
        }
      }
      const { data } = await client.auth.getSession();
      if (!data.session && active) setError((current) => current || "Open the reset link from your email before choosing a new password.");
      if (active) {
        window.clearTimeout(fallbackTimer);
        setChecking(false);
      }
    }
    prepareRecovery();
    return () => { active = false; window.clearTimeout(fallbackTimer); };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const nextErrors: ResetFieldErrors = {};
    if (getPasswordStrength(password).passed < 2 || password.length < 8) nextErrors.password = "Use 8+ characters and at least one number.";
    if (!confirmPassword) nextErrors.confirmation = "Enter the new password again.";
    else if (password !== confirmPassword) nextErrors.confirmation = "Passwords do not match.";
    setFieldErrors(nextErrors);
    if (nextErrors.password) { passwordRef.current?.focus(); return; }
    if (nextErrors.confirmation) { confirmRef.current?.focus(); return; }
    if (!isSupabaseConfigured || !supabase) {
      setError("Password reset requires backend authentication.");
      return;
    }
    const client = supabase;
    setLoading(true);
    const { error: updateError } = await client.auth.updateUser({ password });
    if (updateError) {
      setError(friendlyAuthError(updateError));
      setLoading(false);
      return;
    }
    setSuccess(true);
    setLoading(false);
    window.setTimeout(() => router.replace("/auth/login?reset=1"), 1600);
  }

  if (success) {
    return <div className={styles.state} role="status"><div className={`${styles.stateIcon} ${styles.stateIconSuccess}`} aria-hidden="true"><Icons.Check size={34} /></div><h2>Password updated.</h2><p>Taking you back to sign in.</p><div className={styles.loadingLine}><i /></div></div>;
  }
  if (checking) {
    return <div className={styles.state} role="status"><Icons.Loader className={styles.spinner} size={28} /><p>Validating your secure link...</p></div>;
  }

  return (
    <form className={styles.formStack} onSubmit={handleSubmit} noValidate aria-busy={loading}>
      <GlowInput
        ref={passwordRef}
        id="new-password"
        label="New password"
        type={showPassword ? "text" : "password"}
        autoComplete="new-password"
        placeholder="Use 8 or more characters"
        value={password}
        onChange={(event) => { setPassword(event.target.value); if (fieldErrors.password) setFieldErrors((current) => ({ ...current, password: undefined })); }}
        icon={<Icons.Lock size={19} />}
        error={fieldErrors.password}
        suffix={<button type="button" className={styles.passwordToggle} onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide passwords" : "Show passwords"} aria-pressed={showPassword}>{showPassword ? <Icons.EyeOff size={18} /> : <Icons.Eye size={18} />}</button>}
        required
      />
      <PasswordStrength password={password} />
      <GlowInput
        ref={confirmRef}
        id="confirm-new-password"
        label="Confirm new password"
        type={showPassword ? "text" : "password"}
        autoComplete="new-password"
        placeholder="Enter the new password again"
        value={confirmPassword}
        onChange={(event) => { setConfirmPassword(event.target.value); if (fieldErrors.confirmation) setFieldErrors((current) => ({ ...current, confirmation: undefined })); }}
        icon={<Icons.Key size={19} />}
        error={fieldErrors.confirmation ?? (confirmPassword && confirmPassword !== password ? "Passwords do not match." : undefined)}
        required
      />
      {error && <div className={`${styles.notice} ${styles.noticeError}`} role="alert"><Icons.AlertCircle size={17} />{error}</div>}
      <GlowButton className={styles.primaryButton} type="submit" loading={loading} loadingLabel="Updating password...">Update password</GlowButton>
      {error.includes("reset link") && <Link className={styles.textLink} href="/auth/forgot-password">Request a fresh reset link</Link>}
    </form>
  );
}

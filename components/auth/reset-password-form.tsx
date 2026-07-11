"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { PasswordStrength } from "@/components/auth/password-strength";
import { GlowButton } from "@/components/ui/glow-button";
import { GlowInput } from "@/components/ui/glow-input";
import { Icons } from "@/components/ui/icons";
import { friendlyAuthError, getPasswordStrength } from "@/lib/auth";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export function ResetPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (!isSupabaseConfigured || !supabase) {
      const demoTimer = window.setTimeout(() => {
        setError("Password reset needs real backend auth. Local demo accounts do not send reset emails.");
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
    if (getPasswordStrength(password).passed < 2 || password.length < 8) return setError("Use 8+ characters and at least one number.");
    if (password !== confirmPassword) return setError("The new passwords need to match.");
    if (!isSupabaseConfigured || !supabase) return setError("Password reset needs real backend auth.");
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

  if (success) return <div className="verification-state compact"><div className="verification-icon success" aria-hidden="true"><Icons.Check size={36} /><span><Icons.Flame size={18} /></span><i /><b /></div><div className="verification-copy"><h2>Password updated.</h2><p>Gate unlocked. Taking you back to login now.</p></div><div className="auth-loading-line"><i /></div></div>;
  if (checking) return <div className="auth-checking" role="status"><Icons.Loader className="auth-spinner" size={28} /><p>Validating your secure link…</p></div>;

  return <form className="auth-form-stack" onSubmit={handleSubmit} noValidate><GlowInput label="New password" type={showPassword ? "text" : "password"} autoComplete="new-password" placeholder="Make it strong" value={password} onChange={(event) => setPassword(event.target.value)} icon={<Icons.Lock size={19} />} suffix={<button type="button" className="password-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <Icons.EyeOff size={18} /> : <Icons.Eye size={18} />}</button>} required /><PasswordStrength password={password} /><GlowInput label="Confirm new password" type={showPassword ? "text" : "password"} autoComplete="new-password" placeholder="Repeat the new password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} icon={<Icons.Key size={19} />} error={confirmPassword && confirmPassword !== password ? "Passwords do not match yet." : undefined} required />{error && <div className="auth-notice error" role="alert"><Icons.AlertCircle size={17} />{error}</div>}<GlowButton type="submit" loading={loading} loadingLabel="Updating password…">Update password</GlowButton>{error.includes("reset link") && <Link className="auth-text-link" href="/auth/forgot-password">Request a fresh reset link</Link>}</form>;
}

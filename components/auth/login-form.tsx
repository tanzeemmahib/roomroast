"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { GoogleButton } from "@/components/auth/google-button";
import { GlowButton } from "@/components/ui/glow-button";
import { GlowInput } from "@/components/ui/glow-input";
import { Icons } from "@/components/ui/icons";
import { friendlyAuthError } from "@/lib/auth";
import { isValidEmail, signInDemoAccount } from "@/lib/demo-auth";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import styles from "./auth.module.css";

type LoginFieldErrors = { email?: string; password?: string };

export function LoginForm({ next = "/dashboard", resetComplete = false }: { next?: string; resetComplete?: boolean }) {
  const router = useRouter();
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    const nextErrors: LoginFieldErrors = {};
    if (!email.trim()) nextErrors.email = "Enter the email address for your account.";
    else if (!isValidEmail(email)) nextErrors.email = "Enter a valid email address.";
    if (!password) nextErrors.password = "Enter your password.";
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      if (nextErrors.email) emailRef.current?.focus();
      else passwordRef.current?.focus();
      return;
    }

    setLoading(true);
    if (!isSupabaseConfigured || !supabase) {
      window.setTimeout(() => {
        const result = signInDemoAccount({ email, password });
        if (result.error) {
          setError(result.error);
          setLoading(false);
          return;
        }
        setSuccess("Signed in to your local demo account.");
        window.setTimeout(() => router.replace(next), 350);
      }, 350);
      return;
    }

    const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (authError) {
      setError(friendlyAuthError(authError));
      setLoading(false);
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <div className={styles.formStack}>
      {resetComplete && (
        <div className={`${styles.notice} ${styles.noticeSuccess}`} role="status">
          <Icons.Check size={17} /> Password updated. Sign in with your new password.
        </div>
      )}
      {isSupabaseConfigured ? (
        <>
          <GoogleButton next={next} />
          <div className={styles.divider}><span>or use your email</span></div>
        </>
      ) : (
        <div className={`${styles.notice} ${styles.noticeSuccess}`} role="status">
          <Icons.BadgeCheck size={17} /> Demo mode is active. This account stays on this device.
        </div>
      )}
      <form onSubmit={handleSubmit} noValidate aria-busy={loading}>
        <GlowInput
          ref={emailRef}
          id="login-email"
          label="Email address"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            if (fieldErrors.email) setFieldErrors((current) => ({ ...current, email: undefined }));
          }}
          icon={<Icons.Mail size={19} />}
          error={fieldErrors.email}
          required
        />
        <GlowInput
          ref={passwordRef}
          id="login-password"
          label="Password"
          type={showPassword ? "text" : "password"}
          autoComplete="current-password"
          placeholder="Enter your password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            if (fieldErrors.password) setFieldErrors((current) => ({ ...current, password: undefined }));
          }}
          icon={<Icons.Lock size={19} />}
          error={fieldErrors.password}
          suffix={
            <button
              type="button"
              className={styles.passwordToggle}
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
            >
              {showPassword ? <Icons.EyeOff size={18} /> : <Icons.Eye size={18} />}
            </button>
          }
          required
        />
        <div className={styles.formRow}>
          <span>Session stays on this device</span>
          <Link href="/auth/forgot-password">Forgot password?</Link>
        </div>
        {error && <div className={`${styles.notice} ${styles.noticeError}`} role="alert"><Icons.AlertCircle size={17} />{error}</div>}
        {success && <div className={`${styles.notice} ${styles.noticeSuccess}`} role="status"><Icons.Check size={17} />{success}</div>}
        <GlowButton className={styles.primaryButton} type="submit" loading={loading} loadingLabel="Signing in...">
          Sign in
        </GlowButton>
      </form>
      <button type="button" className={styles.guestButton} onClick={() => router.push("/host")}>Continue as guest</button>
      <p className={styles.switchCopy}>New to RoomRoast? <Link href="/signup">Create an account</Link></p>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { GoogleButton } from "@/components/auth/google-button";
import { PasswordStrength } from "@/components/auth/password-strength";
import { GlowButton } from "@/components/ui/glow-button";
import { GlowInput } from "@/components/ui/glow-input";
import { Icons } from "@/components/ui/icons";
import { friendlyAuthError, getAuthRedirectUrl, getPasswordStrength } from "@/lib/auth";
import { isValidEmail, signUpDemoAccount } from "@/lib/demo-auth";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import styles from "./auth.module.css";

type SignupFieldErrors = { name?: string; email?: string; password?: string; confirmPassword?: string };

export function SignupForm() {
  const router = useRouter();
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<SignupFieldErrors>({});
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    const nextErrors: SignupFieldErrors = {};
    if (name.trim().length < 2) nextErrors.name = "Use at least 2 characters for your display name.";
    if (!email.trim()) nextErrors.email = "Enter an email address.";
    else if (!isValidEmail(email)) nextErrors.email = "Enter a valid email address.";
    if (getPasswordStrength(password).passed < 3) nextErrors.password = "Use 8+ characters with a number and an uppercase letter.";
    if (!confirmPassword) nextErrors.confirmPassword = "Enter the password again.";
    else if (password !== confirmPassword) nextErrors.confirmPassword = "Passwords do not match.";
    setFieldErrors(nextErrors);

    const firstInvalid = nextErrors.name ? nameRef : nextErrors.email ? emailRef : nextErrors.password ? passwordRef : nextErrors.confirmPassword ? confirmRef : null;
    if (firstInvalid) {
      firstInvalid.current?.focus();
      return;
    }

    setLoading(true);
    if (!isSupabaseConfigured || !supabase) {
      window.setTimeout(() => {
        const result = signUpDemoAccount({ name, email, password });
        if (result.error) {
          setError(result.error);
          setLoading(false);
          return;
        }
        setSuccess("Demo account created. Opening your dashboard.");
        window.setTimeout(() => router.replace("/dashboard"), 450);
      }, 400);
      return;
    }

    const { data, error: authError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { display_name: name.trim(), full_name: name.trim() }, emailRedirectTo: getAuthRedirectUrl("/auth/callback?next=/dashboard") },
    });
    if (authError) {
      setError(friendlyAuthError(authError));
      setLoading(false);
      return;
    }
    if (data.session) router.replace("/dashboard");
    else router.replace(`/auth/verify?email=${encodeURIComponent(email.trim())}`);
  }

  return (
    <div className={styles.formStack}>
      {isSupabaseConfigured ? (
        <>
          <GoogleButton />
          <div className={styles.divider}><span>or create with email</span></div>
        </>
      ) : (
        <div className={`${styles.notice} ${styles.noticeSuccess}`} role="status"><Icons.BadgeCheck size={17} />Demo mode is active. This account stays on this device.</div>
      )}
      <form onSubmit={handleSubmit} noValidate aria-busy={loading}>
        <GlowInput
          ref={nameRef}
          id="signup-name"
          label="Display name"
          autoComplete="nickname"
          placeholder="How players will know you"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            if (fieldErrors.name) setFieldErrors((current) => ({ ...current, name: undefined }));
          }}
          icon={<Icons.User size={19} />}
          error={fieldErrors.name}
          required
        />
        <GlowInput
          ref={emailRef}
          id="signup-email"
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
          id="signup-password"
          label="Password"
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          placeholder="8+ characters"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            if (fieldErrors.password) setFieldErrors((current) => ({ ...current, password: undefined }));
          }}
          icon={<Icons.Lock size={19} />}
          error={fieldErrors.password}
          suffix={<button type="button" className={styles.passwordToggle} onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide passwords" : "Show passwords"} aria-pressed={showPassword}>{showPassword ? <Icons.EyeOff size={18} /> : <Icons.Eye size={18} />}</button>}
          required
        />
        <PasswordStrength password={password} />
        <GlowInput
          ref={confirmRef}
          id="signup-password-confirmation"
          label="Confirm password"
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          placeholder="Enter it once more"
          value={confirmPassword}
          onChange={(event) => {
            setConfirmPassword(event.target.value);
            if (fieldErrors.confirmPassword) setFieldErrors((current) => ({ ...current, confirmPassword: undefined }));
          }}
          icon={<Icons.Key size={19} />}
          error={fieldErrors.confirmPassword ?? (confirmPassword && confirmPassword !== password ? "Passwords do not match." : undefined)}
          required
        />
        {error && <div className={`${styles.notice} ${styles.noticeError}`} role="alert"><Icons.AlertCircle size={17} />{error}</div>}
        {success && <div className={`${styles.notice} ${styles.noticeSuccess}`} role="status"><Icons.Check size={17} />{success}</div>}
        <GlowButton className={styles.primaryButton} type="submit" loading={loading} loadingLabel="Creating account...">Create account</GlowButton>
      </form>
      <p className={styles.supportCopy}>{isSupabaseConfigured ? "You may need to verify your email before signing in." : "Demo account data is stored only in this browser."}</p>
      <p className={styles.switchCopy}>Already have an account? <Link href="/login">Sign in</Link></p>
    </div>
  );
}

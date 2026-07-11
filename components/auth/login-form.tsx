"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { GoogleButton } from "@/components/auth/google-button";
import { GlowButton } from "@/components/ui/glow-button";
import { GlowInput } from "@/components/ui/glow-input";
import { Icons } from "@/components/ui/icons";
import { friendlyAuthError } from "@/lib/auth";
import { isValidEmail, signInDemoAccount } from "@/lib/demo-auth";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export function LoginForm({ next = "/dashboard", resetComplete = false }: { next?: string; resetComplete?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!email.trim() || !password) {
      setError("Add your email and password to enter the arena.");
      return;
    }
    if (!isValidEmail(email)) {
      setError("Use a valid email address.");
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
        setSuccess("Logged into your local demo account.");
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
    <div className="auth-form-stack">
      {resetComplete && (
        <div className="auth-notice success" role="status">
          <Icons.Check size={17} /> Password updated. Your comeback arc starts now.
        </div>
      )}
      {isSupabaseConfigured ? (
        <>
          <GoogleButton next={next} />
          <div className="auth-divider">
            <span>or use your email</span>
          </div>
        </>
      ) : (
        <div className="auth-notice success" role="status">
          <Icons.BadgeCheck size={17} /> Demo mode active - account stays on this device.
        </div>
      )}
      <form onSubmit={handleSubmit} noValidate>
        <div className="auth-field-stagger auth-field-1">
          <GlowInput
            label="Email address"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@school.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            icon={<Icons.Mail size={19} />}
            required
          />
        </div>
        <div className="auth-field-stagger auth-field-2">
          <GlowInput
            label="Password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            icon={<Icons.Lock size={19} />}
            suffix={
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <Icons.EyeOff size={18} /> : <Icons.Eye size={18} />}
              </button>
            }
            required
          />
        </div>
        <div className="auth-form-row">
          <span className="auth-remember">Session stays on this device</span>
          <Link href="/auth/forgot-password">Forgot password?</Link>
        </div>
        {error && (
          <div className="auth-notice error" role="alert">
            <Icons.AlertCircle size={17} />
            {error}
          </div>
        )}
        {success && (
          <div className="auth-notice success" role="status">
            <Icons.Check size={17} />
            {success}
          </div>
        )}
        <GlowButton type="submit" loading={loading} loadingLabel="Opening the arena...">
          Sign in
        </GlowButton>
      </form>
      <button type="button" className="auth-guest-button" onClick={() => router.push("/host")}>
        Continue as guest
      </button>
      <p className="auth-switch-copy">
        New to the room? <Link href="/signup">Create your account</Link>
      </p>
    </div>
  );
}

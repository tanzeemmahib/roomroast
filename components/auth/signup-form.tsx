"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { GoogleButton } from "@/components/auth/google-button";
import { PasswordStrength } from "@/components/auth/password-strength";
import { GlowButton } from "@/components/ui/glow-button";
import { GlowInput } from "@/components/ui/glow-input";
import { Icons } from "@/components/ui/icons";
import { friendlyAuthError, getAuthRedirectUrl, getPasswordStrength } from "@/lib/auth";
import { isValidEmail, signUpDemoAccount } from "@/lib/demo-auth";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export function SignupForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (name.trim().length < 2) return setError("Choose a display name with at least 2 characters.");
    if (!isValidEmail(email)) return setError("Use a valid email address.");
    if (getPasswordStrength(password).passed < 3) return setError("Use 8+ characters, one number, and one uppercase letter.");
    if (password !== confirmPassword) return setError("Those passwords are not twins yet. Make sure they match.");

    setLoading(true);
    if (!isSupabaseConfigured || !supabase) {
      window.setTimeout(() => {
        const result = signUpDemoAccount({ name, email, password });
        if (result.error) {
          setError(result.error);
          setLoading(false);
          return;
        }
        setSuccess("Demo account created. Taking you to your dashboard.");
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
    <div className="auth-form-stack signup-stack">
      <ol className="signup-steps" aria-label="Account setup progress">
        <li className="active">
          <span>1</span>Choose your name
        </li>
        <li>
          <span>2</span>Lock in your login
        </li>
        <li>
          <span>3</span>Enter the room
        </li>
      </ol>
      {isSupabaseConfigured ? (
        <>
          <GoogleButton />
          <div className="auth-divider">
            <span>or create with email</span>
          </div>
        </>
      ) : (
        <div className="auth-notice success" role="status">
          <Icons.BadgeCheck size={17} /> Demo mode active - account stays on this device.
        </div>
      )}
      <form onSubmit={handleSubmit} noValidate>
        <div className="auth-field-stagger auth-field-1">
          <GlowInput label="Display name" autoComplete="nickname" placeholder="RoastMaster" value={name} onChange={(event) => setName(event.target.value)} icon={<Icons.User size={19} />} required />
        </div>
        <div className="auth-field-stagger auth-field-2">
          <GlowInput label="Email address" type="email" inputMode="email" autoComplete="email" placeholder="you@school.com" value={email} onChange={(event) => setEmail(event.target.value)} icon={<Icons.Mail size={19} />} required />
        </div>
        <div className="auth-field-stagger auth-field-3">
          <GlowInput
            label="Password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="8+ characters"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            icon={<Icons.Lock size={19} />}
            suffix={
              <button type="button" className="password-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>
                {showPassword ? <Icons.EyeOff size={18} /> : <Icons.Eye size={18} />}
              </button>
            }
            required
          />
        </div>
        <PasswordStrength password={password} />
        <div className="auth-field-stagger auth-field-4">
          <GlowInput
            label="Confirm password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="One more time"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            icon={<Icons.Key size={19} />}
            error={confirmPassword && confirmPassword !== password ? "Passwords do not match yet." : undefined}
            required
          />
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
        <GlowButton type="submit" loading={loading} loadingLabel="Building your profile...">
          Create account
        </GlowButton>
      </form>
      <p className="auth-legal">By continuing, you agree to keep the fire friendly and school-safe.</p>
      <p className="auth-switch-copy">
        Already have an arena pass? <Link href="/login">Sign in</Link>
      </p>
    </div>
  );
}

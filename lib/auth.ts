export type PasswordLevel = "Weak" | "Medium" | "Strong";

export const passwordChecks = [
  { key: "length", label: "8+ characters", test: (value: string) => value.length >= 8 },
  { key: "number", label: "One number", test: (value: string) => /\d/.test(value) },
  { key: "uppercase", label: "One uppercase letter", test: (value: string) => /[A-Z]/.test(value) },
] as const;

export function getPasswordStrength(password: string) {
  const passed = passwordChecks.filter((check) => check.test(password)).length;
  const level: PasswordLevel = passed <= 1 ? "Weak" : passed === 2 ? "Medium" : "Strong";
  return { passed, level, percent: password ? Math.max(18, (passed / passwordChecks.length) * 100) : 0 };
}

export function getAuthRedirectUrl(path: string) {
  const base = typeof window !== "undefined" ? window.location.origin : process.env.NEXT_PUBLIC_SITE_URL;
  return `${base ?? "http://localhost:3000"}${path}`;
}

export function safeRedirectPath(value: string | null | undefined, fallback = "/dashboard") {
  return value?.startsWith("/") && !value.startsWith("//") ? value : fallback;
}

export function friendlyAuthError(error: unknown) {
  const raw = error instanceof Error ? error.message : "";
  const message = raw.toLowerCase();
  if (message.includes("invalid login credentials")) return "That email and password do not match. Give them another look.";
  if (message.includes("email not confirmed")) return "Verify your email first, then the arena is yours.";
  if (message.includes("user already registered")) return "That email is already in the room. Try signing in instead.";
  if (message.includes("password should be")) return "Use at least 8 characters with a number for a stronger password.";
  if (message.includes("rate limit")) return "Too many quick attempts. Give it a moment, then try again.";
  return "We couldn’t complete that account request. Check your details and try again.";
}

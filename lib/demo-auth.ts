"use client";

export type DemoUser = {
  id: string;
  name: string;
  email: string;
  createdAt: number;
};

type DemoAccount = DemoUser & {
  /**
   * Local demo auth only. This password is stored in localStorage so the
   * portfolio demo can be tested without a backend. Replace this entire file
   * with real server-side auth before production.
   */
  password: string;
};

const ACCOUNTS_KEY = "roomroast:demo-accounts:v1";
const SESSION_KEY = "roomroast:demo-session:v1";
const AUTH_EVENT = "roomroast:demo-auth";

function hasWindow() {
  return typeof window !== "undefined";
}

function safeParse<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function createId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `demo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function readAccounts() {
  if (!hasWindow()) return [];
  return safeParse<DemoAccount[]>(window.localStorage.getItem(ACCOUNTS_KEY), []);
}

function writeAccounts(accounts: DemoAccount[]) {
  window.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

function toDemoUser(account: DemoAccount): DemoUser {
  return { id: account.id, name: account.name, email: account.email, createdAt: account.createdAt };
}

function publishAuthChange() {
  window.dispatchEvent(new Event(AUTH_EVENT));
}

export function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function getDemoSession(): DemoUser | null {
  if (!hasWindow()) return null;
  const session = safeParse<{ userId: string } | null>(window.localStorage.getItem(SESSION_KEY), null);
  if (!session?.userId) return null;
  const account = readAccounts().find((item) => item.id === session.userId);
  if (!account) return null;
  return toDemoUser(account);
}

export function signUpDemoAccount({
  name,
  email,
  password,
}: {
  name: string;
  email: string;
  password: string;
}): { user?: DemoUser; error?: string } {
  if (!hasWindow()) return { error: "Demo accounts only work in the browser." };
  const cleanEmail = normalizeEmail(email);
  const cleanName = name.trim();
  if (cleanName.length < 2) return { error: "Choose a display name with at least 2 characters." };
  if (!isValidEmail(cleanEmail)) return { error: "Use a valid email address." };
  if (password.length < 8 || !/\d/.test(password) || !/[A-Z]/.test(password)) {
    return { error: "Use 8+ characters, one number, and one uppercase letter." };
  }

  const accounts = readAccounts();
  if (accounts.some((account) => account.email === cleanEmail)) {
    return { error: "That demo account already exists. Try logging in instead." };
  }

  const account: DemoAccount = {
    id: createId(),
    name: cleanName,
    email: cleanEmail,
    password,
    createdAt: Date.now(),
  };
  writeAccounts([...accounts, account]);
  window.localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: account.id }));
  publishAuthChange();
  return { user: toDemoUser(account) };
}

export function signInDemoAccount({
  email,
  password,
}: {
  email: string;
  password: string;
}): { user?: DemoUser; error?: string } {
  if (!hasWindow()) return { error: "Demo accounts only work in the browser." };
  const cleanEmail = normalizeEmail(email);
  if (!isValidEmail(cleanEmail)) return { error: "Use a valid email address." };
  if (!password) return { error: "Enter your password." };

  const account = readAccounts().find((item) => item.email === cleanEmail);
  if (!account || account.password !== password) {
    return { error: "That email and password do not match." };
  }

  window.localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: account.id }));
  publishAuthChange();
  return { user: toDemoUser(account) };
}

export function signOutDemoAccount() {
  if (!hasWindow()) return;
  window.localStorage.removeItem(SESSION_KEY);
  publishAuthChange();
}

export function subscribeDemoAuth(callback: (user: DemoUser | null) => void) {
  if (!hasWindow()) return () => undefined;
  const handler = () => callback(getDemoSession());
  window.addEventListener(AUTH_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(AUTH_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { TinyPill } from "@/components/brand";
import { PageShell } from "@/components/page-shell";
import { ThemeSelector } from "@/components/theme-selector";
import { useTheme } from "@/components/theme-provider";
import { Icons } from "@/components/ui/icons";
import { useAuth } from "@/hooks/useAuth";

const SETTINGS_KEY = "roomroast:settings:v1";
const SOUND_KEY = "roomroast:sound-enabled";

type UserSettings = {
  sound: boolean;
  roastGuardDefault: boolean;
  reactionsDefault: boolean;
  anonymousPlayers: boolean;
};

const defaultSettings: UserSettings = {
  sound: false,
  roastGuardDefault: true,
  reactionsDefault: true,
  anonymousPlayers: false,
};

function readSettings(): UserSettings {
  if (typeof window === "undefined") return defaultSettings;
  try {
    return { ...defaultSettings, ...JSON.parse(window.localStorage.getItem(SETTINGS_KEY) ?? "{}") };
  } catch {
    return defaultSettings;
  }
}

export function SettingsPage() {
  const { user, mode, signOut } = useAuth();
  const { theme, setTheme } = useTheme();
  const [settings, setSettings] = useState<UserSettings>(defaultSettings);
  const [saved, setSaved] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = readSettings();
      next.sound = window.localStorage.getItem(SOUND_KEY) === "on";
      setSettings(next);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function updateSetting(key: keyof UserSettings, value: boolean) {
    const next = { ...settings, [key]: value };
    setSettings(next);
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    if (key === "sound") window.localStorage.setItem(SOUND_KEY, value ? "on" : "off");
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1400);
  }

  function resetLocalProgress() {
    if (!window.confirm("Clear local quiz, result, room, and profile preference data from this browser?")) return;
    Object.keys(window.localStorage)
      .filter((key) => key.startsWith("roomroast:") && !key.includes("demo-accounts") && !key.includes("demo-session"))
      .forEach((key) => window.localStorage.removeItem(key));
    setSettings(defaultSettings);
    setResetDone(true);
    window.setTimeout(() => setResetDone(false), 1700);
  }

  return (
    <PageShell>
      <div className="mb-8">
        <TinyPill color="violet">Settings</TinyPill>
        <h1 className="display-font mt-5 text-5xl font-black leading-none sm:text-7xl">
          ACCOUNT <span className="text-cyan-200">CONTROL.</span>
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-white/60">
          Tune the local demo experience now. Supabase profile preferences can use this same shape later.
        </p>
      </div>

      <section className="scoreboard-panel hud-cut-corner hud-bracketed p-5 sm:p-6">
        <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-2xl font-black text-white">Profile state</h2>
            <p className="mt-1 text-sm text-white/45">
              {user ? `${user.email} · ${mode === "demo" ? "local demo auth" : "Supabase auth"}` : "Guest mode. Sign in to bind settings to an account later."}
            </p>
          </div>
          {user && (
            <button type="button" onClick={signOut} className="focus-ring rounded-[16px] border border-white/10 bg-white/5 px-5 py-3 font-black text-white/70 hover:bg-white/10 hover:text-white">
              Sign out
            </button>
          )}
        </div>

        <div className="grid gap-3">
          <Toggle label="Sound feedback" detail="Muted by default. Enables soft click/whoosh-ready state." checked={settings.sound} onChange={(value) => updateSetting("sound", value)} icon={<Icons.Volume size={19} />} />
          <Toggle label="Default Roast Guard" detail="Keeps host setup school-safe unless you change it." checked={settings.roastGuardDefault} onChange={(value) => updateSetting("roastGuardDefault", value)} icon={<Icons.Shield size={19} />} />
          <Toggle label="Reactions by default" detail="Adds the reaction dock to rooms and previews." checked={settings.reactionsDefault} onChange={(value) => updateSetting("reactionsDefault", value)} icon={<Icons.Sparkles size={19} />} />
          <Toggle label="Anonymous players" detail="Lets guests use display names without account identity." checked={settings.anonymousPlayers} onChange={(value) => updateSetting("anonymousPlayers", value)} icon={<Icons.Users size={19} />} />
        </div>

        {(saved || resetDone) && (
          <div className="mt-5 rounded-[16px] border border-teal-300/20 bg-teal-300/8 p-4 text-sm font-bold text-teal-100" role="status">
            {resetDone ? "Local progress cleared." : "Settings saved locally."}
          </div>
        )}
      </section>

      <section className="mt-6 rounded-[24px] border border-white/12 bg-[#11131d] p-5 sm:p-6">
        <h2 className="text-2xl font-black text-white">Default room theme</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/48">
          This becomes the starting look for rooms you host. A host&apos;s selected theme is saved into the room for every player.
        </p>
        <div className="mt-5">
          <ThemeSelector value={theme} onChange={setTheme} label="Default room theme" />
        </div>
      </section>

      <section className="mt-6 rounded-[24px] border border-red-300/16 bg-red-400/8 p-5">
        <h2 className="text-xl font-black text-red-100">Local data</h2>
        <p className="mt-2 text-sm leading-relaxed text-white/48">
          This clears demo rooms, quiz drafts, settings, and result history from this browser. Demo login credentials are left intact.
        </p>
        <button type="button" onClick={resetLocalProgress} className="focus-ring mt-4 rounded-[16px] bg-red-200 px-5 py-3 font-black text-red-950">
          Reset local progress
        </button>
      </section>
    </PageShell>
  );
}

function Toggle({
  label,
  detail,
  checked,
  icon,
  onChange,
}: {
  label: string;
  detail: string;
  checked: boolean;
  icon: ReactNode;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex min-h-24 items-center justify-between gap-4 rounded-[20px] border border-white/8 bg-white/[.035] p-4">
      <span className="flex min-w-0 gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-white/5 text-orange-100">{icon}</span>
        <span>
          <strong className="block text-white">{label}</strong>
          <small className="mt-1 block text-sm leading-relaxed text-white/45">{detail}</small>
        </span>
      </span>
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span aria-hidden="true" className={`relative h-8 w-14 shrink-0 rounded-full border transition ${checked ? "border-teal-200/50 bg-teal-300/22" : "border-white/12 bg-white/8"}`}>
        <span className={`absolute left-1 top-1 h-6 w-6 rounded-full transition ${checked ? "translate-x-6 bg-teal-200" : "bg-white/60"}`} />
      </span>
    </label>
  );
}

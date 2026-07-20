"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ThemeSelector } from "@/components/theme-selector";
import { useTheme } from "@/components/theme-provider";
import { Icons } from "@/components/ui/icons";
import { useAuth } from "@/hooks/useAuth";
import { AccountLoading, AccountShell } from "./account-shell";
import styles from "./account.module.css";

const SOUND_KEY = "roomroast:sound-enabled";

export function SettingsPage() {
  const { user, mode, signOut, loading } = useAuth();
  const { theme, setTheme } = useTheme();
  const [sound, setSound] = useState(false);
  const [saved, setSaved] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSound(window.localStorage.getItem(SOUND_KEY) === "on"), 0);
    return () => window.clearTimeout(timer);
  }, []);

  function updateSound(value: boolean) {
    setSound(value);
    window.localStorage.setItem(SOUND_KEY, value ? "on" : "off");
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1400);
  }

  function resetLocalProgress() {
    if (!window.confirm("Clear local quiz, result, room, profile, and preference data from this browser?")) return;
    Object.keys(window.localStorage)
      .filter((key) => key.startsWith("roomroast:") && !key.includes("demo-accounts") && !key.includes("demo-session"))
      .forEach((key) => window.localStorage.removeItem(key));
    setSound(false);
    setResetDone(true);
    window.setTimeout(() => setResetDone(false), 1700);
  }

  if (loading) return <AccountLoading label="Loading settings" />;

  return (
    <AccountShell>
      <header className={styles.pageHeader}>
        <div className={styles.pageHeaderCopy}>
          <span className={styles.eyebrow}>Settings</span>
          <h1>Set the room your way.</h1>
          <p>These preferences are supported by the current product and saved locally in this browser.</p>
        </div>
      </header>

      <div className={styles.settingsGrid}>
        <section className={styles.panel} aria-labelledby="account-settings-heading">
          <div className={styles.settingHeader}><h2 id="account-settings-heading">Account</h2><p>{user ? `${user.email} · ${mode === "demo" ? "Local demo account" : "Supabase account"}` : "You are using RoomRoast as a guest."}</p></div>
          {user && <button type="button" onClick={signOut} className={styles.button} style={{ marginTop: "1rem" }}><Icons.LogOut size={17} />Sign out</button>}
        </section>

        <section className={styles.panel} aria-labelledby="feedback-settings-heading">
          <div className={styles.settingHeader}><h2 id="feedback-settings-heading">Feedback and motion</h2><p>Sound is off by default. Interface motion follows your operating system&apos;s reduced-motion preference.</p></div>
          <div style={{ marginTop: "1rem" }}>
            <Toggle id="sound-feedback" label="Sound feedback" detail="Allow supported product controls to play interface sounds after you interact." checked={sound} onChange={updateSound} icon={<Icons.Volume size={19} />} />
          </div>
          {saved && <div className={styles.statusMessage} role="status" style={{ marginTop: "1rem" }}>Sound preference saved on this device.</div>}
        </section>

        <section className={styles.panel} aria-labelledby="theme-settings-heading">
          <div className={styles.settingHeader}><h2 id="theme-settings-heading">Room appearance</h2><p>Choose the default visual theme used by supported room surfaces. This preference is saved in this browser.</p></div>
          <div style={{ marginTop: "1rem" }}><ThemeSelector value={theme} onChange={setTheme} label="Default room theme" /></div>
        </section>

        <section className={`${styles.panel} ${styles.dangerPanel}`} aria-labelledby="local-data-heading">
          <div className={styles.settingHeader}><h2 id="local-data-heading">Local data</h2><p>Clear quiz drafts, rooms, results, profile preferences, and settings from this browser. Demo login credentials and the active demo session are kept.</p></div>
          <button type="button" onClick={resetLocalProgress} className={styles.dangerButton} style={{ marginTop: "1rem" }}>Reset local progress</button>
          {resetDone && <div className={styles.statusMessage} role="status" style={{ marginTop: "1rem" }}>Local progress cleared.</div>}
        </section>
      </div>
    </AccountShell>
  );
}

function Toggle({ id, label, detail, checked, icon, onChange }: { id: string; label: string; detail: string; checked: boolean; icon: ReactNode; onChange: (value: boolean) => void }) {
  const descriptionId = `${id}-description`;
  return (
    <label className={styles.toggleRow} htmlFor={id}>
      <span className={styles.toggleCopy}><span className={styles.toggleIcon}>{icon}</span><span><strong>{label}</strong><small id={descriptionId}>{detail}</small></span></span>
      <input id={id} type="checkbox" className={styles.toggleInput} checked={checked} onChange={(event) => onChange(event.target.checked)} aria-describedby={descriptionId} />
      <span aria-hidden="true" className={styles.toggleTrack} />
    </label>
  );
}

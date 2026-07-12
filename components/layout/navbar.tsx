"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icons } from "@/components/ui/icons";
import { LogoArt } from "@/components/ui/logo-art";
import { useAuth } from "@/hooks/useAuth";
import styles from "./navbar.module.css";

const SOUND_KEY = "roomroast:sound-enabled";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="brand focus-ring" aria-label="RoomRoast home">
      <LogoArt compact={compact} />
    </Link>
  );
}

export function Navbar({ minimal = false, homepage = false }: { minimal?: boolean; homepage?: boolean }) {
  const pathname = usePathname();
  const { user, loading } = useAuth();
  const [sound, setSound] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLElement>(null);
  const links = [
    { href: "/quizzes", label: "Quiz Sets", icon: Icons.Library },
    { href: "/host", label: "Host", icon: Icons.Flame },
    { href: "/join", label: "Join", icon: Icons.Users },
    { href: "/leaderboard", label: "Leaderboard", icon: Icons.Trophy },
    { href: "/modes", label: "Modes", icon: Icons.Gamepad },
  ];

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        setSound(window.localStorage.getItem(SOUND_KEY) === "on");
      } catch {
        setSound(false);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    menuRef.current?.querySelector<HTMLElement>("a")?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      menuButtonRef.current?.focus();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

  useEffect(() => {
    if (!homepage) return;
    const update = () => setScrolled(window.scrollY > 12);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [homepage]);

  function toggleSound() {
    setSound((value) => {
      const next = !value;
      window.localStorage.setItem(SOUND_KEY, next ? "on" : "off");
      return next;
    });
  }

  function renderNavLinks(mobile = false) {
    return links.map(({ href, label, icon: Icon }) => {
      const active = pathname === href || pathname.startsWith(`${href}/`);
      return (
        <Link
          key={href}
          href={href}
          className={active ? "active" : ""}
          onClick={() => mobile && setMenuOpen(false)}
        >
          <Icon size={17} />
          {label}
        </Link>
      );
    });
  }

  return (
    <header className={`navbar${homepage ? ` ${styles.homeNav}${scrolled ? ` ${styles.scrolled}` : ""}` : ""}`}>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <Brand />
      {!minimal && (
        <nav className="navbar-menu" aria-label="Primary navigation">
          {renderNavLinks()}
        </nav>
      )}
      <div className="navbar-actions">
        <button
          className={`icon-button ${sound ? "is-on" : ""}`}
          onClick={toggleSound}
          aria-label={sound ? "Mute sounds" : "Enable sounds"}
          title={sound ? "Sound on" : "Sound off"}
          type="button"
        >
          {sound ? <Icons.Volume /> : <Icons.VolumeOff />}
        </button>
        {!minimal && (
          <>
            <div className="auth-nav-actions" aria-label="Account actions">
              {!loading && user ? (
                <Link href="/dashboard" className={`auth-nav-link auth-nav-signup${pathname === "/dashboard" ? " active" : ""}`}>
                  {user.name.split(" ")[0] || "Profile"}
                </Link>
              ) : (
                <>
                  <Link href="/login" className={`auth-nav-link auth-nav-login${pathname === "/login" ? " active" : ""}`}>
                    Login
                  </Link>
                  <Link href="/signup" className={`auth-nav-link auth-nav-signup${pathname === "/signup" ? " active" : ""}`}>
                    Sign up
                  </Link>
                </>
              )}
            </div>
            <button
              ref={menuButtonRef}
              className="icon-button navbar-mobile-trigger"
              type="button"
              aria-expanded={menuOpen}
              aria-controls="mobile-nav"
              aria-label={menuOpen ? "Close navigation" : "Open navigation"}
              onClick={() => setMenuOpen((value) => !value)}
            >
              {menuOpen ? <Icons.X /> : <Icons.Menu />}
            </button>
          </>
        )}
      </div>
      {!minimal && menuOpen && (
        <nav ref={menuRef} className="navbar-mobile-panel" id="mobile-nav" aria-label="Mobile navigation">
          {renderNavLinks(true)}
          {!loading && user ? (
            <>
              <Link href="/dashboard" onClick={() => setMenuOpen(false)}>Dashboard</Link>
              <Link href="/profile" onClick={() => setMenuOpen(false)}>Profile</Link>
            </>
          ) : (
            <>
              <Link href="/login" onClick={() => setMenuOpen(false)}>Login</Link>
              <Link href="/signup" onClick={() => setMenuOpen(false)}>Sign up</Link>
            </>
          )}
        </nav>
      )}
    </header>
  );
}

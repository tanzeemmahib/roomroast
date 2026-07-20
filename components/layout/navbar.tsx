"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { RoomRoastLogo } from "@/components/brand/roomroast-logo";
import { Icons } from "@/components/ui/icons";
import { useAuth } from "@/hooks/useAuth";

const SOUND_KEY = "roomroast:sound-enabled";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="brand focus-ring" aria-label="RoomRoast home">
      <span className={`brand-lockup${compact ? " brand-lockup-compact" : ""}`} aria-hidden="true">
        <RoomRoastLogo decorative sizes={compact ? "44px" : "(max-width: 720px) 150px, 190px"} />
      </span>
    </Link>
  );
}

export function Navbar({ minimal = false }: { minimal?: boolean }) {
  const pathname = usePathname();
  const { user, loading } = useAuth();
  const [sound, setSound] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const links = [
    { href: "/quizzes", label: "Quiz Sets", icon: Icons.Library },
    { href: "/modes", label: "Modes", icon: Icons.Gamepad },
    { href: "/leaderboard", label: "Leaderboard", icon: Icons.Trophy },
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
    const update = () => setScrolled(window.scrollY > 18);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    menuRef.current?.querySelector<HTMLElement>("a")?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleMenuKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
        return;
      }
      if (event.key !== "Tab" || !menuRef.current) return;
      const focusable = Array.from(menuRef.current.querySelectorAll<HTMLElement>("a, button:not([disabled])"));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleMenuKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleMenuKeyDown);
    };
  }, [menuOpen]);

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
    <header className={`navbar${scrolled ? " navbar-scrolled" : ""}`}>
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
            <Link href="/join" className={`nav-action nav-action-join${pathname === "/join" ? " active" : ""}`}>
              <Icons.Users size={17} />
              <span>Join</span>
            </Link>
            <Link href="/host" className={`nav-action nav-action-host${pathname === "/host" ? " active" : ""}`}>
              <Icons.Flame size={17} />
              <span>Host game</span>
            </Link>
            <div className="auth-nav-actions" aria-label="Account actions">
              {!loading && user ? (
                <Link href="/dashboard" className={`auth-nav-link${pathname === "/dashboard" ? " active" : ""}`}>
                  {user.name.split(" ")[0] || "Profile"}
                </Link>
              ) : (
                <>
                  <Link href="/login" className={`auth-nav-link auth-nav-login${pathname === "/login" ? " active" : ""}`}>
                    Login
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
        <div ref={menuRef} className="navbar-mobile-panel" id="mobile-nav" role="dialog" aria-label="Mobile navigation" aria-modal="true">
          <div className="mobile-nav-heading">
            <span>Room menu</span>
            <button type="button" className="icon-button" aria-label="Close navigation" onClick={() => setMenuOpen(false)}>
              <Icons.X />
            </button>
          </div>
          <Link href="/host" className="mobile-nav-primary" onClick={() => setMenuOpen(false)}>
            <Icons.Flame size={19} /> Host a game <Icons.ArrowRight size={17} />
          </Link>
          <Link href="/join" className="mobile-nav-secondary" onClick={() => setMenuOpen(false)}>
            <Icons.Users size={19} /> Enter room code
          </Link>
          <div className="mobile-nav-links">{renderNavLinks(true)}</div>
          <div className="mobile-nav-account">
            {!loading && user ? (
              <>
                <Link href="/dashboard" onClick={() => setMenuOpen(false)}>Dashboard</Link>
                <Link href="/profile" onClick={() => setMenuOpen(false)}>Profile</Link>
              </>
            ) : (
              <>
                <Link href="/login" onClick={() => setMenuOpen(false)}>Login</Link>
                <Link href="/signup" onClick={() => setMenuOpen(false)}>Create account</Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

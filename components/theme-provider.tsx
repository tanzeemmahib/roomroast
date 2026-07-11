"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import {
  DEFAULT_ROOM_THEME,
  readThemePreference,
  saveThemePreference,
  type RoomTheme,
} from "@/lib/theme";

type ThemeContextValue = {
  theme: RoomTheme;
  setTheme: (theme: RoomTheme) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [theme, setThemeState] = useState<RoomTheme>(DEFAULT_ROOM_THEME);

  useEffect(() => {
    const timer = window.setTimeout(() => setThemeState(readThemePreference(window.localStorage)), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    // The public landing page always carries the core Inferno identity.
    const appliedTheme = pathname === "/" ? DEFAULT_ROOM_THEME : theme;
    document.documentElement.dataset.theme = appliedTheme;
  }, [pathname, theme]);

  const setTheme = useCallback((nextTheme: RoomTheme) => {
    setThemeState(nextTheme);
    saveThemePreference(nextTheme, window.localStorage);
  }, []);

  const value = useMemo(() => ({ theme, setTheme }), [setTheme, theme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used inside ThemeProvider.");
  return value;
}

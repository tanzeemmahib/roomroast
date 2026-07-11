"use client";

import { Navbar } from "@/components/layout/navbar";

/**
 * Compatibility wrapper for product routes. Keeping one navigation component
 * prevents the landing and game shells from drifting apart on mobile.
 */
export function AppNav({ minimal = false }: { minimal?: boolean }) {
  return <Navbar minimal={minimal} />;
}

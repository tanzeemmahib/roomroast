import type { ReactNode } from "react";
import { BackgroundFx } from "./background-fx";
import { Navbar } from "./navbar";

export function AppShell({ children, wide = false, minimalNav = false }: { children: ReactNode; wide?: boolean; minimalNav?: boolean }) {
  return <main className="app-shell"><BackgroundFx /><Navbar minimal={minimalNav} /><div id="main-content" className={`app-content ${wide ? "app-content-wide" : ""}`}>{children}</div></main>;
}

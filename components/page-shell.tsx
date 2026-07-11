import { AppNav } from "./app-nav";

export function PageShell({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <main className="relative min-h-screen overflow-hidden bg-[var(--background)] text-[var(--text-primary)] transition-colors duration-200">
      <div className="soft-grid pointer-events-none absolute inset-0" />
      <div className="room-theme-line room-theme-line-top pointer-events-none absolute left-0 top-28 h-px w-2/3" />
      <div className="room-theme-line room-theme-line-bottom pointer-events-none absolute bottom-20 right-0 h-px w-1/2" />
      <AppNav />
      <div id="main-content" className={`relative z-10 mx-auto w-full px-5 pb-16 pt-5 sm:px-8 ${wide ? "max-w-7xl" : "max-w-5xl"}`}>{children}</div>
    </main>
  );
}

export function FieldLabel({ children }: { children: React.ReactNode }) {
  return <span className="mb-2 block text-xs font-black uppercase tracking-[.16em] text-white/38">{children}</span>;
}

export const inputClass = "focus-ring w-full rounded-2xl border border-white/10 bg-black/25 px-4 py-3.5 text-white outline-none transition placeholder:text-white/25 hover:border-white/20 focus:border-orange-400/60";

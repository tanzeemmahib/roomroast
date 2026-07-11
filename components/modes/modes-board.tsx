"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Icons } from "@/components/ui/icons";
import { GAME_MODES, type GameModeCategory } from "@/lib/game/modes";
import type { GameMode } from "@/lib/types";

const filters: Array<"all" | GameModeCategory> = ["all", "casual", "competitive", "chaos"];

export function ModesBoard() {
  const [filter, setFilter] = useState<"all" | GameModeCategory>("all");
  const [selectedMode, setSelectedMode] = useState<GameMode>("classic");

  const visibleModes = useMemo(
    () => GAME_MODES.filter((mode) => filter === "all" || mode.category === filter),
    [filter],
  );
  const selected = GAME_MODES.find((mode) => mode.id === selectedMode) ?? GAME_MODES[0];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section>
        <div className="mb-5 flex flex-wrap gap-2">
          {filters.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setFilter(item)}
              className={`focus-ring rounded-[14px] border px-4 py-2 text-sm font-black capitalize transition ${
                filter === item ? "border-orange-300/60 bg-orange-400/12 text-orange-100" : "border-white/10 bg-white/5 text-white/55 hover:bg-white/10 hover:text-white"
              }`}
            >
              {item === "all" ? "All modes" : item}
            </button>
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {visibleModes.map((mode, index) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setSelectedMode(mode.id)}
              aria-pressed={selectedMode === mode.id}
              className={`hud-cut-corner animate-pop min-h-60 border p-5 text-left transition duration-250 ${
                selectedMode === mode.id
                  ? "border-orange-300/70 bg-orange-400/12 shadow-[0_18px_46px_rgba(255,107,53,.14)]"
                  : "border-white/10 bg-[#11131d] hover:-translate-y-1 hover:border-white/22 hover:bg-[#171924]"
              }`}
              style={{ animationDelay: `${index * 45}ms`, "--accent": mode.accent } as CSSProperties}
            >
              <span className="flex items-start justify-between gap-3">
                <span className="grid h-12 w-12 place-items-center rounded-[15px] border border-white/10 bg-black/25 text-xs font-black" style={{ color: mode.accent }}>
                  {mode.icon}
                </span>
                <span className="flex gap-2">
                  {mode.badges?.map((badge) => (
                    <span key={badge} className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-black uppercase tracking-[.12em] text-white/48">
                      {badge}
                    </span>
                  ))}
                  {selectedMode === mode.id && <Icons.Check className="text-orange-200" size={18} />}
                </span>
              </span>
              <strong className="mt-5 block text-xl font-black text-white">{mode.name}</strong>
              <small className="mt-2 block text-sm font-bold leading-relaxed" style={{ color: mode.accent }}>
                {mode.tagline}
              </small>
              <p className="mt-3 text-sm leading-relaxed text-white/50">{mode.description}</p>
              <span className="mt-5 flex items-center justify-between border-t border-white/8 pt-4 text-xs font-black uppercase tracking-[.14em] text-white/35">
                {mode.category}
                <span>{mode.availableForGuest ? "Guest ready" : "Account only"}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <aside className="scoreboard-panel hud-cut-corner hud-bracketed sticky top-6 self-start p-5">
        <span className="text-xs font-black uppercase tracking-[.18em] text-orange-200">Selected mode</span>
        <div className="mt-4 flex items-center gap-3">
          <span className="grid h-14 w-14 place-items-center rounded-[16px] border border-white/10 bg-black/25 text-sm font-black" style={{ color: selected.accent }}>
            {selected.icon}
          </span>
          <div>
            <h2 className="text-2xl font-black text-white">{selected.name}</h2>
            <p className="text-sm text-white/45">{selected.tagline}</p>
          </div>
        </div>
        <div className="reward-bar mt-5 h-2">
          <div key={selected.id} className="reward-bar-fill" style={{ width: `${selected.category === "chaos" ? 92 : selected.category === "competitive" ? 74 : 58}%`, background: selected.accent }} />
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-2">
          <Stat label="Rules" value={selected.rules.length} />
          <Stat label="Modifiers" value={selected.modifiers.length} />
        </dl>
        <div className="mt-5">
          <h3 className="text-sm font-black uppercase tracking-[.16em] text-white/35">Rules</h3>
          <ul className="mt-3 grid gap-2">
            {selected.rules.map((rule) => (
              <li key={rule} className="flex gap-2 text-sm text-white/64">
                <Icons.Check className="mt-0.5 shrink-0 text-teal-200" size={15} />
                {rule}
              </li>
            ))}
          </ul>
        </div>
        <div className="mt-5 rounded-[18px] border border-white/8 bg-white/[.035] p-4">
          <small className="block text-xs font-black uppercase tracking-[.16em] text-white/35">Scoring</small>
          <p className="mt-2 text-sm leading-relaxed text-white/58">{selected.scoringModel}</p>
        </div>
        <Link href={`/host?mode=${selected.id}`} className="glow-button focus-ring mt-5 inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-[16px] bg-gradient-to-r from-orange-500 to-yellow-300 px-5 font-black text-black">
          Host {selected.name} <Icons.ArrowRight size={17} />
        </Link>
      </aside>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-[15px] border border-white/8 bg-white/[.035] p-3">
      <small className="block text-[10px] font-black uppercase tracking-[.14em] text-white/30">{label}</small>
      <strong className="mono-font mt-1 block text-xl font-black text-white">
        <AnimatedNumber value={value} duration={220} />
      </strong>
    </div>
  );
}

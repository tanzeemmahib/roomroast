import type { Metadata } from "next";
import { TinyPill } from "@/components/brand";
import { ModesBoard } from "@/components/modes/modes-board";
import { PageShell } from "@/components/page-shell";

export const metadata: Metadata = { title: "Game modes · RoomRoast", description: "Explore RoomRoast game modes and scoring rules." };

export default function ModesPage() {
  return (
    <PageShell wide>
      <div className="mb-8">
        <TinyPill color="violet">Game modes</TinyPill>
        <h1 className="display-font mt-5 text-5xl font-black leading-none sm:text-7xl">
          PICK YOUR <span className="text-violet-300">RULESET.</span>
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-white/60">
          Classic quiz energy, speed pressure, team rooms, survival stakes, and the Wild/Chaos systems that make RoomRoast feel like a party game.
        </p>
      </div>
      <ModesBoard />
    </PageShell>
  );
}

import Link from "next/link";
import { RoomRoastLogo } from "@/components/brand/roomroast-logo";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="focus-ring inline-flex items-center gap-2.5 rounded-xl" aria-label="RoomRoast home">
      <span className={`brand-lockup${compact ? " brand-lockup-compact" : ""}`} aria-hidden="true">
        <RoomRoastLogo decorative sizes={compact ? "44px" : "190px"} />
      </span>
    </Link>
  );
}

export function TinyPill({ children, color = "violet" }: { children: React.ReactNode; color?: "violet" | "orange" | "mint" }) {
  const colors = {
    violet: "border-violet-400/25 bg-violet-400/10 text-violet-200",
    orange: "border-orange-400/25 bg-orange-400/10 text-orange-200",
    mint: "border-teal-400/25 bg-teal-400/10 text-teal-200",
  };
  return <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-[.16em] ${colors[color]}`}>{children}</span>;
}

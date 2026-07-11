import type { CSSProperties } from "react";
import { Icons } from "@/components/ui/icons";
import { LogoArt } from "@/components/ui/logo-art";

const features = [
  { label: "Live rooms", detail: "Open tables instantly", icon: Icons.Wifi, tone: "cyan", x: "4%", y: "19%", delay: "-1s" },
  { label: "AI round forge", detail: "Prompts into packs", icon: Icons.Wand, tone: "violet", x: "62%", y: "14%", delay: "-3.2s" },
  { label: "Roast guard", detail: "Friendly fire only", icon: Icons.Shield, tone: "ember", x: "3%", y: "70%", delay: "-4.7s" },
  { label: "Quick-sync play", detail: "Low-lag room flow", icon: Icons.Zap, tone: "cyan", x: "60%", y: "73%", delay: "-2.1s" },
] as const;

export function AuthOrbitVisual() {
  return (
    <section className="auth-visual" aria-label="Enter the RoomRoast arena">
      <div className="auth-visual-brand"><LogoArt /><span>THE QUIZ ARENA</span></div>
      <div className="auth-orbit-stage">
        <div className="auth-orbit-ring auth-orbit-ring-outer" />
        <div className="auth-orbit-ring auth-orbit-ring-inner" />
        <div className="auth-core-halo" />
        <div className="auth-core">
          <span className="auth-core-flame"><Icons.Flame size={39} /></span>
          <strong>ROAST<br />CORE</strong>
          <small>ARENA ONLINE</small>
        </div>
        {features.map(({ label, detail, icon: Icon, tone, x, y, delay }, index) => (
          <article className={`auth-float-card auth-float-${tone}`} style={{ "--float-x": x, "--float-y": y, "--float-delay": delay } as CSSProperties} key={label}>
            <span><Icon size={19} /></span>
            <p><strong>{label}</strong><small>{detail}</small></p>
            <b>0{index + 1}</b>
          </article>
        ))}
        <div className="auth-orbit-dot auth-orbit-dot-one" />
        <div className="auth-orbit-dot auth-orbit-dot-two" />
      </div>
      <div className="auth-visual-caption"><i /><span>Lobby uplink ready</span><b>Live sync</b></div>
    </section>
  );
}

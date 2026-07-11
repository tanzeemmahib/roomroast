import type { ReactNode } from "react";
import { Icons } from "@/components/ui/icons";

export function AuthCard({ eyebrow, title, subtitle, children, footer, size = "default" }: { eyebrow: string; title: string; subtitle: string; children: ReactNode; footer?: ReactNode; size?: "default" | "wide" }) {
  return (
    <div className={`auth-card auth-card-${size}`}>
      <div className="auth-card-glow" aria-hidden="true" />
      <header className="auth-card-header">
        <span className="auth-card-eyebrow"><Icons.Flame size={14} /> {eyebrow}</span>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </header>
      {children}
      {footer && <footer className="auth-card-footer">{footer}</footer>}
    </div>
  );
}

import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";

export function Eyebrow({ children, tone = "ember" }: { children: ReactNode; tone?: "ember" | "cyan" | "violet" }) {
  return <span className={`eyebrow eyebrow-${tone}`}>{children}</span>;
}

export function Panel({ children, className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`panel ${className}`} {...props}>{children}</div>;
}

export function Button({ children, className = "", variant = "primary", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger" }) {
  return <button className={`button button-${variant} ${className}`} {...props}>{children}</button>;
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return <label className="field"><span className="field-label">{label}</span>{children}{error ? <span className="field-error" role="alert">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}</label>;
}

export const controlClass = "control";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Icons } from "@/components/ui/icons";

type GlowButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  loading?: boolean;
  loadingLabel?: string;
  icon?: ReactNode;
  variant?: "primary" | "secondary" | "danger";
};

export function GlowButton({ children, loading = false, loadingLabel = "Working…", icon, variant = "primary", className = "", disabled, ...props }: GlowButtonProps) {
  return (
    <button className={`auth-button auth-button-${variant} ${className}`} disabled={disabled || loading} aria-busy={loading} {...props}>
      {loading ? <Icons.Loader className="auth-spinner" size={19} /> : icon}
      <span>{loading ? loadingLabel : children}</span>
      {!loading && variant === "primary" && <Icons.ArrowRight className="auth-button-arrow" size={18} />}
    </button>
  );
}

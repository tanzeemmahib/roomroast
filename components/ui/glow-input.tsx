"use client";

import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from "react";

type GlowInputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  icon?: ReactNode;
  error?: string;
  hint?: string;
  suffix?: ReactNode;
};

export const GlowInput = forwardRef<HTMLInputElement, GlowInputProps>(function GlowInput(
  { label, icon, error, hint, suffix, id: suppliedId, className = "", ...props },
  ref,
) {
  const generatedId = useId();
  const id = suppliedId ?? generatedId;
  const descriptionId = `${id}-description`;

  return (
    <div className={`glow-field ${error ? "glow-field-error" : ""} ${className}`}>
      <label htmlFor={id}>{label}</label>
      <div className="glow-input-wrap">
        {icon && <span className="glow-input-icon" aria-hidden="true">{icon}</span>}
        <input
          ref={ref}
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={error || hint ? descriptionId : undefined}
          {...props}
        />
        {suffix && <span className="glow-input-suffix">{suffix}</span>}
      </div>
      {(error || hint) && <p id={descriptionId} className={error ? "glow-field-message error" : "glow-field-message"} role={error ? "alert" : undefined}>{error ?? hint}</p>}
    </div>
  );
});

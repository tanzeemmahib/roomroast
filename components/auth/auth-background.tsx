import type { CSSProperties } from "react";

const particles = Array.from({ length: 24 }, (_, index) => ({
  left: (index * 41 + 9) % 97,
  top: (index * 59 + 7) % 91,
  delay: -(index % 9) * 0.73,
  duration: 6 + (index % 5),
}));

export function AuthBackground() {
  return (
    <div className="auth-background" aria-hidden="true">
      <div className="auth-grid" />
      <div className="auth-aurora auth-aurora-ember" />
      <div className="auth-aurora auth-aurora-cyan" />
      <div className="auth-aurora auth-aurora-violet" />
      <div className="auth-streak auth-streak-one" />
      <div className="auth-streak auth-streak-two" />
      <div className="auth-particles">
        {particles.map((particle, index) => <i key={index} style={{ "--particle-left": `${particle.left}%`, "--particle-top": `${particle.top}%`, "--particle-delay": `${particle.delay}s`, "--particle-duration": `${particle.duration}s` } as CSSProperties} />)}
      </div>
      <div className="auth-vignette" />
    </div>
  );
}

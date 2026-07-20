import type { CSSProperties } from "react";
import styles from "./auth.module.css";

const embers = Array.from({ length: 8 }, (_, index) => ({
  left: (index * 41 + 9) % 97,
  top: (index * 59 + 7) % 91,
  delay: -(index % 5) * 1.1,
  duration: 7 + (index % 4),
}));

export function AuthBackground() {
  return (
    <div className={styles.background} aria-hidden="true">
      <div className={styles.backgroundGlow} />
      {embers.map((ember, index) => (
        <i
          className={styles.ember}
          key={index}
          style={{
            "--ember-left": `${ember.left}%`,
            "--ember-top": `${ember.top}%`,
            "--ember-delay": `${ember.delay}s`,
            "--ember-duration": `${ember.duration}s`,
          } as CSSProperties}
        />
      ))}
    </div>
  );
}

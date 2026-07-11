"use client";

import { Icons } from "@/components/ui/icons";
import { ROOM_THEMES, type RoomTheme } from "@/lib/theme";
import styles from "./theme-selector.module.css";

export function ThemeSelector({
  value,
  onChange,
  label = "Choose a room theme",
}: {
  value: RoomTheme;
  onChange: (theme: RoomTheme) => void;
  label?: string;
}) {
  return (
    <div className={styles.selector} role="radiogroup" aria-label={label}>
      {ROOM_THEMES.map((theme) => {
        const selected = value === theme.id;
        return (
          <button
            key={theme.id}
            type="button"
            role="radio"
            aria-checked={selected}
            data-theme={theme.id}
            className={`${styles.option} ${selected ? styles.selected : ""}`}
            onClick={() => onChange(theme.id)}
          >
            <span className={styles.swatches} aria-hidden="true">
              {theme.colors.map((color) => (
                <i key={color} className={styles.swatch} style={{ background: color }} />
              ))}
            </span>
            {selected && (
              <span className={styles.check} aria-hidden="true">
                <Icons.Check size={15} />
              </span>
            )}
            <strong className={styles.name}>{theme.shortName}</strong>
            <span className={styles.motif}>{theme.motif}</span>
            <small className={styles.description}>{theme.description}</small>
          </button>
        );
      })}
    </div>
  );
}

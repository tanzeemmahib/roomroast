import { Icons } from "@/components/ui/icons";
import { getPasswordStrength, passwordChecks } from "@/lib/auth";
import styles from "./auth.module.css";

export function PasswordStrength({ password }: { password: string }) {
  const strength = getPasswordStrength(password);
  return (
    <div className={styles.strength} aria-live="polite">
      <div className={styles.strengthTitle}><span>Password strength</span><strong>{password ? strength.level : "Start typing"}</strong></div>
      <div className={styles.strengthTrack} role="progressbar" aria-label="Password strength" aria-valuemin={0} aria-valuemax={100} aria-valuenow={strength.percent}><i style={{ width: `${strength.percent}%` }} /></div>
      <ul>
        {passwordChecks.map((check) => {
          const passed = check.test(password);
          return <li className={passed ? styles.strengthPassed : ""} key={check.key}>{passed ? <Icons.Check size={13} /> : <span />} {check.label}</li>;
        })}
      </ul>
    </div>
  );
}

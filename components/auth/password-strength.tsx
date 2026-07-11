import { Icons } from "@/components/ui/icons";
import { getPasswordStrength, passwordChecks } from "@/lib/auth";

export function PasswordStrength({ password }: { password: string }) {
  const strength = getPasswordStrength(password);
  return (
    <div className={`password-strength password-strength-${strength.level.toLowerCase()}`} aria-live="polite">
      <div className="password-strength-title"><span>Password strength</span><strong>{password ? strength.level : "Start typing"}</strong></div>
      <div className="password-strength-track" aria-hidden="true"><i style={{ width: `${strength.percent}%` }} /></div>
      <ul>
        {passwordChecks.map((check) => {
          const passed = check.test(password);
          return <li className={passed ? "passed" : ""} key={check.key}>{passed ? <Icons.Check size={13} /> : <span />} {check.label}</li>;
        })}
      </ul>
    </div>
  );
}

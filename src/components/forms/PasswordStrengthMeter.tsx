import { CheckCircle2, Circle } from 'lucide-react';
import {
  evaluatePasswordStrength,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '@/lib/password';
import { cn } from '@/lib/utils';

interface PasswordStrengthMeterProps {
  password: string;
}

export function PasswordStrengthMeter({ password }: PasswordStrengthMeterProps) {
  const result = evaluatePasswordStrength(password);

  const barColors: Record<number, string> = {
    0: 'bg-danger',
    1: 'bg-danger',
    2: 'bg-warning',
    3: 'bg-info',
    4: 'bg-success',
  };

  const rules = [
    {
      ok: result.checks.minLength && result.checks.maxLength,
      label: `${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} characters (required)`,
    },
    { ok: result.checks.hasLetter, label: 'At least one letter (required)' },
    { ok: result.checks.hasNumber, label: 'At least one number (required)' },
    { ok: result.checks.hasUppercase, label: 'Uppercase letter (recommended)' },
    { ok: result.checks.hasSpecial, label: 'Special character (recommended)' },
  ];

  return (
    <div className="space-y-2 rounded-input border border-border bg-slate-50 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-muted-foreground">Password strength</span>
        <span
          className={cn(
            'font-semibold',
            result.score >= 3
              ? 'text-success'
              : result.score === 2
                ? 'text-warning'
                : 'text-danger',
          )}
        >
          {password ? result.label : 'Enter password'}
        </span>
      </div>
      <div className="grid grid-cols-5 gap-1">
        {[0, 1, 2, 3, 4].map((seg) => (
          <div
            key={seg}
            className={cn(
              'h-1.5 rounded-full transition-colors',
              password && seg <= result.score ? barColors[result.score] : 'bg-slate-200',
            )}
          />
        ))}
      </div>
      <ul className="grid grid-cols-1 gap-1 pt-1 text-[11px] sm:grid-cols-2">
        {rules.map((r) => (
          <li
            key={r.label}
            className={cn(
              'flex items-center gap-1.5',
              r.ok ? 'text-success' : 'text-muted-foreground',
            )}
          >
            {r.ok ? (
              <CheckCircle2 className="h-3 w-3 shrink-0" />
            ) : (
              <Circle className="h-3 w-3 shrink-0" />
            )}
            <span>{r.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

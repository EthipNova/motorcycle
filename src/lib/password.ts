export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 72;

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Very Weak' | 'Weak' | 'Fair' | 'Strong' | 'Very Strong';
  meetsRequirements: boolean;
  checks: {
    minLength: boolean;
    maxLength: boolean;
    hasLetter: boolean;
    hasNumber: boolean;
    hasUppercase: boolean;
    hasSpecial: boolean;
  };
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const checks = {
    minLength: password.length >= PASSWORD_MIN_LENGTH,
    maxLength: password.length <= PASSWORD_MAX_LENGTH,
    hasLetter: /[A-Za-z]/.test(password),
    hasNumber: /\d/.test(password),
    hasUppercase: /[A-Z]/.test(password),
    hasSpecial: /[^A-Za-z0-9]/.test(password),
  };

  const meetsRequirements =
    checks.minLength && checks.maxLength && checks.hasLetter && checks.hasNumber;

  let score: 0 | 1 | 2 | 3 | 4 = 0;
  if (!password) {
    score = 0;
  } else if (!meetsRequirements) {
    score = password.length >= 6 && (checks.hasLetter || checks.hasNumber) ? 1 : 0;
  } else {
    let bonus = 0;
    if (checks.hasUppercase) bonus += 1;
    if (checks.hasSpecial) bonus += 1;
    if (password.length >= 14) bonus += 1;
    score = bonus >= 2 ? 4 : bonus === 1 ? 3 : 2;
  }

  const labels: Record<PasswordStrengthResult['score'], PasswordStrengthResult['label']> = {
    0: 'Very Weak',
    1: 'Weak',
    2: 'Fair',
    3: 'Strong',
    4: 'Very Strong',
  };

  return {
    score,
    label: labels[score],
    meetsRequirements,
    checks,
  };
}

export function getPasswordValidationError(password: string): string | null {
  if (!password) return 'Password is required.';
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Password must be at most ${PASSWORD_MAX_LENGTH} characters.`;
  }
  if (!/[A-Za-z]/.test(password)) {
    return 'Password must contain at least one letter.';
  }
  if (!/\d/.test(password)) {
    return 'Password must contain at least one number.';
  }
  return null;
}

export function isPasswordStrong(password: string): boolean {
  return evaluatePasswordStrength(password).meetsRequirements;
}

/**
 * The password rule, matching the Supabase Auth settings (Authentication → Sign In / Providers → Email):
 * at least 8 characters with a lowercase letter, an uppercase letter and a digit. Checked in the app so people see
 * what's missing while they type, instead of a rejection after they submit.
 */
export const PASSWORD_MIN_LENGTH = 8;

/** What the password still needs, in plain words; empty when it passes */
export function passwordMissing(password: string): string[] {
  const missing: string[] = [];
  if (password.length < PASSWORD_MIN_LENGTH) {
    const left = PASSWORD_MIN_LENGTH - password.length;
    missing.push(`${left} more character${left === 1 ? '' : 's'}`);
  }
  if (!/[a-z]/.test(password)) missing.push('a lowercase letter');
  if (!/[A-Z]/.test(password)) missing.push('an uppercase letter');
  if (!/[0-9]/.test(password)) missing.push('a number');
  return missing;
}

export function passwordOk(password: string) {
  return passwordMissing(password).length === 0;
}

/** "Add 3 more characters and a number." */
export function passwordHint(password: string) {
  const missing = passwordMissing(password);
  if (missing.length === 0) return '';
  const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)}`;
  return `Add ${list}.`;
}

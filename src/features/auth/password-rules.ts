export const PASSWORD_MIN = 8;

/** What's wrong with a new password typed twice, or undefined. The database checks the length too (check_new_password). */
export function passwordProblem(password: string, again: string): string | undefined {
  if (password.length < PASSWORD_MIN) return `The password needs at least ${PASSWORD_MIN} characters.`;
  if (!password.trim()) return 'The password can’t be only spaces.';
  if (password !== again) return 'The two passwords don’t match.';
  return undefined;
}

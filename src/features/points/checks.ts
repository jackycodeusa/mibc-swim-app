/** Checks for an instructor points entry, shared by the manager's form and both backends. */

/** Largest number of points one entry can add or take away. */
export const POINTS_MAX = 1000;
export const POINTS_REASON_MAX = 200;

/** "12", "-3" or "2.5" as typed, or NaN for anything else ("1e21", "0x10", "abc"). */
export function parsePoints(text: string) {
  const t = text.trim();
  return /^-?\d{1,4}(\.\d)?$/.test(t) ? Number(t) : Number.NaN;
}

/** What's wrong with a points entry, or undefined. */
export function checkPointEntry(input: { points: number; reason: string; earnedOn: string }): string | undefined {
  if (!Number.isFinite(input.points) || input.points === 0 || Math.abs(input.points) > POINTS_MAX) {
    return `Enter points from -${POINTS_MAX} to ${POINTS_MAX} (use a minus sign to take points away).`;
  }
  if (Math.round(input.points * 10) !== input.points * 10) return 'Use at most one decimal place, like 2.5.';
  if (!input.reason.trim()) return 'Say what the points are for.';
  if (input.reason.trim().length > POINTS_REASON_MAX) return `Keep the reason under ${POINTS_REASON_MAX} characters.`;
  const d = new Date(`${input.earnedOn}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.earnedOn) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== input.earnedOn) {
    return 'Enter the date the points were earned as YYYY-MM-DD.';
  }
  return undefined;
}

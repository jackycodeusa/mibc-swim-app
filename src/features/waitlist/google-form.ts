/**
 * Read the club's Google Form waitlist responses. Works with rows from the
 * form's response sheet (fetched by the google-waitlist function) or text
 * copied from it (tabs) or a CSV download. The header row says which column is
 * which, so the form's questions can be worded in any order.
 */
import type { WaitlistEntry } from '@/types/booking';

export type WaitlistImportRow = Omit<WaitlistEntry, 'id' | 'status' | 'updatedAt'>;

/** Which header words mean which field. First match wins. */
const COLUMNS: [keyof WaitlistImportRow | 'swimmerFirst' | 'swimmerLast' | 'swimmerBirth', RegExp][] = [
  ['submittedAt', /time ?stamp|submitted/i],
  ['email', /e-?mail/i],
  ['phone', /phone|cell|mobile/i],
  ['memberId', /member(ship)? ?(number|#|no|id)|member/i],
  // Whole word only, so "Message" or "Language" isn't read as the age.
  ['swimmerAge', /\bage\b/i],
  ['swimmerBirth', /birth|\bdob\b/i],
  ['level', /level|ability|experience/i],
  ['wants', /recurring|weekly|one.?time|type of lesson|lesson type/i],
  ['preferredTimes', /day|time|availab/i],
  ['swimmerFirst', /(child|swimmer|student).*first/i],
  ['swimmerLast', /(child|swimmer|student).*last/i],
  ['swimmerName', /child|swimmer|student/i],
  ['parentName', /parent|guardian|your name|^name$/i],
  ['notes', /note|comment|anything else|medical|question/i],
];

/** Split CSV or tab-separated text into rows, handling quoted cells. */
export function splitTable(pasted: string): string[][] {
  // Excel starts a CSV file with an invisible mark (BOM), which isn't part of the first heading.
  const text = pasted.replace(/^\uFEFF/, '');
  // The heading row decides: a tab typed inside one answer doesn't make a CSV tab-separated.
  const tab = text.trimStart().split(/[\r\n]/, 1)[0].includes('\t');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === (tab ? '\t' : ',')) {
      row.push(cell);
      cell = '';
    }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some(Boolean));
}

/**
 * The form's timestamp ("11/2/2026 10:04:00", in the sheet's time zone) or an
 * ISO date. Undefined when it's missing or not a real date (13/45/2026, a
 * day-first 31/12/2026, 0/0/0000): the line is ordered by it, so a made-up
 * date must never move anyone up or down.
 */
function toDate(value: string): string | undefined {
  const us = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([AP])\.?M\.?)?)?$/i);
  if (us) {
    const [, mo, d, y, hour = '0', mi = '0', sec = '0', half] = us;
    // A column shown with AM and PM: 12 AM is 0:00 and 12 PM is 12:00.
    const h = !half ? +hour : +hour > 12 || +hour < 1 ? NaN : (+hour % 12) + (/p/i.test(half) ? 12 : 0);
    const at = new Date(+y, +mo - 1, +d, h, +mi, +sec);
    const real =
      at.getFullYear() === +y && at.getMonth() === +mo - 1 && at.getDate() === +d && h < 24 && +mi < 60 && +sec < 60;
    return real && sensibleYear(+y) ? at.toISOString() : undefined;
  }
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return undefined;
  const t = Date.parse(value);
  return Number.isNaN(t) || !sensibleYear(new Date(t).getFullYear()) ? undefined : new Date(t).toISOString();
}
/**
 * A swimmer's age from a date of birth ("3/4/2019" or "2019-03-04"), or a
 * plain number if that's what was typed. NaN when it can't be read.
 */
function ageFromBirth(value: string): number {
  if (/^\d{1,2}$/.test(value)) return Number(value);
  const us = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const [y, m, d] = us ? [+us[3], +us[1], +us[2]] : iso ? [+iso[1], +iso[2], +iso[3]] : [NaN, NaN, NaN];
  if (!Number.isFinite(y) || m < 1 || m > 12 || d < 1 || d > 31) return NaN;
  const now = new Date();
  const hadBirthday = now.getMonth() + 1 > m || (now.getMonth() + 1 === m && now.getDate() >= d);
  return now.getFullYear() - y - (hadBirthday ? 0 : 1);
}

const sensibleYear = (y: number) => y >= 2000 && y <= new Date().getFullYear() + 1;

function toWants(value = ''): WaitlistImportRow['wants'] {
  const v = value.toLowerCase();
  const weekly = /recurring|weekly|regular|ongoing/.test(v);
  const once = /one.?time|once|drop.?in|single/.test(v);
  return weekly && !once ? 'recurring' : once && !weekly ? 'one-time' : 'either';
}

/** Turn the response sheet's rows (header first) into waitlist entries. Rows without a swimmer or parent are skipped. */
export function parseFormResponses(rows: string[][]): WaitlistImportRow[] {
  return readFormResponses(rows).rows;
}

/**
 * The responses in a pasted or downloaded sheet, plus how many were left out
 * because their timestamp is missing or isn't a real date.
 */
export function readFormResponses(rows: string[][]): { rows: WaitlistImportRow[]; badDates: number } {
  if (rows.length < 2) return { rows: [], badDates: 0 };
  const header = rows[0];
  const at: Partial<Record<(typeof COLUMNS)[number][0], number>> = {};
  header.forEach((h, i) => {
    const hit = COLUMNS.find(([key, re]) => at[key] === undefined && re.test(h));
    if (hit) at[hit[0]] = i;
  });
  const get = (r: string[], key: (typeof COLUMNS)[number][0]) => (at[key] === undefined ? '' : (r[at[key]!] ?? '').trim());
  let badDates = 0;
  const parsed = rows.slice(1).flatMap((r): WaitlistImportRow[] => {
    const swimmerName = get(r, 'swimmerName') || [get(r, 'swimmerFirst'), get(r, 'swimmerLast')].filter(Boolean).join(' ');
    const parentName = get(r, 'parentName');
    if (!swimmerName || !parentName) return [];
    const age = get(r, 'swimmerAge') ? parseInt(get(r, 'swimmerAge'), 10) : ageFromBirth(get(r, 'swimmerBirth'));
    const submittedAt = toDate(get(r, 'submittedAt'));
    if (!submittedAt) {
      badDates += 1;
      return [];
    }
    return [
      {
        submittedAt,
        source: 'google-form',
        parentName,
        email: get(r, 'email').toLowerCase() || undefined,
        phone: get(r, 'phone') || undefined,
        memberId: get(r, 'memberId').toUpperCase() || undefined,
        swimmerName,
        swimmerAge: Number.isFinite(age) && age > 0 && age < 100 ? age : undefined,
        level: get(r, 'level') || undefined,
        wants: toWants(get(r, 'wants')),
        preferredTimes: get(r, 'preferredTimes') || undefined,
        notes: get(r, 'notes') || undefined,
      },
    ];
  });
  return { rows: parsed, badDates };
}

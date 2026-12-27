/**
 * The club records as plain tables: one for lessons, lesson records,
 * families, swimmers and instructors. Used in two places so they always match:
 *
 * - the app's "Download Excel" button (src/features/records/), and
 * - the google-sync Edge Function, which keeps the club's Google Sheet current.
 *
 * No imports on purpose: this file runs in the app and in Supabase Edge
 * Functions (Deno). The shapes below match src/types/booking.ts.
 */

type Level = 'beginner' | 'intermediate' | 'advanced' | 'swim-team';

export interface RecordSources {
  instructors: {
    id: string;
    name: string;
    gender: string;
    yearsExperience: number;
    bio: string;
    preferredAges: { min: number; max: number };
    levelsTaught: Level[];
    active: boolean;
    tier?: string;
  }[];
  families: { id: string; memberId: string; guardianName: string; email: string; phone: string; preferredInstructorGender?: string }[];
  swimmers: {
    id: string;
    familyId: string;
    name: string;
    pronouns?: string;
    age: number;
    parentEstimatedLevel: Level;
    assessedLevel?: Level;
    experience: string;
    goals: string;
    assignedInstructorId?: string;
    onWaitlist: boolean;
  }[];
  slots: {
    id: string;
    instructorId: string;
    start: string;
    lengthMinutes: number;
    bookingType: string;
    recurrence?: { weekday: string; startDate: string; endDate?: string; exceptions?: Record<string, string | null> };
    status: string;
    note?: string;
  }[];
  requests: {
    id: string;
    familyId: string;
    swimmerId: string;
    slotId?: string;
    instructorId?: string;
    path: string;
    bookingType: string;
    lengthMinutes: number;
    status: string;
    paidAt?: string;
    paymentRef?: string;
    amountCents?: number;
    createdAt: string;
  }[];
  lessonRecords: {
    id: string;
    requestId: string;
    swimmerId: string;
    instructorId?: string;
    lessonAt: string;
    lengthMinutes: number;
    attendance: string;
    levelWorkedOn: Level;
    skills: string[];
    notes: string;
    filledAt: string;
    signedName?: string;
    signedAt?: string;
    signedVia?: string;
    disputedAt?: string;
    disputeReason?: string;
    voucherId?: string;
  }[];
  /** Lessons charged to club member accounts (when the database has them). */
  charges?: {
    familyId: string;
    memberId: string;
    requestId: string;
    lessonAt?: string;
    amountCents: number;
    description: string;
    billingMonth: string;
    status: string;
    createdAt: string;
  }[];
}

export type Cell = string | number;
export interface RecordTable {
  /** Sheet (tab) name. */
  name: string;
  header: string[];
  rows: Cell[][];
  /** Column widths in characters, for the Excel file. */
  widths: number[];
}

export const LEVEL_NAMES: Record<string, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  'swim-team': 'Swim team',
};

export const GENDER_NAMES: Record<string, string> = {
  female: 'Female',
  male: 'Male',
  nonbinary: 'Nonbinary',
  unspecified: 'Prefer not to say',
};

/** A family's preferred instructor gender, in words. */
export function preferredGenderText(gender?: string): string {
  if (!gender || gender === 'unspecified') return 'No preference';
  return GENDER_NAMES[gender] ?? gender;
}

export const TIER_NAMES: Record<string, string> = {
  junior: 'Junior Instructor',
  director: 'Aquatics Director',
  coordinator: 'Aquatics Coordinator',
};

export const STATUS_NAMES: Record<string, string> = {
  pending: 'Waiting for review',
  approved: 'Approved, not paid',
  denied: 'Denied',
  confirmed: 'Booked',
  cancelled: 'Cancelled',
};

const WEEKDAYS: Record<string, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2027-01-12T16:00:00" -> "Jan 12, 2027" (wall-clock, no time zone shifts). */
export function dateText(iso?: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** "2027-01-12T16:00:00" -> "4:00 PM" */
export function timeText(iso: string): string {
  const [h, min] = iso.slice(11, 16).split(':').map(Number);
  return `${h % 12 || 12}:${String(min).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Add minutes to a wall-clock ISO time, keeping it wall-clock. */
export function addMinutes(iso: string, minutes: number): string {
  const [date, time = '00:00:00'] = iso.slice(0, 19).split('T');
  const [y, m, d] = date.split('-').map(Number);
  const [h, min, s = 0] = time.split(':').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d, h, min + minutes, s));
  return t.toISOString().slice(0, 19);
}

/** Date formatters are slow to make, and a big export needs one for every row: keep each. */
const formatters = new Map<string, Intl.DateTimeFormat>();
function pacificFormat(locale: string, options: Intl.DateTimeFormatOptions) {
  const made = formatters.get(locale);
  if (made) return made;
  const format = new Intl.DateTimeFormat(locale, { timeZone: 'America/Los_Angeles', ...options });
  formatters.set(locale, format);
  return format;
}

/** A UTC timestamp (e.g. paid_at) as a Pacific date, "Dec 12, 2026". */
export function pacificDate(iso?: string): string {
  if (!iso) return '';
  try {
    return pacificFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso));
  } catch {
    return dateText(iso);
  }
}

/** A UTC timestamp as a Pacific date key, "2026-12-12" (for file names). */
export function pacificDayKey(iso: string): string {
  try {
    return pacificFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function money(cents?: number): string {
  return cents === undefined || cents === null ? '' : `$${(cents / 100).toFixed(2)}`;
}

/** "One-time" or "Every Tuesday until Mar 11, 2027" */
export function repeatsText(slot?: RecordSources['slots'][number]): string {
  if (!slot || slot.bookingType !== 'recurring') return 'One-time';
  const r = slot.recurrence;
  if (!r) return 'Weekly';
  return `Every ${WEEKDAYS[r.weekday] ?? r.weekday}${r.endDate ? ` until ${dateText(r.endDate)}` : ''}`;
}

/** How a lesson was paid, in plain words. */
export function paymentText(r: RecordSources['requests'][number], testMode = false): string {
  if (!r.paidAt) return r.status === 'approved' ? 'Not paid yet' : '';
  if (r.paymentRef === 'member-account') return `Charged ${money(r.amountCents)} to member account on ${pacificDate(r.paidAt)}`;
  if (r.paymentRef === 'manager') return `Marked paid by a manager on ${pacificDate(r.paidAt)}`;
  if (!r.paymentRef || r.paymentRef === 'sample') return `Sample checkout on ${pacificDate(r.paidAt)} (no card charged)`;
  return `Paid ${money(r.amountCents)} online on ${pacificDate(r.paidAt)}${testMode || r.paymentRef.startsWith('cs_test_') ? ' (Stripe test mode)' : ''}`;
}

export function swimmerLevel(s?: RecordSources['swimmers'][number]): string {
  if (!s) return '';
  return s.assessedLevel
    ? `${LEVEL_NAMES[s.assessedLevel]} (assessed)`
    : `${LEVEL_NAMES[s.parentEstimatedLevel]} (parent's estimate)`;
}

/** Rows by id, so a big club's tables don't search a whole list for every row. */
function byId<T extends { id: string }>(rows: T[]) {
  const map = new Map<string, T>();
  for (const r of rows) if (!map.has(r.id)) map.set(r.id, r);
  return (id?: string) => (id === undefined ? undefined : map.get(id));
}

/** Rows grouped by a key, in their own order. */
function groupBy<T>(rows: T[], key: (r: T) => string | undefined) {
  const map = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    if (k === undefined) continue;
    const list = map.get(k);
    if (list) list.push(r);
    else map.set(k, [r]);
  }
  return (k: string) => map.get(k) ?? [];
}

/** Build every table, newest lessons first. */
export function buildRecordTables(src: RecordSources): RecordTable[] {
  const ins = byId(src.instructors);
  const fam = byId(src.families);
  const swim = byId(src.swimmers);
  const slot = byId(src.slots);
  const swimmersOf = groupBy(src.swimmers, (s) => s.familyId);

  const lessons = [...src.requests]
    .sort((a, b) => (slot(b.slotId)?.start ?? b.createdAt).localeCompare(slot(a.slotId)?.start ?? a.createdAt))
    .map((r): Cell[] => {
      const s = slot(r.slotId);
      const sw = swim(r.swimmerId);
      const f = fam(r.familyId);
      return [
        s ? dateText(s.start) : '',
        s ? timeText(s.start) : '',
        s ? timeText(addMinutes(s.start, s.lengthMinutes)) : '',
        r.lengthMinutes,
        repeatsText(s),
        sw?.name ?? '',
        sw?.age ?? '',
        swimmerLevel(sw),
        ins(r.instructorId ?? s?.instructorId)?.name ?? 'Any instructor',
        f?.guardianName ?? '',
        f?.phone ?? '',
        f?.email ?? '',
        STATUS_NAMES[r.status] ?? r.status,
        pacificDate(r.paidAt),
        money(r.amountCents),
        paymentText(r),
        s?.note ?? '',
        r.id,
      ];
    });

  const records = [...src.lessonRecords]
    .sort((a, b) => b.lessonAt.localeCompare(a.lessonAt))
    .map((x): Cell[] => [
      dateText(x.lessonAt),
      timeText(x.lessonAt),
      swim(x.swimmerId)?.name ?? '',
      ins(x.instructorId)?.name ?? '',
      x.attendance === 'no-show' ? 'No-show' : 'Attended',
      LEVEL_NAMES[x.levelWorkedOn] ?? x.levelWorkedOn,
      x.skills.join(', '),
      x.notes,
      x.signedName ?? 'Waiting for signature',
      pacificDate(x.signedAt),
      x.signedVia === 'in-person' ? "On the coach's phone" : x.signedVia === 'family-app' ? "Parent's own phone" : '',
      x.disputedAt ? `Yes${x.disputeReason ? `: ${x.disputeReason}` : ''}` : '',
      x.voucherId ?? '',
      x.id,
    ]);

  const families = [...src.families]
    .sort((a, b) => a.guardianName.localeCompare(b.guardianName))
    .map((f): Cell[] => [
      f.memberId,
      f.guardianName,
      f.email,
      f.phone,
      swimmersOf(f.id)
        .map((s) => s.name)
        .join(', '),
      preferredGenderText(f.preferredInstructorGender),
      f.id,
    ]);

  const swimmers = [...src.swimmers]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s): Cell[] => [
      s.name,
      s.pronouns ?? '',
      s.age,
      fam(s.familyId)?.guardianName ?? '',
      LEVEL_NAMES[s.parentEstimatedLevel] ?? '',
      s.assessedLevel ? LEVEL_NAMES[s.assessedLevel] : '',
      ins(s.assignedInstructorId)?.name ?? '',
      s.onWaitlist ? 'Yes' : 'No',
      s.experience,
      s.goals,
      s.id,
    ]);

  const instructors = [...src.instructors]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((i): Cell[] => [
      i.name,
      i.active ? 'Yes' : 'No',
      TIER_NAMES[i.tier ?? 'junior'] ?? 'Junior Instructor',
      GENDER_NAMES[i.gender] ?? i.gender,
      i.yearsExperience,
      i.levelsTaught.map((l) => LEVEL_NAMES[l] ?? l).join(', '),
      `${i.preferredAges.min}–${i.preferredAges.max}`,
      i.bio,
      i.id,
    ]);

  // Roster: who teaches whom. One row per instructor and swimmer, so it grows
  // by itself when a new instructor or family is added.
  const LIVE = ['pending', 'approved', 'confirmed'];
  const TIER = TIER_NAMES;
  const rosterRow = (i: RecordSources['instructors'][number] | undefined, sw: RecordSources['swimmers'][number] | undefined, r?: RecordSources['requests'][number]): Cell[] => {
    const s = slot(r?.slotId);
    const f = fam(sw?.familyId);
    return [
      i?.name ?? 'Not matched yet',
      i ? (TIER[i.tier ?? 'junior'] ?? 'Junior Instructor') : '',
      i ? i.levelsTaught.map((l) => LEVEL_NAMES[l] ?? l).join(', ') : '',
      sw?.name ?? 'No swimmers yet',
      sw?.age ?? '',
      sw ? swimmerLevel(sw) : '',
      f?.guardianName ?? '',
      f?.memberId ?? '',
      f?.phone ?? '',
      f?.email ?? '',
      s ? `${dateText(s.start)}, ${timeText(s.start)}` : '',
      s ? repeatsText(s) : '',
      r ? (STATUS_NAMES[r.status] ?? r.status) : sw?.onWaitlist ? 'Waitlist' : '',
    ];
  };
  const liveOf = groupBy(
    src.requests.filter((r) => LIVE.includes(r.status)),
    (r) => r.instructorId ?? slot(r.slotId)?.instructorId,
  );
  const assignedTo = groupBy(src.swimmers, (s) => s.assignedInstructorId);
  const roster: Cell[][] = [];
  const paired = new Set<string>();
  for (const i of [...src.instructors].sort((a, b) => a.name.localeCompare(b.name))) {
    const theirs = liveOf(i.id);
    const booked = new Set(theirs.map((r) => r.swimmerId));
    const assigned = assignedTo(i.id).filter((s) => !booked.has(s.id));
    if (!theirs.length && !assigned.length) roster.push(rosterRow(i, undefined));
    for (const r of theirs) {
      roster.push(rosterRow(i, swim(r.swimmerId), r));
      paired.add(r.swimmerId);
    }
    for (const s of assigned) {
      roster.push(rosterRow(i, s));
      paired.add(s.id);
    }
  }
  for (const s of [...src.swimmers].sort((a, b) => a.name.localeCompare(b.name))) {
    if (!paired.has(s.id)) roster.push(rosterRow(undefined, s));
  }

  const charges = [...(src.charges ?? [])]
    .sort((a, b) => b.billingMonth.localeCompare(a.billingMonth) || a.memberId.localeCompare(b.memberId))
    .map((c): Cell[] => [
      c.billingMonth,
      c.memberId,
      fam(c.familyId)?.guardianName ?? '',
      c.description,
      c.amountCents / 100,
      c.lessonAt ? dateText(c.lessonAt) : '',
      c.status === 'billed' ? 'On statement' : 'To bill',
      pacificDate(c.createdAt),
      c.requestId,
    ]);

  return [
    {
      name: 'Roster',
      header: ['Instructor', 'Instructor role', 'Teaches', 'Swimmer', 'Age', 'Lesson level', 'Family', 'Family member ID', 'Phone', 'Email', 'Lesson time', 'Repeats', 'Status'],
      rows: roster,
      widths: [20, 20, 30, 18, 5, 22, 20, 16, 13, 24, 22, 26, 16],
    },
    ...(src.charges
      ? [
          {
            name: 'Member billing',
            header: ['Statement month', 'Member ID', 'Family', 'Charge', 'Amount ($)', 'Lesson date', 'Billing', 'Charged on', 'Booking ID'],
            rows: charges,
            widths: [15, 12, 20, 60, 10, 13, 13, 13, 12],
          },
        ]
      : []),
    {
      name: 'Lessons',
      header: ['Date', 'Start', 'End', 'Minutes', 'Repeats', 'Swimmer', 'Age', 'Level', 'Instructor', 'Parent or guardian', 'Phone', 'Email', 'Status', 'Paid on', 'Amount', 'Payment', 'Instructor note', 'Booking ID'],
      rows: lessons,
      widths: [13, 9, 9, 8, 26, 18, 5, 24, 20, 20, 13, 24, 18, 13, 9, 44, 28, 12],
    },
    {
      name: 'Lesson records',
      header: ['Lesson date', 'Time', 'Swimmer', 'Instructor', 'Attendance', 'Level worked on', 'Skills', 'Notes', 'Signed by', 'Signed on', 'Signed how', 'Reported by parent', 'Voucher', 'Record ID'],
      rows: records,
      widths: [13, 9, 18, 20, 11, 15, 40, 40, 22, 13, 20, 24, 13, 13],
    },
    {
      name: 'Families',
      header: ['Member ID', 'Parent or guardian', 'Email', 'Phone', 'Swimmers', 'Preferred instructor gender', 'Family ID'],
      rows: families,
      widths: [12, 22, 26, 13, 28, 18, 12],
    },
    {
      name: 'Swimmers',
      header: ['Name', 'Pronouns', 'Age', 'Parent or guardian', "Parent's level", 'Assessed level', 'Instructor', 'Waitlist', 'Experience', 'Goals', 'Swimmer ID'],
      rows: swimmers,
      widths: [18, 10, 5, 20, 14, 14, 20, 9, 34, 34, 12],
    },
    {
      name: 'Instructors',
      header: ['Name', 'Active', 'Role', 'Gender', 'Years', 'Teaches', 'Ages', 'Bio', 'Instructor ID'],
      rows: instructors,
      widths: [20, 7, 20, 17, 6, 30, 7, 50, 12],
    },
  ];
}

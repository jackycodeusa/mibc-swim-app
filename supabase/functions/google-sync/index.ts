/**
 * google-sync: keeps the club's Google Calendar and Google Sheet up to date.
 *
 * - Calendar: every booked lesson becomes a detailed event (swimmer, level,
 *   instructor, parent contact, length, repeats, payment, lesson records).
 *   Cancelled lessons are removed. Only events that changed are sent again.
 * - Sheet: the tabs Lessons, Lesson records, Families, Swimmers and
 *   Instructors are rewritten with the latest data, so new people show up
 *   right away. Same columns as the app's "Download Excel" button.
 *
 * The app calls this a few seconds after every change; stripe-webhook calls
 * it after a payment. Safe to call any number of times.
 *
 * Deploy with --no-verify-jwt (it checks the caller itself).
 * Secrets: GOOGLE_SERVICE_ACCOUNT_JSON, GOOGLE_CALENDAR_ID, optional
 * GOOGLE_SHEET_ID, CLUB_LOCATION, APP_WEB_URL.
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { importPKCS8, SignJWT } from 'npm:jose@6';

import { cors, env, json } from '../_shared/http.ts';
import {
  addMinutes,
  buildRecordTables,
  dateText,
  LEVEL_NAMES,
  paymentText,
  repeatsText,
  swimmerLevel,
  timeText,
  type RecordSources,
} from '../_shared/records.ts';

const TIME_ZONE = 'America/Los_Angeles';
const PATH_NAMES: Record<string, string> = {
  'assigned-back-to-back': 'Family already has this instructor',
  'waitlist-drop-in': 'From the waitlist, one-time opening',
  'waitlist-recurring': 'From the waitlist, regular weekly time',
};

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
const opt = <T>(v: T | null) => (v === null ? undefined : v);
const wall = (v: unknown) => String(v).slice(0, 19).replace(' ', 'T');

// ---- who is calling -----------------------------------------------------------

async function allowed(req: Request): Promise<boolean> {
  const auth = req.headers.get('Authorization') ?? '';
  if (auth === `Bearer ${env('SUPABASE_SERVICE_ROLE_KEY')}`) return true; // stripe-webhook
  if (!auth) return false;
  const asUser = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: auth } },
  });
  const { data } = await asUser.rpc('whoami');
  return !!data; // any signed-in account; the sync only writes the club's own calendar
}

// ---- Google sign-in with the service account ----------------------------------

async function googleToken(): Promise<string> {
  const key = JSON.parse(env('GOOGLE_SERVICE_ACCOUNT_JSON'));
  const now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({
    scope: 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/spreadsheets',
  })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(key.client_email)
    .setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(await importPKCS8(key.private_key, 'RS256'));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`Google sign-in failed: ${body.error_description ?? body.error}`);
  return body.access_token;
}

async function google(token: string, method: string, url: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, ok: res.ok, body: text ? JSON.parse(text) : {} };
}

// ---- load everything ----------------------------------------------------------

async function load(admin: SupabaseClient): Promise<RecordSources> {
  const all = async (table: string) => {
    const { data, error } = await admin.from(table).select('*');
    if (error) throw new Error(`${table}: ${error.message}`);
    return data as Row[];
  };
  const [ins, fam, sw, sl, rq, rec] = await Promise.all(
    ['instructors', 'families', 'swimmers', 'slots', 'requests', 'lesson_records'].map(all),
  );
  return {
    instructors: ins.map((r) => ({
      id: r.id,
      name: r.name,
      gender: r.gender,
      yearsExperience: r.years_experience,
      bio: r.bio,
      preferredAges: { min: r.preferred_age_min, max: r.preferred_age_max },
      levelsTaught: r.levels_taught,
      active: r.active,
    })),
    families: fam.map((r) => ({
      id: r.id,
      memberId: r.member_id,
      guardianName: r.guardian_name,
      email: r.email,
      phone: r.phone,
      preferredInstructorGender: opt(r.preferred_instructor_gender),
    })),
    swimmers: sw.map((r) => ({
      id: r.id,
      familyId: r.family_id,
      name: r.name,
      pronouns: opt(r.pronouns),
      age: r.age,
      parentEstimatedLevel: r.parent_estimated_level,
      assessedLevel: opt(r.assessed_level),
      experience: r.experience,
      goals: r.goals,
      assignedInstructorId: opt(r.assigned_instructor_id),
      onWaitlist: r.on_waitlist,
    })),
    slots: sl.map((r) => ({
      id: r.id,
      instructorId: r.instructor_id,
      start: wall(r.start_at),
      lengthMinutes: r.length_minutes,
      bookingType: r.booking_type,
      recurrence: opt(r.recurrence),
      status: r.status,
      note: opt(r.note),
    })),
    requests: rq.map((r) => ({
      id: r.id,
      familyId: r.family_id,
      swimmerId: r.swimmer_id,
      slotId: opt(r.slot_id),
      instructorId: opt(r.instructor_id),
      path: r.path,
      bookingType: r.booking_type,
      lengthMinutes: r.length_minutes,
      status: r.status,
      paidAt: opt(r.paid_at),
      paymentRef: opt(r.payment_ref),
      amountCents: opt(r.amount_cents),
      createdAt: r.created_at,
    })),
    lessonRecords: rec.map((r) => ({
      id: r.id,
      requestId: r.request_id,
      swimmerId: r.swimmer_id,
      instructorId: opt(r.instructor_id),
      lessonAt: wall(r.lesson_at),
      lengthMinutes: r.length_minutes,
      attendance: r.attendance,
      levelWorkedOn: r.level_worked_on,
      skills: r.skills ?? [],
      notes: r.notes,
      filledAt: r.filled_at,
      signedName: opt(r.signed_name),
      signedAt: opt(r.signed_at),
      signedVia: opt(r.signed_via),
      disputedAt: opt(r.disputed_at),
      disputeReason: opt(r.dispute_reason),
      voucherId: opt(r.voucher_id),
    })),
  };
}

// ---- Google Calendar ----------------------------------------------------------

/** Google event ids use only 0-9 and a-v. Hex of the booking id fits. */
function eventId(requestId: string) {
  return 'mibc' + [...new TextEncoder().encode(requestId)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** "20270311" + a day, as Google wants for UNTIL (end of that day, Pacific). */
function untilUtc(endDate: string) {
  const [y, m, d] = endDate.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1, 7, 59, 59)); // 11:59 PM Pacific
  return next.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
}

/** Same coach, same color, so the calendar is easy to scan. */
function colorFor(instructorId = '') {
  let h = 0;
  for (const c of instructorId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return String((h % 11) + 1);
}

function eventFor(src: RecordSources, r: RecordSources['requests'][number], testMode: boolean) {
  const slot = src.slots.find((s) => s.id === r.slotId);
  if (!slot) return null;
  const sw = src.swimmers.find((s) => s.id === r.swimmerId);
  const fam = src.families.find((f) => f.id === r.familyId);
  const ins = src.instructors.find((i) => i.id === (r.instructorId ?? slot.instructorId));
  const records = src.lessonRecords.filter((x) => x.requestId === r.id).sort((a, b) => b.lessonAt.localeCompare(a.lessonAt));
  const signed = records.filter((x) => x.signedAt).length;
  const web = Deno.env.get('APP_WEB_URL');

  const lines = [
    `🏊 Swimmer: ${sw?.name ?? 'Swimmer'}${sw?.pronouns ? ` (${sw.pronouns})` : ''}${sw ? `, age ${sw.age}` : ''}`,
    `Level: ${swimmerLevel(sw)}`,
    sw?.experience && `Experience: ${sw.experience}`,
    sw?.goals && `Goals: ${sw.goals}`,
    '',
    `👟 Instructor: ${ins?.name ?? 'Not assigned'}`,
    '',
    `👪 Parent or guardian: ${fam?.guardianName ?? ''}`,
    fam?.phone && `Phone: ${fam.phone}`,
    fam?.email && `Email: ${fam.email}`,
    '',
    `⏱ Lesson: ${r.lengthMinutes} minutes, ${timeText(slot.start)}–${timeText(addMinutes(slot.start, slot.lengthMinutes))}`,
    `Repeats: ${repeatsText(slot)}`,
    `Booking: ${PATH_NAMES[r.path] ?? r.path}`,
    slot.note && `Instructor's note: ${slot.note}`,
    `💳 Payment: ${paymentText(r, testMode)}`,
    '',
    records.length
      ? `📝 Lesson records: ${signed} signed${records.length > signed ? `, ${records.length - signed} waiting for the parent's signature` : ''}`
      : '📝 Lesson records: none yet',
    records[0] &&
      `Last lesson (${dateText(records[0].lessonAt)}): ${records[0].attendance === 'no-show' ? 'no-show' : `worked on ${LEVEL_NAMES[records[0].levelWorkedOn]}`}${records[0].skills.length ? `, ${records[0].skills.join(', ')}` : ''}${records[0].notes ? `. ${records[0].notes}` : ''}`,
    '',
    `Booking ID: ${r.id}`,
    web && `Open the app: ${web}`,
    'Added automatically by the MIBC Swim app. Edit the booking in the app, not here.',
  ].filter((l): l is string => typeof l === 'string');

  const location = Deno.env.get('CLUB_LOCATION');
  return {
    id: eventId(r.id),
    status: 'confirmed',
    summary: `Swim lesson: ${sw?.name ?? 'Swimmer'} with ${ins?.name ?? 'instructor'} (${r.lengthMinutes} min)`,
    description: lines.join('\n'),
    ...(location ? { location } : {}),
    start: { dateTime: slot.start, timeZone: TIME_ZONE },
    end: { dateTime: addMinutes(slot.start, slot.lengthMinutes), timeZone: TIME_ZONE },
    ...(slot.bookingType === 'recurring'
      ? { recurrence: [`RRULE:FREQ=WEEKLY${slot.recurrence?.endDate ? `;UNTIL=${untilUtc(slot.recurrence.endDate)}` : ''}`] }
      : {}),
    colorId: colorFor(ins?.id),
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 60 }] },
    extendedProperties: {
      private: { mibcRequestId: r.id, swimmerId: r.swimmerId, familyId: r.familyId, instructorId: ins?.id ?? '' },
    },
  };
}

async function hash(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function syncCalendar(token: string, admin: SupabaseClient, src: RecordSources, onlyRequestId?: string) {
  const calendarId = encodeURIComponent(env('GOOGLE_CALENDAR_ID'));
  const base = `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events`;
  const { data: settings } = await admin.from('app_settings').select('payments_mode').maybeSingle();
  const testMode = settings?.payments_mode !== 'stripe-live';
  const { data: state } = await admin.from('calendar_sync').select('*');
  const synced = new Map((state ?? []).map((s: Row) => [s.request_id, s]));

  let changed = 0;
  for (const r of src.requests) {
    if (onlyRequestId && r.id !== onlyRequestId) continue;
    const slot = src.slots.find((s) => s.id === r.slotId);
    const booked = r.status === 'confirmed' && slot && slot.status !== 'cancelled';
    const before = synced.get(r.id);

    if (!booked) {
      if (!before) continue;
      const res = await google(token, 'DELETE', `${base}/${before.event_id}`);
      if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error(`Calendar: ${res.body.error?.message}`);
      await admin.from('calendar_sync').delete().eq('request_id', r.id);
      changed += 1;
      continue;
    }

    const event = eventFor(src, r, testMode);
    if (!event) continue;
    const contentHash = await hash(event);
    if (before?.content_hash === contentHash) continue;

    // Update the event; if it doesn't exist yet, create it with our own id.
    let res = await google(token, 'PUT', `${base}/${event.id}`, event);
    if (res.status === 404) res = await google(token, 'POST', base, event);
    if (!res.ok) throw new Error(`Calendar: ${res.body.error?.message ?? res.status}`);
    await admin
      .from('calendar_sync')
      .upsert({ request_id: r.id, event_id: event.id, content_hash: contentHash, synced_at: new Date().toISOString() });
    changed += 1;
  }
  return changed;
}

// ---- Google Sheet ---------------------------------------------------------------

async function syncSheet(token: string, src: RecordSources) {
  const sheetId = Deno.env.get('GOOGLE_SHEET_ID');
  if (!sheetId) return undefined;
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}`;
  const tables = buildRecordTables(src);

  // Add any tab that's missing, with a frozen header row.
  const meta = await google(token, 'GET', `${base}?fields=sheets.properties.title`);
  if (!meta.ok) throw new Error(`Sheet: ${meta.body.error?.message ?? meta.status}`);
  const have = new Set((meta.body.sheets ?? []).map((s: Row) => s.properties.title));
  const missing = tables.filter((t) => !have.has(t.name));
  if (missing.length) {
    const res = await google(token, 'POST', `${base}:batchUpdate`, {
      requests: missing.map((t) => ({
        addSheet: { properties: { title: t.name, gridProperties: { frozenRowCount: 1 } } },
      })),
    });
    if (!res.ok) throw new Error(`Sheet: ${res.body.error?.message ?? res.status}`);
  }

  const ranges = tables.map((t) => `'${t.name}'!A:Z`);
  const clear = await google(token, 'POST', `${base}/values:batchClear`, { ranges });
  if (!clear.ok) throw new Error(`Sheet: ${clear.body.error?.message ?? clear.status}`);
  const write = await google(token, 'POST', `${base}/values:batchUpdate`, {
    valueInputOption: 'RAW',
    data: tables.map((t) => ({ range: `'${t.name}'!A1`, values: [t.header, ...t.rows] })),
  });
  if (!write.ok) throw new Error(`Sheet: ${write.body.error?.message ?? write.status}`);
  return tables.reduce((n, t) => n + t.rows.length, 0);
}

// ---- entry point ----------------------------------------------------------------

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    if (!(await allowed(req))) return json({ error: 'Please sign in first.' }, 401);
    if (!Deno.env.get('GOOGLE_SERVICE_ACCOUNT_JSON')) {
      return json({ configured: false, message: 'Google sync isn’t set up yet. See docs/payments-and-google.md.' });
    }
    const { requestId } = await req.json().catch(() => ({}));
    const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
    const [token, src] = await Promise.all([googleToken(), load(admin)]);
    const calendarEvents = Deno.env.get('GOOGLE_CALENDAR_ID') ? await syncCalendar(token, admin, src, requestId) : 0;
    const sheetRows = await syncSheet(token, src);
    return json({ configured: true, calendarEvents, sheetRows });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});

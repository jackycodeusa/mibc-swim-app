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
 * Who may run it:
 * - a manager, or the service role (stripe-webhook): a full sync of the
 *   calendar and the sheet, or one booking with { requestId };
 * - a manager's app after a change: { changed: [request ids] }. A normal club
 *   gets the full sync. A very big one (see isBigClub)
 *   is too much for one call, so only those bookings are updated on the
 *   calendar and the sheet is left alone;
 * - families and instructors: only one booking they can see, with
 *   { requestId } (calendar only), so the app can update the calendar right
 *   after they book or change something. Anything else is refused.
 * The app calls this a few seconds after a change; stripe-webhook calls it
 * after a payment. Safe to call any number of times.
 *
 * Deploy with --no-verify-jwt (it checks the caller itself).
 * Secrets: GOOGLE_SERVICE_ACCOUNT_JSON, GOOGLE_CALENDAR_ID, optional
 * GOOGLE_SHEET_ID, CLUB_LOCATION, APP_WEB_URL.
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { importPKCS8, SignJWT } from 'npm:jose@6';

import { env, failed, json, sameSecret, serve } from '../_shared/http.ts';
import { isBigClub, loadRecordSources as load } from '../_shared/load-records.ts';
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

const BIG_CLUB_MESSAGE =
  'There are too many bookings to copy all of them at once. Each new booking or change is still copied to the calendar by itself. For the full list, use Download Excel.';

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

type Caller = { kind: 'full' } | { kind: 'one'; canSee: (requestId: string) => Promise<boolean> } | null;

async function caller(req: Request): Promise<Caller> {
  const auth = req.headers.get('Authorization') ?? '';
  if (sameSecret(auth, `Bearer ${env('SUPABASE_SERVICE_ROLE_KEY')}`)) return { kind: 'full' }; // stripe-webhook
  if (!auth) return null;
  const asUser = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: auth } },
  });
  const { data } = await asUser.rpc('whoami');
  if (!data) return null;
  if (data.role === 'manager') return { kind: 'full' };
  // Row Level Security decides which bookings they can see.
  return {
    kind: 'one',
    canSee: async (requestId) => {
      const { data: row } = await asUser.from('requests').select('id').eq('id', requestId).maybeSingle();
      return !!row;
    },
  };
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

/** "2027-01-20T16:00:00" -> "20270120T160000" (Pacific wall clock, for TZID lines). */
const icsLocal = (wallTime: string) => wallTime.slice(0, 19).replace(/[-:]/g, '');

/**
 * The recurrence lines for a weekly series: the weekly rule, plus EXDATE for
 * each skipped or moved week and RDATE for the new time of each moved week.
 */
function recurrenceLines(slot: { start: string; recurrence?: Row }) {
  const r = slot.recurrence ?? {};
  const lines = [`RRULE:FREQ=WEEKLY${r.endDate ? `;UNTIL=${untilUtc(r.endDate)}` : ''}`];
  const usualTime = slot.start.slice(10, 19); // "T16:00:00"
  for (const [date, moved] of Object.entries((r.exceptions ?? {}) as Record<string, string | null>)) {
    lines.push(`EXDATE;TZID=${TIME_ZONE}:${icsLocal(date + usualTime)}`);
    if (moved) lines.push(`RDATE;TZID=${TIME_ZONE}:${icsLocal(moved)}`);
  }
  return lines;
}

/** Same coach, same color, so the calendar is easy to scan. */
function colorFor(instructorId = '') {
  let h = 0;
  for (const c of instructorId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return String((h % 11) + 1);
}

/** The rows an event needs, by id, so a sync doesn't search every list for every booking. */
interface People {
  slots: Map<string, RecordSources['slots'][number]>;
  swimmers: Map<string, RecordSources['swimmers'][number]>;
  families: Map<string, RecordSources['families'][number]>;
  instructors: Map<string, RecordSources['instructors'][number]>;
  /** Lesson records by booking. */
  records: Map<string, RecordSources['lessonRecords']>;
}

function eventFor(src: People, r: RecordSources['requests'][number], testMode: boolean) {
  const slot = src.slots.get(r.slotId ?? '');
  if (!slot) return null;
  const sw = src.swimmers.get(r.swimmerId);
  const fam = src.families.get(r.familyId);
  const ins = src.instructors.get(r.instructorId ?? slot.instructorId);
  const records = [...(src.records.get(r.id) ?? [])].sort((a, b) => b.lessonAt.localeCompare(a.lessonAt));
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
      ? { recurrence: recurrenceLines(slot) }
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
  // Supabase returns at most 1,000 rows per request, so read in pages.
  const PAGE = 1000;
  const synced = new Map<string, Row>();
  for (let from = 0; ; from += PAGE) {
    let query = admin.from('calendar_sync').select('*');
    if (onlyRequestId) query = query.eq('request_id', onlyRequestId);
    const { data, error } = await query.order('request_id').range(from, from + PAGE - 1);
    // Without this list every event would be sent again and none removed.
    if (error) throw new Error(`calendar_sync: ${error.message}`);
    for (const s of data as Row[]) synced.set(s.request_id, s);
    if (data.length < PAGE) break;
  }
  const slots = new Map(src.slots.map((s) => [s.id, s]));
  const people: People = {
    slots,
    swimmers: new Map(src.swimmers.map((s) => [s.id, s])),
    families: new Map(src.families.map((f) => [f.id, f])),
    instructors: new Map(src.instructors.map((i) => [i.id, i])),
    records: new Map(),
  };
  for (const x of src.lessonRecords) {
    const list = people.records.get(x.requestId);
    if (list) list.push(x);
    else people.records.set(x.requestId, [x]);
  }

  let changed = 0;
  // A full sync also removes events whose booking is gone from the database.
  if (!onlyRequestId) {
    const live = new Set(src.requests.map((r) => r.id));
    for (const [requestId, before] of synced) {
      if (live.has(requestId)) continue;
      const res = await google(token, 'DELETE', `${base}/${before.event_id}`);
      if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error(`Calendar: ${res.body.error?.message}`);
      await admin.from('calendar_sync').delete().eq('request_id', requestId);
      changed += 1;
    }
  }
  for (const r of src.requests) {
    if (onlyRequestId && r.id !== onlyRequestId) continue;
    const slot = r.slotId === undefined ? undefined : slots.get(r.slotId);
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

    const event = eventFor(people, r, testMode);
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

serve(async (req) => {
  try {
    const who = await caller(req);
    if (!who) return json({ error: 'Please sign in first.' }, 401);
    const body = await req.json().catch(() => ({}));
    const requestId = typeof body?.requestId === 'string' && body.requestId ? (body.requestId as string) : undefined;
    if (who.kind === 'one') {
      if (!requestId) return json({ error: 'Only a manager can sync the whole calendar.' }, 403);
      if (!(await who.canSee(requestId))) return json({ error: 'That booking isn’t one of yours.' }, 403);
    }
    if (!Deno.env.get('GOOGLE_SERVICE_ACCOUNT_JSON')) {
      return json({ configured: false, message: 'Google sync isn’t set up yet. See docs/payments-and-google.md.' });
    }
    const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
    if (who.kind === 'full' && (await isBigClub(admin))) {
      const changed = Array.isArray(body?.changed)
        ? (body.changed as unknown[]).filter((x): x is string => typeof x === 'string' && !!x)
        : [];
      const ids = requestId ? [requestId] : [...new Set(changed)].slice(0, 50);
      if (!ids.length) return json({ configured: false, message: BIG_CLUB_MESSAGE });
      const token = await googleToken();
      let calendarEvents = 0;
      if (Deno.env.get('GOOGLE_CALENDAR_ID')) {
        for (const id of ids) calendarEvents += await syncCalendar(token, admin, await load(admin, id), id);
      }
      return json({ configured: true, calendarEvents });
    }
    // One booking for a family or instructor: read only that booking's rows.
    // Managers and the server read everything (the sheet is rewritten whole).
    const [token, src] = await Promise.all([googleToken(), load(admin, who.kind === 'one' ? requestId : undefined)]);
    const calendarEvents = Deno.env.get('GOOGLE_CALENDAR_ID') ? await syncCalendar(token, admin, src, requestId) : 0;
    // The sheet is rewritten whole, so only managers and the server do that.
    const sheetRows = who.kind === 'full' ? await syncSheet(token, src) : undefined;
    return json({ configured: true, calendarEvents, sheetRows });
  } catch (e) {
    return failed('google-sync', e);
  }
});

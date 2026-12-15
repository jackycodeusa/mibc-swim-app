/**
 * google-waitlist: reads the club's Google Form waitlist from the form's
 * response sheet, so the manager's Waitlist screen can bring in new entries.
 *
 * Only managers may call it. It returns the sheet's rows as they are (header
 * row first); the app reads the columns and skips responses it already has.
 *
 * One-time setup (docs/waitlist-and-programs.md):
 *   1. In the Google Form, Responses > Link to Sheets.
 *   2. Share that sheet with the service account's email (Viewer is enough),
 *      the same service account google-sync uses.
 *   3. Secrets: GOOGLE_WAITLIST_SHEET_ID (from the sheet's link), optional
 *      GOOGLE_WAITLIST_TAB (default "Form Responses 1").
 *
 * Deploy with --no-verify-jwt (it checks the caller itself).
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { importPKCS8, SignJWT } from 'npm:jose@6';

import { env, failed, json, serve } from '../_shared/http.ts';

async function isManager(req: Request): Promise<boolean> {
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth) return false;
  const asUser = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: auth } },
  });
  const { data } = await asUser.rpc('whoami');
  return data?.role === 'manager';
}

/** Read-only Google sign-in with the service account. */
async function googleToken(): Promise<string> {
  const key = JSON.parse(env('GOOGLE_SERVICE_ACCOUNT_JSON'));
  const now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/spreadsheets.readonly' })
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

serve(async (req) => {
  try {
    if (!(await isManager(req))) return json({ error: 'Only a manager can bring in the waitlist.' }, 403);
    const sheetId = Deno.env.get('GOOGLE_WAITLIST_SHEET_ID');
    if (!sheetId || !Deno.env.get('GOOGLE_SERVICE_ACCOUNT_JSON')) {
      return json({ error: 'The Google Form isn’t connected yet. See docs/waitlist-and-programs.md, or paste the responses for now.' }, 400);
    }
    const tab = Deno.env.get('GOOGLE_WAITLIST_TAB') || 'Form Responses 1';
    const token = await googleToken();
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${encodeURIComponent(`'${tab}'`)}?valueRenderOption=FORMATTED_VALUE`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const body = await res.json();
    if (res.status === 403 || res.status === 404) {
      return json({ error: 'Can’t open the waitlist sheet. Share it with the service account’s email and check GOOGLE_WAITLIST_SHEET_ID and the tab name.' }, 400);
    }
    if (!res.ok) throw new Error(`Sheet: ${body.error?.message ?? res.status}`);
    const rows = ((body.values ?? []) as unknown[][]).map((r) => r.map((c) => String(c ?? '')));
    return json({ rows });
  } catch (e) {
    return failed('google-waitlist', e);
  }
});

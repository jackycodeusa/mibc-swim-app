/**
 * live-excel: the club records as an Excel file, made fresh from the database
 * every time it's opened. Managers copy the link from the app (Records card)
 * and connect Excel to it once (Data > Get Data > From Web). After that,
 * Data > Refresh All, or refresh on open, pulls the newest instructors,
 * families, swimmers and lessons; new people show up as new rows.
 *
 * The link carries a long secret (public.app_secrets.records_link_token, a
 * server-only table) instead of a sign-in, because Excel can't sign in to the
 * app. Anyone with the link can read the records, so share it only with
 * staff. To turn old links off (rotate the token), run in the SQL Editor:
 *   update public.app_secrets set records_link_token =
 *     replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
 *
 * Deploy with: npx supabase functions deploy live-excel --no-verify-jwt
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { strToU8, zipSync } from 'npm:fflate@0.8';

import { env, failed, json, serve } from '../_shared/http.ts';
import { loadRecordSources } from '../_shared/load-records.ts';
import { buildRecordTables } from '../_shared/records.ts';
import { xlsxParts } from '../_shared/xlsx-parts.ts';

/** Compare without leaking how much of the secret matched. */
function sameSecret(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

serve(async (req) => {
  try {
    const token = new URL(req.url).searchParams.get('token') ?? '';
    const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
    const { data: secrets } = await admin.from('app_secrets').select('records_link_token').maybeSingle();
    const secret = secrets?.records_link_token as string | undefined;
    if (!secret || !token || !sameSecret(token, secret)) {
      return json({ error: 'This link is not valid any more. Copy the newest one from the app (Manager > Records).' }, 403);
    }
    const tables = buildRecordTables(await loadRecordSources(admin));
    const parts = xlsxParts(tables);
    const file = zipSync(Object.fromEntries(Object.entries(parts).map(([p, xml]) => [p, strToU8(xml)])), { level: 6 });
    const today = new Date().toISOString().slice(0, 10);
    return new Response(file, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="MIBC-swim-records-live-${today}.xlsx"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    return failed('live-excel', e);
  }
});

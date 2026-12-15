/**
 * send-email-code: during first-time setup, emails the signed-in person a
 * 6-digit code so they can prove the email address is theirs. The app then
 * calls verify_email_code() with what they type.
 *
 * The code is made and stored (hashed) by public.issue_email_code(), which
 * also limits it to one code a minute.
 *
 * Secrets:
 *   RESEND_API_KEY  - sends the email through Resend (resend.com).
 *   EMAIL_FROM      - the sender, e.g. "MIBC Swim <swim@yourclub.org>" (a
 *                     domain verified in Resend).
 * TEST MODE: only when RESEND_API_KEY is NOT set, nothing is emailed and the
 * code comes back to the app (testCode), which shows it on screen, so the demo
 * works without an email service. Set EMAIL_TEST_CODES=off to refuse instead
 * (do this before real families use it; docs/before-launch.md). Once
 * RESEND_API_KEY is set the code is never returned to the app.
 * NEVER IN LIVE MODE: when app_settings.payments_mode is 'stripe-live' (read
 * with the service role), the code is never returned either, whatever
 * EMAIL_TEST_CODES says: a live club must send real emails. If the setting
 * can't be read, the function also refuses rather than show the code.
 *
 * issue_email_code() returns the plain code, so only the service role may run
 * it (it is not granted to signed-in accounts; see team-features.sql).
 */
import { createClient } from 'npm:@supabase/supabase-js@2';

import { env, failed, json, serve } from '../_shared/http.ts';

serve(async (req) => {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Please sign in first.' }, 401);
    const { email } = await req.json();
    if (typeof email !== 'string' || !email.trim()) return json({ error: 'Enter your email first.' }, 400);

    const url = env('SUPABASE_URL');
    const asUser = createClient(url, env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: authHeader } } });
    const admin = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'));

    const { data: user } = await asUser.auth.getUser();
    const { data: who } = await asUser.rpc('whoami');
    if (!user?.user || !who) return json({ error: 'Please sign in first.' }, 401);

    const { data: code, error } = await admin.rpc('issue_email_code', { p_user_id: user.user.id, p_email: email });
    if (error) {
      // 22023 = a plain-English rule from issue_email_code (bad email, one code a minute).
      if (error.code === '22023') return json({ error: error.message }, 400);
      return failed('issue_email_code', error);
    }

    const apiKey = Deno.env.get('RESEND_API_KEY');
    if (!apiKey) {
      // Never show the code once the club takes real payments (or if we can't tell).
      const { data: settings, error: settingsError } = await admin
        .from('app_settings')
        .select('payments_mode')
        .maybeSingle();
      if (settingsError) console.error('send-email-code: could not read payments_mode', settingsError.message);
      const live = !!settingsError || settings?.payments_mode === 'stripe-live';
      if (live || Deno.env.get('EMAIL_TEST_CODES') === 'off') {
        return json({ error: 'Email isn’t set up yet. Ask a manager to add the email service.' }, 503);
      }
      // Test mode (no email service yet): show the code in the app.
      return json({ sent: false, testCode: code });
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env('EMAIL_FROM'),
        to: [email.trim()],
        subject: `Your MIBC Swim code: ${code}`,
        text:
          `Hi ${who.displayName},\n\nYour code to verify this email for MIBC swim lessons is ${code}.\n` +
          `It works for 10 minutes. If you didn't ask for it, you can ignore this email.\n`,
      }),
    });
    if (!res.ok) {
      console.error('Resend', res.status, await res.text().catch(() => ''));
      return json({ error: 'The email could not be sent. Check the address and try again.' }, 502);
    }
    return json({ sent: true });
  } catch (e) {
    return failed('send-email-code', e);
  }
});

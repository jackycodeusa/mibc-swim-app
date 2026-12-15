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
 * Without RESEND_API_KEY the function is in test mode: nothing is emailed and
 * the code comes back to the app, which shows it on screen. Set
 * EMAIL_TEST_CODES=off to refuse instead (do this before real families use it).
 */
import { createClient } from 'npm:@supabase/supabase-js@2';

import { cors, env, json } from '../_shared/http.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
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
    if (error) return json({ error: error.message }, 400);

    const apiKey = Deno.env.get('RESEND_API_KEY');
    if (!apiKey) {
      if (Deno.env.get('EMAIL_TEST_CODES') === 'off') {
        return json({ error: 'Email isn’t set up yet. Ask a manager to add the email service.' }, 503);
      }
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
    if (!res.ok) return json({ error: 'The email could not be sent. Check the address and try again.' }, 502);
    return json({ sent: true });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});

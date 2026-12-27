/**
 * reset-password: "Forgot password?" on the sign-in page. Emails a 6-digit code
 * to the verified address on the account. The app then calls
 * finish_password_reset() with the code and a new password.
 *
 * The person isn't signed in, so:
 * - the answer is the same whether or not the member ID exists (and the email is
 *   sent after answering, so the time it takes doesn't tell either);
 * - the code NEVER goes back to the app, not even in test mode. Without an email
 *   service it refuses, and the app says to ask a manager;
 * - public.issue_password_reset() sends at most one code a minute and 5 a day.
 *
 * Secrets: a way to send email, the same as send-email-code (_shared/email.ts).
 */
import { createClient } from 'npm:@supabase/supabase-js@2';

import { emailIsSetUp, sendEmail } from '../_shared/email.ts';
import { env, failed, json, serve } from '../_shared/http.ts';

/** Supabase keeps the function alive until this is done. */
declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void } | undefined;

async function sendCode(memberId: string) {
  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
  const { data, error } = await admin.rpc('issue_password_reset', { p_member_id: memberId });
  if (error) return console.error('issue_password_reset', error);
  if (!data) return; // no such member, no verified email, or too many codes
  const { email, name, code } = data as { email: string; name: string; code: string };
  await sendEmail({
    to: email,
    subject: 'Reset your MIBC Swim password',
    text:
      `Hi ${name},\n\nYour code to set a new MIBC swim lessons password is ${code}.\n` +
      `It works for 10 minutes. If you didn't ask for it, ignore this email: your password stays the same.\n`,
  });
}

serve(async (req) => {
  try {
    const { memberId } = await req.json().catch(() => ({}));
    if (typeof memberId !== 'string' || !memberId.trim() || memberId.length > 40) {
      return json({ error: 'Enter your member ID.' }, 400);
    }
    if (!emailIsSetUp()) {
      return json({ error: 'Emailed codes aren’t set up yet. Ask a manager or the front desk to reset your password.' }, 503);
    }
    const work = sendCode(memberId).catch((e) => console.error('reset-password', e));
    if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(work);
    else await work;
    return json({ ok: true });
  } catch (e) {
    return failed('reset-password', e);
  }
});

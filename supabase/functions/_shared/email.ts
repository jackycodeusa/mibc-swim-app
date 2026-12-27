/**
 * Sends the app's emails (send-email-code and reset-password). Two ways, by
 * which secrets are set in Supabase (Edge Functions > Secrets):
 *
 * 1. Resend (resend.com), once the club can verify a domain there:
 *      RESEND_API_KEY, EMAIL_FROM (e.g. "MIBC Swim <swim@yourclub.org>").
 * 2. A mailbox the club already has, over SMTP. Gmail unless SMTP_HOST says otherwise:
 *      SMTP_USER      - the mailbox, e.g. yourclub@gmail.com
 *      SMTP_PASSWORD  - for Gmail, an app password (not the normal password)
 *      SMTP_HOST      - optional, smtp.gmail.com if left out
 *      EMAIL_FROM     - optional, "MIBC Swim <SMTP_USER>" if left out
 *    Always port 465: Supabase blocks 25 and 587.
 *
 * Resend is used when both are set.
 */
import nodemailer from 'npm:nodemailer@11';

export interface Email {
  to: string;
  subject: string;
  text: string;
}

const secret = (name: string) => Deno.env.get(name)?.trim() || undefined;

function sender(): ((email: Email) => Promise<void>) | undefined {
  const apiKey = secret('RESEND_API_KEY');
  const from = secret('EMAIL_FROM');
  if (apiKey && from) {
    return async (email) => {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [email.to], subject: email.subject, text: email.text }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`Resend ${res.status} ${await res.text().catch(() => '')}`);
    };
  }

  const user = secret('SMTP_USER');
  // Google shows app passwords in four groups; the spaces aren't part of it.
  const host = secret('SMTP_HOST') ?? 'smtp.gmail.com';
  const typed = secret('SMTP_PASSWORD');
  const pass = host === 'smtp.gmail.com' ? typed?.replace(/\s/g, '') : typed;
  if (user && pass) {
    return async (email) => {
      const mailbox = nodemailer.createTransport({
        host,
        port: 465,
        secure: true,
        auth: { user, pass },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
      });
      // `address` objects, not a string, so a typed address can't add a second recipient.
      await mailbox.sendMail({
        from: from ?? { name: 'MIBC Swim', address: user },
        to: { name: '', address: email.to },
        subject: email.subject,
        text: email.text,
      });
    };
  }
  return undefined;
}

/** Whether an email service is set up. */
export const emailIsSetUp = () => sender() !== undefined;

/** Sends one email. Throws when it can't; the reason is for the logs, not the app. */
export async function sendEmail(email: Email) {
  const send = sender();
  if (!send) throw new Error('No email service is set up. See docs/before-launch.md.');
  await send(email);
}

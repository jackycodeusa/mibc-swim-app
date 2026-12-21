/**
 * stripe-webhook: Stripe calls this when a Checkout payment finishes. It
 * checks Stripe's signature, then books the lesson (mark_request_paid) and
 * asks google-sync to put it on the club calendar.
 *
 * Before booking it checks that Stripe charged exactly what the lesson costs
 * (price per lesson x number of lesson dates, worked out again here). A
 * payment that can't book the lesson (wrong amount, already paid another way,
 * cancelled meanwhile) is logged with "REFUND NEEDED", flagged on the request
 * and sent to the managers' notifications, so a manager refunds it in Stripe.
 *
 * Deploy with --no-verify-jwt (Stripe doesn't send a Supabase login).
 * Secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET (whsec_...).
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import Stripe from 'npm:stripe@23';

import { env, json } from '../_shared/http.ts';
import { lessonCharge } from '../_shared/lesson-charge.ts';

const cryptoProvider = Stripe.createSubtleCryptoProvider();

/** A payment that must not book the lesson: log it, flag the request, tell the managers. */
async function flagRefund(
  admin: SupabaseClient,
  requestId: string,
  sessionId: string,
  why: string,
  title = 'Payment needs a refund',
) {
  console.error(`REFUND NEEDED: payment ${sessionId} for ${requestId}: ${why}. Not booked.`);
  await admin
    .from('requests')
    .update({ refund_needed_ref: sessionId, refund_needed_at: new Date().toISOString() })
    .eq('id', requestId);
  await admin.from('notifications').insert({
    account_id: 'managers',
    kind: 'payment',
    title,
    body: `Card payment ${sessionId} for request ${requestId}: ${why}. The lesson was not booked. Check it in Stripe and refund it.`,
  });
}

Deno.serve(async (req) => {
  const stripe = new Stripe(env('STRIPE_SECRET_KEY'), { httpClient: Stripe.createFetchHttpClient() });
  const signature = req.headers.get('Stripe-Signature');
  const body = await req.text();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      body,
      signature ?? '',
      env('STRIPE_WEBHOOK_SECRET'),
      undefined,
      cryptoProvider,
    );
  } catch (e) {
    console.error('Bad Stripe signature', (e as Error).message);
    return json({ error: 'Bad signature' }, 400);
  }

  if (event.type !== 'checkout.session.completed' && event.type !== 'checkout.session.async_payment_succeeded') {
    return json({ received: true });
  }
  const session = event.data.object as Stripe.Checkout.Session;
  if (session.payment_status !== 'paid') return json({ received: true }); // wait for async_payment_succeeded
  const requestId = session.metadata?.request_id ?? session.client_reference_id;
  if (!requestId) return json({ received: true });

  const url = env('SUPABASE_URL');
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  const admin = createClient(url, serviceKey);

  // A test payment must never book a lesson in live mode, and a real payment
  // while the app is in test mode is a setup mistake: don't book it, flag it
  // for a refund. (Stripe sends test and live events to separate endpoints
  // with separate secrets, so this only trips when the secrets are mixed up.)
  const { data: settings, error: settingsError } = await admin
    .from('app_settings')
    .select('payments_mode')
    .maybeSingle();
  if (settingsError) {
    console.error('stripe-webhook: could not read payments_mode', settingsError.message);
    return json({ error: 'settings check failed' }, 500); // Stripe retries
  }
  const live = settings?.payments_mode === 'stripe-live';
  if (event.livemode !== live) {
    if (!event.livemode) {
      console.error(`stripe-webhook: ignored test-mode payment ${session.id} for ${requestId}: payments_mode is stripe-live.`);
      return json({ received: true, ignored: 'test payment in live mode' });
    }
    await flagRefund(
      admin,
      requestId,
      session.id,
      `a real (live) card payment arrived while payments_mode is ${settings?.payments_mode ?? 'sample'}`,
    );
    return json({ received: true, refundNeeded: true });
  }

  // Stripe must have charged exactly what this lesson (or series) costs.
  const { data: q } = await admin.from('requests').select('*').eq('id', requestId).maybeSingle();
  if (!q) {
    console.error(`REFUND NEEDED: payment ${session.id} is for request ${requestId}, which doesn't exist.`);
    return json({ received: true, refundNeeded: true });
  }
  let expected: number;
  try {
    // Count the dates still ahead when the payment page was made, the same
    // moment create-checkout counted them, so a week passing meanwhile
    // doesn't look like a wrong amount.
    expected = (await lessonCharge(admin, q, new Date(session.created * 1000))).totalCents;
  } catch (e) {
    console.error('stripe-webhook: could not work out the price', e);
    return json({ error: 'price check failed' }, 500); // Stripe retries
  }
  if (session.amount_total !== expected) {
    await flagRefund(
      admin,
      requestId,
      session.id,
      `Stripe charged ${session.amount_total} cents but the lesson costs ${expected} cents`,
      'Payment amount didn’t match',
    );
    return json({ received: true, refundNeeded: true });
  }

  const { data: paid, error } = await admin.rpc('mark_request_paid', {
    p_request_id: requestId,
    p_payment_ref: session.id,
    p_amount_cents: session.amount_total ?? 0,
  });
  if (error) {
    // 22023 = the request was cancelled or denied meanwhile. Retrying won't
    // help; a manager refunds it in Stripe. Anything else: let Stripe retry.
    console.error(`Could not book ${requestId} after payment ${session.id}: ${error.message}`);
    if (error.code !== '22023') return json({ error: 'not booked yet' }, 500);
    return json({ received: true, refundNeeded: true });
  }
  if ((paid as { refundNeeded?: boolean } | null)?.refundNeeded) {
    // Already paid another way, or cancelled/denied meanwhile. mark_request_paid
    // flagged it on the request and told the managers.
    console.error(
      `REFUND NEEDED: payment ${session.id} for ${requestId} did not book it (${(paid as { reason?: string }).reason}). Refund it in Stripe.`,
    );
    return json({ received: true, refundNeeded: true });
  }

  // Put the new booking on the club calendar and sheet (in the background).
  const sync = fetch(`${url}/functions/v1/google-sync`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId }),
  }).catch((e) => console.error('google-sync', e));
  // deno-lint-ignore no-explicit-any
  (globalThis as any).EdgeRuntime?.waitUntil?.(sync);

  return json({ received: true });
});

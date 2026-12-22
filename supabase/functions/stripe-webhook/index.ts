/**
 * stripe-webhook: Stripe calls this when a Checkout payment finishes. It
 * checks Stripe's signature, then books the lesson (mark_request_paid) and
 * asks google-sync to put it on the club calendar.
 *
 * Before booking it checks that Stripe charged exactly what create-checkout
 * asked for (price per lesson x number of lesson dates, saved in the
 * session's metadata, which Stripe signs). A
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

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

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

  const { data: q, error: readError } = await admin.from('requests').select('*').eq('id', requestId).maybeSingle();
  if (readError) {
    console.error('stripe-webhook: could not read the request', readError.message);
    return json({ error: 'request read failed' }, 500); // Stripe retries
  }
  if (!q) {
    console.error(`REFUND NEEDED: payment ${session.id} is for request ${requestId}, which doesn't exist.`);
    await admin.from('notifications').insert({
      account_id: 'managers',
      kind: 'payment',
      title: 'Payment needs a refund',
      body: `Card payment ${session.id} came in for request ${requestId}, which no longer exists. Nothing was booked. Refund it in Stripe.`,
    });
    return json({ received: true, refundNeeded: true });
  }
  // Stripe sends the same event again after a timeout, or when someone presses
  // Resend: this payment already booked the lesson, so there's nothing to do.
  if (q.status === 'confirmed' && q.payment_ref === session.id) return json({ received: true });

  // Stripe must have charged exactly what create-checkout asked for: the
  // price per lesson and the number of lessons it saved on the session. (A
  // week skipped or a trade approved while the page was open doesn't make a
  // good payment look wrong.) Sessions made before that was saved: work the
  // price out again, counting the dates ahead when the page was made.
  const unit = Number(session.metadata?.unit_amount);
  const count = Number(session.metadata?.lessons);
  const fromSession = Number.isInteger(unit) && unit > 0 && Number.isInteger(count) && count > 0;
  let expected: number;
  let nowCents: number | undefined;
  try {
    const live = await lessonCharge(admin, q, new Date(session.created * 1000));
    nowCents = live.totalCents;
    expected = fromSession ? unit * count : live.totalCents;
  } catch (e) {
    if (!fromSession) {
      console.error('stripe-webhook: could not work out the price', e);
      return json({ error: 'price check failed' }, 500); // Stripe retries
    }
    expected = unit * count;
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

  // The schedule or the instructor changed while the page was open: booked as
  // paid, but a manager should check the difference.
  if (fromSession && nowCents !== undefined && nowCents !== expected) {
    await admin.from('notifications').insert({
      account_id: 'managers',
      kind: 'payment',
      title: 'Check a card payment',
      body: `Card payment ${session.id} for request ${requestId} paid ${money(expected)} for ${count} lesson${count === 1 ? '' : 's'}, but the lesson now costs ${money(nowCents)} (a week was skipped or added, or the instructor changed while the payment page was open). It's booked. Refund or collect the difference.`,
    });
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

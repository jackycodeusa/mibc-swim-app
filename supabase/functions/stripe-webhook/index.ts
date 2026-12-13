/**
 * stripe-webhook: Stripe calls this when a Checkout payment finishes. It
 * checks Stripe's signature, then books the lesson (mark_request_paid) and
 * asks google-sync to put it on the club calendar.
 *
 * Deploy with --no-verify-jwt (Stripe doesn't send a Supabase login).
 * Secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET (whsec_...).
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import Stripe from 'npm:stripe@23';

import { env, json } from '../_shared/http.ts';

const cryptoProvider = Stripe.createSubtleCryptoProvider();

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
  const { error } = await admin.rpc('mark_request_paid', {
    p_request_id: requestId,
    p_payment_ref: session.id,
    p_amount_cents: session.amount_total ?? 0,
  });
  if (error) {
    // 22023 = the request was cancelled or denied meanwhile. Retrying won't
    // help; a manager refunds it in Stripe. Anything else: let Stripe retry.
    console.error(`Could not book ${requestId} after payment ${session.id}: ${error.message}`);
    if (error.code !== '22023') return json({ error: error.message }, 500);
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

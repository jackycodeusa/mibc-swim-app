/**
 * create-checkout: the family taps Pay, and this makes a Stripe Checkout page
 * for that one lesson. Stripe's page takes cards, Apple Pay, Google Pay and
 * Link, so card numbers never touch the app or our database.
 *
 * The lesson is NOT booked here. Stripe calls stripe-webhook when the payment
 * succeeds, and that books it. The price comes from the server, never the app.
 *
 * Secrets: STRIPE_SECRET_KEY (sk_test_... while testing), optional APP_WEB_URL.
 * Prices come from _shared/prices.ts (the club's slip prices, by instructor
 * tier and private / semi-private).
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import Stripe from 'npm:stripe@23';

import { cors, env, json } from '../_shared/http.ts';
import { lessonPriceCents } from '../_shared/prices.ts';
import { addMinutes, dateText, timeText } from '../_shared/records.ts';

/** Only send families back to the app itself, never to another site. */
function safeReturnUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const allowed = ['mibcswim://', 'exp://', 'exps://', 'http://localhost', 'http://127.0.0.1'];
  const web = Deno.env.get('APP_WEB_URL');
  if (web) allowed.push(web.replace(/\/$/, ''));
  return allowed.some((p) => url.startsWith(p)) ? url : null;
}

function withParam(url: string, key: string, value: string) {
  return `${url}${url.includes('?') ? '&' : '?'}${key}=${value}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Please sign in first.' }, 401);
    const { requestId, returnUrl } = await req.json();
    const back = safeReturnUrl(returnUrl);
    if (!requestId || !back) return json({ error: 'Something is missing from the payment request.' }, 400);

    const url = env('SUPABASE_URL');
    // Acts as the signed-in family, so Row Level Security only shows their own requests.
    const asUser = createClient(url, env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: authHeader } } });
    const admin = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'));

    const { data: who } = await asUser.rpc('whoami');
    if (!who) return json({ error: 'Please sign in first.' }, 401);
    if (who.role !== 'family') return json({ error: 'Only the family pays for a lesson.' }, 403);

    const { data: q } = await asUser.from('requests').select('*').eq('id', requestId).maybeSingle();
    if (!q) return json({ error: 'That request was not found.' }, 404);
    if (q.status === 'confirmed') return json({ error: 'This lesson is already paid and booked.' }, 409);
    if (q.status !== 'approved') {
      return json({ error: 'Payment opens after a manager approves the request.' }, 409);
    }

    const { data: settings } = await admin.from('app_settings').select('payments_mode').maybeSingle();
    const mode = settings?.payments_mode ?? 'sample';
    if (mode === 'sample') return json({ error: 'Online payments are turned off. Use sample checkout.' }, 409);

    const secret = env('STRIPE_SECRET_KEY');
    const isTestKey = secret.startsWith('sk_test_') || secret.startsWith('rk_test_');
    if (mode === 'stripe-test' && !isTestKey) {
      return json({ error: 'Payments are in test mode, but the Stripe key is a live key. Use the sk_test_ key.' }, 500);
    }

    const [{ data: slot }, { data: swimmer }, { data: family }] = await Promise.all([
      admin.from('slots').select('*').eq('id', q.slot_id ?? '').maybeSingle(),
      admin.from('swimmers').select('name').eq('id', q.swimmer_id).maybeSingle(),
      admin.from('families').select('email, guardian_name').eq('id', q.family_id).maybeSingle(),
    ]);
    const { data: instructor } = await admin
      .from('instructors')
      .select('name, tier')
      .eq('id', q.instructor_id ?? slot?.instructor_id ?? '')
      .maybeSingle();

    const minutes = Number(q.length_minutes);
    const semi = q.lesson_type === 'semi-private';
    const amount = lessonPriceCents(instructor?.tier, q.lesson_type, minutes);
    if (!Number.isInteger(amount) || amount < 50) return json({ error: 'The lesson price is not set up yet.' }, 500);

    const start = slot ? String(slot.start_at).slice(0, 19).replace(' ', 'T') : undefined;
    const when = start
      ? `${dateText(start)}, ${timeText(start)}–${timeText(addMinutes(start, minutes))}${q.booking_type === 'recurring' ? ' (weekly)' : ''}`
      : '';
    const description = [
      swimmer?.name && `${swimmer.name}`,
      instructor?.name && `with ${instructor.name}`,
      when && `· ${when}`,
    ]
      .filter(Boolean)
      .join(' ');

    const stripe = new Stripe(secret, { httpClient: Stripe.createFetchHttpClient() });
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: amount,
            product_data: {
              name: `${minutes}-minute ${semi ? 'semi-private' : 'private'} swim lesson${semi ? ' (per person)' : ''}`,
              description: description || undefined,
            },
          },
        },
      ],
      customer_email: family?.email || undefined,
      client_reference_id: q.id,
      metadata: { request_id: q.id, family_id: q.family_id },
      payment_intent_data: {
        description: `MIBC swim lesson ${q.id}${description ? `: ${description}` : ''}`,
        metadata: { request_id: q.id },
      },
      success_url: withParam(back, 'checkout', 'success'),
      cancel_url: withParam(back, 'checkout', 'cancelled'),
    });

    return json({ url: session.url });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message ?? 'Payment could not start. Please try again.' }, 500);
  }
});

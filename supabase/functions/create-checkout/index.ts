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
 * tier and private / semi-private). A weekly series is charged once per lesson
 * date (counted on the server with public.occurrences_of, skipped weeks left
 * out), the same as charging it to the member account.
 *
 * One payment page per request: the session id is saved on the request
 * (checkout_session_id), and tapping Pay again while it is open sends the
 * family back to the same page instead of making a second one. While it is
 * open, "Charge to member account" is blocked too.
 *
 * { requestId, cancel: true } closes the family's open payment page instead
 * (Stripe "expire"), so they can pick another way to pay right away. A page
 * that was already paid can't be closed, so that never loses a payment.
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import Stripe from 'npm:stripe@23';

import { env, failed, json, serve } from '../_shared/http.ts';
import { lessonCharge } from '../_shared/lesson-charge.ts';
import { addMinutes, dateText, timeText } from '../_shared/records.ts';

/** Only send families back to the app itself, never to another site. */
function safeReturnUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  // The app's own links (phone app, Expo Go while testing).
  if (['mibcswim:', 'exp:', 'exps:'].includes(parsed.protocol)) return url;
  // Web: the exact origin (scheme + host + port) must match, so
  // "https://swim.club.org.evil.com" or "http://localhost.evil.com" don't pass.
  const origins = ['http://localhost:8081', 'http://localhost:8082', 'http://localhost:19006', 'http://127.0.0.1:8081'];
  for (const name of ['APP_WEB_URL', 'ALLOWED_ORIGINS']) {
    for (const v of (Deno.env.get(name) ?? '').split(',')) {
      try {
        if (v.trim()) origins.push(new URL(v.trim()).origin);
      } catch {
        // not a URL: ignore
      }
    }
  }
  return origins.includes(parsed.origin) ? url : null;
}

/** Stripe's shortest allowed Checkout lifetime. */
const SESSION_MINUTES = 30;

function withParam(url: string, key: string, value: string) {
  return `${url}${url.includes('?') ? '&' : '?'}${key}=${value}`;
}

/** Close the family's open Stripe page for this request, if any, and forget it. */
// deno-lint-ignore no-explicit-any
async function closeOpenPage(admin: any, q: Record<string, any>): Promise<Response> {
  if (!q.checkout_session_id) return json({ closed: true });
  const secret = Deno.env.get('STRIPE_SECRET_KEY');
  if (secret) {
    const stripe = new Stripe(secret, { httpClient: Stripe.createFetchHttpClient() });
    const page = await stripe.checkout.sessions.retrieve(q.checkout_session_id);
    if (page.status === 'complete') {
      return json({ error: 'This card payment already went through. Your lesson will show as booked in a moment.' }, 409);
    }
    if (page.status === 'open') await stripe.checkout.sessions.expire(page.id);
  }
  await admin
    .from('requests')
    .update({ checkout_session_id: null, checkout_session_expires_at: null })
    .eq('id', q.id)
    .eq('checkout_session_id', q.checkout_session_id);
  return json({ closed: true });
}

serve(async (req) => {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Please sign in first.' }, 401);
    const { requestId, returnUrl, cancel } = await req.json();
    const back = cancel ? 'cancel' : safeReturnUrl(returnUrl);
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
    if (cancel) return await closeOpenPage(admin, q);
    if (q.status === 'confirmed') return json({ error: 'This lesson is already paid and booked.' }, 409);
    if (q.status !== 'approved') {
      return json({ error: 'Payment opens after a manager approves the request.' }, 409);
    }
    // A new sign-up books once a manager confirms the membership (supabase/launch.sql section 6).
    const { data: fam } = await admin.from('families').select('membership_confirmed').eq('id', q.family_id).maybeSingle();
    if (fam?.membership_confirmed === false) {
      return json({ error: 'The club is confirming your membership. You can book once a manager approves it.' }, 403);
    }

    const { data: settings } = await admin.from('app_settings').select('payments_mode').maybeSingle();
    const mode = settings?.payments_mode ?? 'sample';
    if (mode === 'sample') return json({ error: 'Online payments are turned off. Use sample checkout.' }, 409);

    const secret = env('STRIPE_SECRET_KEY');
    const isTestKey = secret.startsWith('sk_test_') || secret.startsWith('rk_test_');
    if (mode === 'stripe-test' && !isTestKey) {
      console.error('create-checkout: payments_mode is stripe-test but STRIPE_SECRET_KEY is a live key');
      return json({ error: 'Online payments aren’t set up correctly yet. Please ask a manager.' }, 500);
    }
    if (mode === 'stripe-live' && isTestKey) {
      // A test key in live mode would let test cards (4242...) book real lessons.
      console.error('create-checkout: payments_mode is stripe-live but STRIPE_SECRET_KEY is a test key');
      return json({ error: 'Online payments aren’t set up correctly yet. Please ask a manager.' }, 500);
    }
    const stripe = new Stripe(secret, { httpClient: Stripe.createFetchHttpClient() });

    // Already a payment page open for this request? Send them back to it.
    if (q.checkout_session_id && new Date(q.checkout_session_expires_at).getTime() > Date.now()) {
      const existing = await stripe.checkout.sessions.retrieve(q.checkout_session_id);
      if (existing.status === 'open' && existing.url) return json({ url: existing.url });
      if (existing.status === 'complete') {
        return json({ error: 'This lesson is already paid. It will show as booked in a moment.' }, 409);
      }
    }

    const [{ data: swimmer }, { data: family }, charge] = await Promise.all([
      admin.from('swimmers').select('name').eq('id', q.swimmer_id).maybeSingle(),
      admin.from('families').select('email, guardian_name').eq('id', q.family_id).maybeSingle(),
      // Price per lesson, and how many lessons this pays for (every date of a
      // weekly series), worked out on the server.
      lessonCharge(admin, q),
    ]);
    const { slot, instructor, lessons } = charge;
    const amount = charge.unitCents;
    if (lessons < 1) return json({ error: 'That lesson time has already passed, so it can’t be booked.' }, 409);
    const minutes = Number(q.length_minutes);
    const semi = q.lesson_type === 'semi-private';
    if (!Number.isInteger(amount) || amount < 50) return json({ error: 'The lesson price is not set up yet.' }, 500);

    const start = slot ? String(slot.start_at).slice(0, 19).replace(' ', 'T') : undefined;
    const when = start
      ? `${dateText(start)}, ${timeText(start)}–${timeText(addMinutes(start, minutes))}${q.booking_type === 'recurring' ? ` (weekly, ${lessons} lessons)` : ''}`
      : '';
    const description = [
      swimmer?.name && `${swimmer.name}`,
      instructor?.name && `with ${instructor.name}`,
      when && `· ${when}`,
    ]
      .filter(Boolean)
      .join(' ');

    const expiresAt = Math.floor(Date.now() / 1000) + SESSION_MINUTES * 60 + 60;
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      expires_at: expiresAt,
      line_items: [
        {
          quantity: lessons,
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
      metadata: { request_id: q.id, family_id: q.family_id, lessons: String(lessons), unit_amount: String(amount) },
      payment_intent_data: {
        description: `MIBC swim lesson ${q.id}${description ? `: ${description}` : ''}`,
        metadata: { request_id: q.id },
      },
      success_url: withParam(back, 'checkout', 'success'),
      cancel_url: withParam(back, 'checkout', 'cancelled'),
    });

    // Save it on the request, unless another tap saved one first (then use that one).
    // Only plain filters here: PostgREST also applies an .or() filter to the
    // updated rows it returns, and those already hold the new session, so an
    // .or() on these columns made every save look like it failed.
    if (q.checkout_session_id) {
      // The old page expired or was closed (an open one returned above): forget it.
      await admin
        .from('requests')
        .update({ checkout_session_id: null, checkout_session_expires_at: null })
        .eq('id', q.id)
        .eq('checkout_session_id', q.checkout_session_id);
    }
    const { data: saved, error: saveError } = await admin
      .from('requests')
      .update({ checkout_session_id: session.id, checkout_session_expires_at: new Date(expiresAt * 1000).toISOString() })
      .eq('id', q.id)
      .eq('status', 'approved')
      .is('checkout_session_id', null)
      .select('id');
    if (saveError) console.error('create-checkout: could not save the session', saveError.message);
    if (!saved?.length) {
      await stripe.checkout.sessions.expire(session.id).catch((e: unknown) => console.error('expire', e));
      const { data: other } = await admin.from('requests').select('checkout_session_id').eq('id', q.id).maybeSingle();
      if (other?.checkout_session_id) {
        const existing = await stripe.checkout.sessions.retrieve(other.checkout_session_id);
        if (existing.status === 'open' && existing.url) return json({ url: existing.url });
      }
      return json({ error: 'This lesson can’t be paid right now. Pull down to refresh and try again.' }, 409);
    }

    return json({ url: session.url });
  } catch (e) {
    return failed('create-checkout', e);
  }
});

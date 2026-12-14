# Before we finalize or show the app

Go through this list before a demo or before real families use the app.
Tick items off in a pull request when they're done.

## Must do

- [ ] **Real email codes (Resend).** Right now, setup shows the email code on screen as "Test mode" instead of emailing it.
  1. Make a free account at resend.com and verify the club's email domain there.
  2. In Supabase, open **Edge Functions → Secrets** and add `RESEND_API_KEY` (from Resend) and `EMAIL_FROM` (for example `MIBC Swim <swim@yourclub.org>`, on the verified domain).
  3. Add `EMAIL_TEST_CODES` = `off`, so a code is never shown on screen.
  4. Try it: sign in as 09 (new family), tap **Send code** and check that the email arrives.
- [ ] **Database up to date.** Re-run `supabase/schema.sql`, then `supabase/sample-data.sql`, in the Supabase SQL Editor. Then deploy the Edge Functions: `npx supabase functions deploy send-email-code` (plus `create-checkout`, `stripe-webhook` and `google-sync` if they changed). See [backend.md](backend.md).
- [ ] **Stripe keys.** Add `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`, and set `payments_mode` to `stripe-test` for a demo. Use `stripe-live` only after the club approves prices and the payment forms. See [payments-and-google.md](payments-and-google.md), step 3.
- [ ] **Google Calendar and Sheet.** Add `GOOGLE_SERVICE_ACCOUNT_JSON`, `GOOGLE_CALENDAR_ID` and `GOOGLE_SHEET_ID` if the demo shows them. See [payments-and-google.md](payments-and-google.md), step 4.

- [ ] **Team features in Supabase.** Run `supabase/team-features.sql` (adds tables, wipes nothing), then `supabase/sample-data.sql`, then `npx supabase functions deploy live-excel --no-verify-jwt` and redeploy `google-sync`. See [team-features.md](team-features.md).
- [ ] **Club contact, privacy and terms.** Replace the placeholder `CLUB_CONTACT_EMAIL` (`swim@yourclub.org`) in `src/constants/club.ts`, and have the club review the draft `/privacy` and `/terms` pages (`src/app/privacy.tsx`, `src/app/terms.tsx`), including the refund policy marked "to be confirmed by the club".
- [ ] **Web security headers.** Add the full Content-Security-Policy for the production domain. See [web-hosting.md](web-hosting.md).
- [ ] **Real member list.** Paste the club's member numbers and last names into the manager *Members* tab, so families can sign up.

## For the demo

- [ ] As a manager, tap **Reset sample data** so the test accounts start fresh. This makes 09, 10 and 11 new again, so first-time setup can be shown.
- [ ] Check the login screen says it's connected to the shared test database, not "Using sample data", if the demo should save data.

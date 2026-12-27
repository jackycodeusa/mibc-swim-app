# Before we finalize or show the app

Go through this list before a demo or before real families use the app.
Tick items off in a pull request when they're done.

## Must do

### Ready for 100,000 families (December 27)

- [ ] **Run `supabase/team-features.sql`, `launch.sql`, `security-update-dec20.sql`, `scale-200.sql`, then `scale-100k.sql`**, in that order (all safe to re-run; no saved rows change). `scale-100k.sql` always goes last. The app works without it, only slower.
- [ ] **Redeploy** `npx supabase functions deploy google-sync --no-verify-jwt` and `npx supabase functions deploy live-excel --no-verify-jwt`.
- [ ] **Check the Supabase plan before a big launch:** database computer size, Realtime connections and messages, and sign-in limits. See the load test in [backend.md](backend.md).

### Cancelling, passwords, program billing and managers (December 22)

- [ ] **Run `supabase/launch.sql`, then `scale-200.sql`** (safe to re-run, no booking changes). Until then the new buttons say the database needs an update. It adds:
  - **Cancel a booked lesson.** A family cancels from the lesson's details. More than 24 hours ahead the charge comes off; closer than that it stays. When the club cancels, nobody pays. Managers get **Refund needed** for money already in.
  - **Passwords.** *Settings → Change password*; **Reset password…** for managers, in each person's row under *Staff* and *Families*; **Forgot password?** on the sign-in page (needs the next step).
  - **Group programs on the member account.** Approving a signup adds the program's price, on the statement for the month it starts. Leaving before the first day takes it off. Signups approved before this update aren't charged: add those by hand.
  - **Add a manager**, under *Staff*. Have two managers before handover, so one can reset the other's password.
  - **Deleted accounts are erased daily** once their 30 days are over. This turns on Supabase's `pg_cron` extension. Check it with `select jobname, schedule, active from cron.job;`.
- [x] **Deploy** `reset-password` (with `--no-verify-jwt`) and `send-email-code`. Done December 27, 2026. They send nothing until the mailbox below is added; until then **Forgot password?** tells people to ask a manager. Neither ever shows a code on screen.

### Launch fixes (December 22)

- [ ] **Run `supabase/audit.sql` first** (read-only). Its last list ("too long") must be empty before the next step; the others list charges and lesson times made before the fix, to clean up by hand afterwards.
- [ ] **Run `supabase/team-features.sql`, `launch.sql`, `security-update-dec20.sql`, then `scale-200.sql`**, in that order (all safe to re-run; no booking changes). Don't run `schema.sql` on a database in use: it wipes the bookings. Fixes: accepting a time in an offer, charges and notices when a week of a booked series is skipped, moved or brought back, an instructor deleting their account or a manager removing a family (booked lessons ahead are cancelled with charges removed and a **Refund needed** notice), trade approvals that re-check who owns both times, no trading or slips for weeks that already happened or weren't booked, pool hours on new times, no deadlocks, and length limits on typed text.
- [ ] **Redeploy** `npx supabase functions deploy stripe-webhook --no-verify-jwt`. A resent Stripe event no longer flags a paid lesson for refund, and the amount is checked against what the payment page asked for.

### Stress-test fixes (December 21)

- [ ] **Run `supabase/launch.sql` again** in the Supabase SQL Editor (safe to re-run, wipes nothing). Booking a weekly series partway through now only charges the dates still ahead, a request whose time has passed can't be approved or paid for, and cancelling a booked slot takes the future dates off the member account, tells the family, and sends the managers a **Refund needed** notice when money already came in.
- [ ] **Redeploy** `npx supabase functions deploy create-checkout` and `npx supabase functions deploy stripe-webhook --no-verify-jwt`, so card payments count only the dates still ahead too. Run `launch.sql` first: the functions call its new `lesson_dates_left`.

### Launch check (December 21)

Run `npm run check:launch`. It fails until every placeholder and draft below is done, and lists them:

- [x] **Club contact email.** `swimlessons@mibeachclub.com` is in `CLUB_CONTACT_EMAIL` (`src/constants/club.ts`), with the club's phone and address from mibeachclub.com. Use the same domain for the Resend `EMAIL_FROM` secret.
- [x] **Refunds and record keeping.** The club confirmed the 24-hour cancellation rule, and that a family's records are deleted when they leave the club (Terms and Privacy updated).
- [ ] **Policies approved.** Have the club (ideally its lawyer or board) approve `/privacy`, `/health-data`, `/terms` and `/accessibility`, then set `POLICIES_APPROVED = true` and `POLICIES_UPDATED` to the approval date in `src/constants/club.ts`. That removes the "Draft for the club to review" notice.
- [x] **Delete families who leave.** The privacy policy promises this. A manager opens **Families**, taps **Remove family…** on the family's card and confirms. It works like the family deleting their own account: restorable for 30 days under **Deleted accounts**, then erased. (Needs `launch.sql` run again for `remove_family`.)
- [ ] **No test settings in the build.** `EXPO_PUBLIC_SHOW_TEST_ACCOUNTS` and `EXPO_PUBLIC_ALLOW_SAMPLE_DATA` must be off, and the Supabase URL and key set. A release build with no Supabase keys now shows "MIBC Swim isn't connected yet" instead of quietly running on the made-up sample data.
- [x] **Store details.** `app.json` has the store IDs (`com.mibeachclub.swim`), Apple's privacy manifest and the encryption answer, and `eas.json` has the store build. The ID can't change after the first upload. Steps, listing text and review answers: [app-store.md](app-store.md).
- [ ] **Sample data stays off the real database.** The fictional member list, waitlist, programs and points are now only added by `supabase/sample-data.sql` (or when it has been run), and that file refuses to run on a database that looks real (live payments, real card payments, more than 50 families, or real membership numbers on the member list). For the club's real database run `schema.sql` (first time only), `team-features.sql`, `club-programs.sql` and `launch.sql`, and skip `sample-data.sql`. The club launches on the Supabase project used for testing, so run `supabase/remove-test-accounts.sql` once before real families sign in: it makes your own manager sign-in, then deletes the test sign-ins 01 to 11 and the sample people. After that, `sample-data.sql` refuses to run there.

### 200 people at once (December 21)

- [ ] **`supabase/scale-200.sql`, then `supabase/scale-100k.sql`, always go last**, after the files at the top of this page.
- [ ] **Supabase Pro plan, and a higher sign-in limit.** See "Many people at once" in [backend.md](backend.md).
- [ ] **Try it with real phones before sign-up day.** The load test ran on a copy, not on Supabase's own computers. Have 10 to 20 people on the club's Wi-Fi sign in and book in the same minute.

### Bug-fix pass (December 17)

- [ ] **Run the database setup again, in the same order:** `supabase/schema.sql`, `team-features.sql`, `sample-data.sql`, `club-programs.sql`, then `launch.sql`. This adds the database half of the fixes: no booking or opening times in the past, two taps at the same moment can't double-book a swimmer or an instructor, families can withdraw a request that isn't paid for yet, semi-private lessons show the right number of free places, a deleted account no longer leaves times stuck as "pending", and running `team-features.sql` on its own no longer switches off Delete account, programs, waitlist and points.

### Launch update (December 15)

- [ ] **Run the database setup, in this order:** `supabase/schema.sql`, `team-features.sql`, `sample-data.sql`, `club-programs.sql`, then `launch.sql`. (`launch.sql` adds in-app **Delete account**, which the App Store requires, with a 30-day window where a manager can restore it from **Deleted accounts**, hides other families' profile pictures from families, and locks internal helper functions.) For the shared test project, the same five files are joined into one paste-ready file in the project's shared folder: `launch/run-in-supabase.sql`.
- [ ] **Health data policy.** Swimmer notes can hold allergies and medical details, which Washington's My Health My Data Act treats as consumer health data. The app now has a separate draft policy at `/health-data`, linked in every footer. Have the club's lawyer review it with `/privacy` and `/terms`.
- [ ] **App Store privacy answers.** In App Store Connect, declare: contact info (name, email, phone), user content (photos, notes), health (swimmer notes), purchases, identifiers (member ID). Used for app functionality only, linked to the user, not used for tracking. Privacy Policy URL: `https://<your web domain>/privacy`.

### Security update (December 2026)

These came out of a security review. Do them once, in this order.

- [ ] **Re-run the SQL, in order.** In the Supabase SQL Editor run `supabase/schema.sql`, then `supabase/team-features.sql`, then `supabase/sample-data.sql`. (`schema.sql` wipes the test bookings, as always, and also clears the member-account charges, notes, notifications and shift trades, which would otherwise point at families and requests that no longer exist; `team-features.sql` must always run after it, because it sets which functions the app may call for both files.) This moves the live Excel token to a server-only table, limits what instructors can read about families, locks down the database functions, and adds the payment safety checks.
- [ ] **Rotate the live Excel token.** Older versions kept it where every signed-in account could read it, so treat the old link as leaked. In the SQL Editor run:
  `update public.app_secrets set records_link_token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');`
  Then copy the new link from *Manager → Records* and reconnect Excel (*Data → Get Data → From Web*).
- [ ] **Redeploy every Edge Function** (they share new code in `_shared/`): `npx supabase functions deploy create-checkout`, `send-email-code`, and with `--no-verify-jwt`: `stripe-webhook`, `google-sync`, `live-excel`.
- [ ] **Allowed web origins.** Add the secret `ALLOWED_ORIGINS` (comma-separated, e.g. `https://swim.yourclub.org`) or `APP_WEB_URL`. With neither set, any website may call the functions from a browser (fine for testing only). Add `http://localhost:8081` too while developing on the web.
- [ ] **Test account buttons.** The login screen only shows the one-tap test accounts (and lets a blank password mean the test password) with sample data, or when `.env` has `EXPO_PUBLIC_SHOW_TEST_ACCOUNTS=1`. Turn it on for the shared test project only, never for the club's real app. The passwords of 01 to 11 on the club's project were changed on December 27, 2026, because the old one is in this repo. Delete these logins with `supabase/remove-test-accounts.sql` when they're no longer needed.
- [ ] **Sample payments are for sample families only.** While `payments_mode` is `sample`, the free "Pay and book" works only for the fictional sample families (family ids `fam-1` to `fam-4`, listed by `public.is_sample_family`, which `supabase/sample-data.sql` sets up). A real member gets "Online payment isn't set up yet" and can charge the lesson to their member account instead. Switch to `stripe-test` / `stripe-live` before families should pay by card.
- [ ] **Refunds to watch.** If a card payment can't book a lesson (paid twice, wrong amount, or cancelled meanwhile), the managers get a **Refund needed** notification, the request gets `refund_needed_ref`, and the `stripe-webhook` log says `REFUND NEEDED`. Refund those in the Stripe dashboard.

- [ ] **Connect the mailbox that sends the codes.** New accounts can't finish setup until this is done. In Supabase, open **Edge Functions → Secrets** and add one of these:
  - **A Gmail address (quickest).** `SMTP_USER` = the address, `SMTP_PASSWORD` = a Google [app password](https://myaccount.google.com/apppasswords) (needs 2-Step Verification; not the normal password). Other mail services work too: add `SMTP_HOST`. It must accept port 465.
  - **Resend (better once the club can edit its domain's DNS).** `RESEND_API_KEY`, and `EMAIL_FROM` on the domain verified at resend.com, for example `MIBC Swim <swim@yourclub.org>`. Resend is used when both are set.

  Then try it: make an account, tap **Send code**, and check that the email arrives. `EMAIL_TEST_CODES=on` shows codes on screen instead of emailing them; never set it on the club's project.
- [ ] **Database up to date.** Re-run `supabase/schema.sql`, then `supabase/team-features.sql`, then `supabase/sample-data.sql`, in the Supabase SQL Editor. Then deploy the Edge Functions: `npx supabase functions deploy send-email-code` (plus `create-checkout`, `stripe-webhook` and `google-sync` if they changed). See [backend.md](backend.md).
- [ ] **Stripe keys.** Add `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`, and set `payments_mode` to `stripe-test` for a demo. Use `stripe-live` only after the club approves prices and the payment forms. See [payments-and-google.md](payments-and-google.md), step 3.
- [ ] **Google Calendar and Sheet.** Add `GOOGLE_SERVICE_ACCOUNT_JSON`, `GOOGLE_CALENDAR_ID` and `GOOGLE_SHEET_ID` if the demo shows them. See [payments-and-google.md](payments-and-google.md), step 4.

- [ ] **Team features in Supabase.** Run `supabase/team-features.sql` (adds tables, wipes nothing), then `supabase/sample-data.sql`, then `npx supabase functions deploy live-excel --no-verify-jwt` and redeploy `google-sync`. See [team-features.md](team-features.md).
- [ ] **Club contact, privacy and terms.** The club's phone and address are in `src/constants/club.ts` (from mibeachclub.com); add `CLUB_CONTACT_EMAIL` once the club gives one, and have the club review the draft `/privacy` and `/terms` pages (`src/app/privacy.tsx`, `src/app/terms.tsx`), including the refund policy marked "to be confirmed by the club".
- [ ] **Web security headers.** Add the full Content-Security-Policy for the production domain. See [web-hosting.md](web-hosting.md).
- [ ] **Real member list.** Paste the club's member numbers and last names into the manager *Members* tab, so families can sign up.
- [ ] **Old sample member list (shared test database only).** If the *Members* tab still shows numbers starting `TEST-` (from an older version), the sample families' new `MIBC-` numbers aren't on the list. In the SQL Editor run `delete from public.club_members where member_id like 'TEST-%';`, then run `supabase/sample-data.sql` again (it adds the sample list only when the list is empty). Don't do this once the real member list is in.
- [ ] **Sign-up identity (decide before launch).** Anyone who knows a member's number and last name can sign up as that member, and charges to the member account go to that member's bill. Tries are limited to 5 per 15 minutes per membership number, not per person. Before real families sign up, decide whether to also check the email they verify against the club's email for that member (a future `club_members.email` column, checked by `register_family` or `complete_setup` before the account is linked). Don't add a global limit on tries without thinking it through: it would let one person block sign-up for everyone.

### Bills, attacks and backups (from the December 20 review)

- [ ] **Spend cap on.** In Supabase, open **Organization → Billing** and keep the **Spend cap** on, so a traffic spike or a runaway function can't run up a bill. Set usage alerts in Stripe and Resend too.
- [ ] **Web host behind Cloudflare (free plan).** Put the web domain behind Cloudflare, with "Under Attack" mode ready, so a flood of traffic is stopped before it reaches the host's per-GB billing. See [web-hosting.md](web-hosting.md).
- [ ] **Allowed web origins.** Set `ALLOWED_ORIGINS` (see above) so the Edge Functions answer only the club's own site, not `*`.
- [x] **Daily backups inside the database.** `supabase/backups.sql` copies every table and the sign-ins each morning and keeps 7 days (on the real database since December 27, 2026). How to bring rows back is at the top of that file. It covers someone deleting the wrong thing, not losing the whole Supabase project.
- [ ] **Backups outside the database.** Real families need the Supabase Pro plan's daily backups (Point-in-Time Recovery if the club can). Before any big change, download a backup from **Database → Backups**.
- [ ] **Never run `schema.sql` on the real database.** It erases the app's tables. It now refuses to run when payments are live, card payments exist, or there are more than 50 families; only `set mibc.allow_wipe = 'yes';` overrides that, on purpose.
- [ ] **Error monitoring.** Check **Edge Functions → Logs** and **Logs → Postgres** in Supabase after launch day; failed payments also notify managers in the app.

Already checked, nothing to do: every table has Row Level Security; every Edge Function checks who is calling (sign-in, manager role, Stripe signature or a long secret); no function calls itself; email codes are limited to one a minute; the app loads no Google Fonts, analytics or tracking (so no consent banner is needed); it sends no text messages; the only images are the club's own.

## For the demo

- [ ] As a manager, tap **Reset sample data** so the test accounts start fresh. This makes 09, 10 and 11 new again, so first-time setup can be shown.
- [ ] Check the login screen says it's connected to the shared test database, not "Using sample data", if the demo should save data.

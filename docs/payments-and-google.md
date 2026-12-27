# Payments, lesson sign-off, Google Calendar and Excel

This replaces the paper slips. Everything works in the app right away with
sample data. The online parts (real card checkout, the club Google Calendar
and the Google Sheet) switch on once someone at the club adds the keys below.

| Feature | Works with sample data | Needs setup |
| --- | --- | --- |
| **Pay and book** (family) | Yes: sample checkout, no money moves | Stripe test keys for real card checkout |
| **Lesson record + signature** (instructor and parent) | Yes | Nothing |
| **Add to Google Calendar** button (family and instructor) | Yes | Nothing |
| **Download Excel** (manager) | Yes | Nothing |
| **Club Google Calendar** fills itself in | No | Google service account |
| **Club Google Sheet** stays up to date | No | Google service account |

## How each part works

### Pay and book

1. A manager approves a request, as before.
2. The family sees **Pay and book** (on the request and on the calendar). It opens a one-screen summary: swimmer, instructor, date, time, length and price.
3. **Pay securely** opens Stripe's checkout page. Families can pay by card, Apple Pay, Google Pay or Link. Card numbers go straight to Stripe; they never touch the app or our database.
4. When Stripe confirms the payment, the lesson is booked and appears as **Booked** everywhere within a second or two.

Safety checks (server side):

- A weekly series is charged once per lesson date (quantity = number of dates, skipped weeks left out), worked out on the server with `occurrences_of`, the same as charging it to the member account.
- One payment page per request: the Stripe session id is saved on the request (`checkout_session_id`, open for 30 minutes). Tapping **Pay** again returns to the same page, and **Charge to member account** is blocked while it is open. A paid lesson can't be charged to the member account.
- Changing their mind: **Cancel card payment and choose another way** (web), or closing Stripe's sheet (phone), closes the Stripe page (`create-checkout` with `cancel: true`), so **Charge to member account** works straight away. Tapping **Charge to member account** while a page is open closes it too. A page that was already paid can't be closed, so no payment is lost.
- `stripe-webhook` checks Stripe charged exactly the expected amount before booking. A payment that can't book the lesson (wrong amount, already paid another way, cancelled or denied meanwhile) is flagged on the request (`refund_needed_ref`), sent to the managers as a **Refund needed** notification, and logged with `REFUND NEEDED`. Refund it in the Stripe dashboard.
- `sample` mode books without money **only for the fictional sample families** (family ids `fam-1` to `fam-4`, set by `supabase/sample-data.sql` in `public.is_sample_family`). Real members use `MIBC-` numbers too, so the check is on the family id, not the number. A real member gets "Online payment isn't set up yet" and can charge the lesson to their member account.

Prices: the club hasn't set prices yet (`LESSON_PRICES` in `src/types/booking.ts` is `null`), so the app shows and charges **sample prices** ($35 for 30 minutes, $65 for 60 minutes). The server decides the price, never the phone.

Payment modes, set in the database (`app_settings.payments_mode`):

| Mode | What happens |
| --- | --- |
| `sample` (default) | Pay books the lesson right away. No money moves. |
| `stripe-test` | Real Stripe checkout in **test mode**. Use card `4242 4242 4242 4242`, any future date, any 3 digits. No real money moves. |
| `stripe-live` | Real payments. Only after the club approves prices and the payment forms. |

Cash or check: the database already lets a manager mark an approved lesson
paid (`confirmRequest` while signed in as a manager). A button for it on the
manager screen can come later.

### Lesson record, signature and voucher (replaces the paper slip)

No codes or PINs to remember. It works like the slip: a signature, then the coach turns it in.

1. After the lesson, the instructor opens the booked lesson on their calendar and taps **Fill out lesson record**. Date, swimmer, length and level are filled in from the booking, and last lesson's skills are already ticked.
2. **Save and get signature** shows a **QR code**. The parent points their phone camera at it, it opens their own signed-in app (they log in first if needed), and they sign there. The coach's screen updates by itself. This is the strongest proof: the signature comes from the parent's own account.
3. **No phone with them?** The parent signs with a finger on the coach's phone instead. Their app then shows it under **Signed at the pool** for 7 days with a **Not me** button. If they tap it, the record is marked *Reported*, taken off the coach's voucher, and shown to the manager.
4. Or tap **They'll sign later in their app**: it shows under **Lessons to sign** on the parent's home screen.
5. A signed record is locked. It keeps the drawn signature, the name, when, and whose phone it was signed on.
6. **Voucher:** each signed lesson lands on the coach's **Voucher** tab. At the end of the pay period the coach taps **Turn in N lessons**. Unsigned and reported lessons can't be turned in.
7. **Manager, Records tab:** turned-in vouchers with **Approve** and **Download for billing** (an Excel file listing every lesson, who signed and on whose phone). Below that: lessons **not signed after 48 hours** and lessons **reported by parents**.

Not built yet: an automatic evening reminder to parents who haven't signed. It needs an email or push notification service.

### Google Calendar

- **Add to Google Calendar** (on a booked lesson, for families and instructors) opens Google Calendar with the event filled in: swimmer, level, goals, instructor, length, repeats, note and booking ID. The instructor's version also has the parent's phone and email. Weekly lessons repeat.
- **Club calendar (automatic):** once set up, every booked lesson appears on the club's Google Calendar with a detailed description: swimmer (pronouns, age, level, experience, goals), instructor, parent's name, phone and email, time and length, repeats, booking type, payment, and the lesson records (how many signed, and what was worked on last time). Each coach gets their own color. Cancelled lessons are removed. Nobody types anything in.

### Excel and Google Sheet

- **Download Excel** (manager screen, *Records* card) makes a fresh `.xlsx` from the live data every time, so it always has the newest families, swimmers, instructors and lessons. Tabs: *Lessons*, *Lesson records*, *Families*, *Swimmers*, *Instructors*, with a frozen header row and filters.
- **Google Sheet (automatic):** once set up, the same five tabs are rewritten a few seconds after any change (a new instructor, a swimmer's details, a booking, a signature). Open it in Google Sheets, or **File → Download → Microsoft Excel**.

## One-time setup

You need a computer with Node.js (the Windows PC is fine). Never paste a secret
key into the app, the repo, or a chat. Secrets go only into Supabase.

### 1. Update the database

In the Supabase dashboard, open **SQL Editor**, paste all of `supabase/schema.sql`, click **Run**, then do the same with `supabase/team-features.sql` and then `supabase/sample-data.sql`. (This resets the test data, as usual.)

If your project ran an older version, rotate the live Excel token afterwards (it used to be readable by every signed-in account):
`update public.app_secrets set records_link_token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');`

### 2. Install the Supabase command line tool and link the project

In a terminal in the repo folder:

```bash
npx supabase login
npx supabase link --project-ref <your project ref>
```

The project ref is the part of the Supabase URL before `.supabase.co`.

### 3. Stripe (test mode)

1. Sign up at **stripe.com** (free). Leave the dashboard in **Test mode** (the toggle at the top).
2. **Developers → API keys**: copy the **Secret key** (starts with `sk_test_`).
3. In Supabase: **Edge Functions → Secrets**, add `STRIPE_SECRET_KEY` with that value.
4. Deploy the functions:

   ```bash
   npx supabase functions deploy create-checkout
   npx supabase functions deploy stripe-webhook --no-verify-jwt
   npx supabase functions deploy google-sync --no-verify-jwt
   ```

5. In Stripe: **Developers → Webhooks → Add destination**. Endpoint URL:
   `https://<your project ref>.supabase.co/functions/v1/stripe-webhook`.
   Events: `checkout.session.completed` and `checkout.session.async_payment_succeeded`.
6. Copy the destination's **Signing secret** (starts with `whsec_`) and add it in Supabase secrets as `STRIPE_WEBHOOK_SECRET`.
7. Turn on test payments: in the Supabase **SQL Editor** run
   `update public.app_settings set payments_mode = 'stripe-test';`
8. Optional: Apple Pay and Google Pay are on by default in Stripe's **Settings → Payment methods**.
9. For the website version: add the secret `APP_WEB_URL` (for example `https://mibc-swim.example.org`) so Stripe can send families back to it. The return address must have exactly that origin (scheme, host and port). Phones and `http://localhost:8081` / `:8082` / `:19006` already work.
10. Add the secret `ALLOWED_ORIGINS` (comma-separated web origins, e.g. `https://mibc-swim.example.org,http://localhost:8081`) so only the app's own web pages can call the functions from a browser. Unset means any origin (`*`), for testing only. `APP_WEB_URL` is always allowed.

Errors: the functions show the app a short, general message and write the details to the function's logs (**Edge Functions → Logs** in Supabase).

Test it: approve a request as manager (03), sign in as the family, tap **Pay and book**, pay with `4242 4242 4242 4242`. The lesson turns **Booked** a few seconds later, and the payment shows in Stripe under **Payments**.

### 4. Google Calendar and Google Sheet

Use the club's Google account.

1. Go to **console.cloud.google.com**, create a project named `mibc-swim`.
2. **APIs & Services → Library**: enable **Google Calendar API** and **Google Sheets API**.
3. **IAM & Admin → Service accounts → Create service account**, name it `mibc-swim-sync`. No roles needed. Open it, **Keys → Add key → JSON**. A `.json` file downloads. Keep it private and don't put it in the repo.
4. **Calendar:** in Google Calendar, create a calendar called *MIBC Swim Lessons* (or use an existing one). **Settings and sharing → Share with specific people**: add the service account's email (ends in `iam.gserviceaccount.com`) with **Make changes to events**. Under **Integrate calendar**, copy the **Calendar ID**.
5. **Sheet:** create a Google Sheet called *MIBC Swim Records*. **Share** it with the same service account email as **Editor**. Copy the sheet ID from its URL: `docs.google.com/spreadsheets/d/<THIS PART>/edit`.
6. In Supabase **Edge Functions → Secrets**, add:
   - `GOOGLE_SERVICE_ACCOUNT_JSON`: open the downloaded `.json` file in Notepad and paste the whole thing.
   - `GOOGLE_CALENDAR_ID`: the Calendar ID.
   - `GOOGLE_SHEET_ID`: the sheet ID.
   - Optional `CLUB_LOCATION`: the pool's address, shown on every event.
7. Sign in as a manager and tap **Sync Google now** in the *Records* card. It reports how many events it wrote. After that, it runs by itself after every change.

Who can run the sync: a manager (or the server, after a payment) syncs the whole calendar and the sheet, and a full sync also removes events whose booking was deleted. A family or instructor's app only asks to update the one booking they just changed (calendar only). Above 5,000 families or bookings one sync can't copy everything: the calendar still gets each new booking or change, the sheet is no longer rewritten, and **Download Excel** in the app has the full list. Skipped weeks of a series are left out of the repeating event, and moved weeks show at their new time.

If Google says key creation is disabled, the Google account belongs to an
organization that blocks service account keys; use the club's own Google
account, or ask its admin to allow keys for this one project.

Keep the club calendar and sheet private: they contain children's names and
parents' contact details.

## Where the code is

| What | Where |
| --- | --- |
| Tables, rules and functions | `supabase/schema.sql` (`app_settings`, `lesson_records`, `calendar_sync`, `mark_request_paid`, `save_lesson_record`, `sign_lesson_record`) |
| Stripe checkout | `supabase/functions/create-checkout/`, `src/features/payments/`, `src/app/family/checkout.tsx` |
| Stripe webhook | `supabase/functions/stripe-webhook/` |
| Google Calendar + Sheet sync | `supabase/functions/google-sync/` |
| Lesson records and signatures | `src/app/instructor/lesson-record.tsx`, `src/app/family/sign-lesson.tsx`, `src/features/lesson-records/` |
| Add to Google Calendar link | `src/features/google/calendar-link.ts` |
| Excel download and the shared table columns | `src/features/records/`, `supabase/functions/_shared/records.ts` |
| Data functions | `startCheckout()`, `getSettings()`, `getLessonRecords()`, `saveLessonRecord()`, `signLessonRecord()`, `getFamilies()`, `syncGoogle()` in `src/data/api.ts` |

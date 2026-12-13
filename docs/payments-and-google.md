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

### Lesson record and signature (replaces the paper slip)

1. After the lesson, the instructor opens the booked lesson on their calendar and taps **Fill out lesson record**.
2. Date, swimmer, length and level are already filled in from the booking, and last lesson's skills are already ticked. Usually the instructor just taps a skill or two and adds a note.
3. **Save and get signature**, then either:
   - hand the phone to the parent, who signs with a finger and taps **Sign and confirm**, or
   - tap **Send it to their app to sign later**. The parent sees it under **Lessons to sign** on their home screen.
4. A signed record is locked. It shows the drawn signature, the parent's name, when, and whether it was signed at the pool or in the app.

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

In the Supabase dashboard, open **SQL Editor**, paste all of `supabase/schema.sql`, click **Run**, then do the same with `supabase/sample-data.sql`. (This resets the test data, as usual.)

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
9. Optional, for the website version: add the secret `APP_WEB_URL` (for example `https://mibc-swim.example.org`) so Stripe can send families back to it. Phones and `localhost` already work.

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

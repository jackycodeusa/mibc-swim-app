# Test backend (Supabase)

The app can run on two backends. Screens don't care which one: they only call
the functions in `src/data/api.ts`.

| Backend | When it's used | Where data lives |
| --- | --- | --- |
| **Supabase test project** | `.env` has `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | A Postgres database in the cloud. Saved across reloads, shared by every phone. |
| **In-memory sample data** | `.env` is missing or empty | In the phone's memory. Reloading the app resets it. |

The login screen and the manager's *Testing* section say which one is running.

## How data is stored

- One Postgres database in Supabase holds the tables that match `src/types/booking.ts`:
  `instructors`, `families`, `swimmers`, `slots`, `requests` and `lesson_records`
  (plus `app_settings` and `calendar_sync`, see [payments-and-google.md](payments-and-google.md)). A sixth table,
  `profiles`, links each login to its role (family, instructor or manager) and to
  its family or instructor record.
- Logins are Supabase Auth accounts. You sign in with a **member ID** and a
  password. Behind the scenes the member ID becomes an email like
  `member-01@example.com`; nobody has to type it.
- Lesson times are stored as Pacific wall-clock time, so 4 PM is always 4 PM at the pool.
- Everything is in `supabase/schema.sql` (tables, rules) and
  `supabase/sample-data.sql` (fictional sample data and test logins).

## How the three views connect to each other

They never talk to each other directly. Every phone talks to the same Supabase
database:

1. **Reads** go straight to the tables. Row Level Security filters every read by
   who is signed in: a family sees only its own swimmers and requests, an
   instructor sees requests for them, and a manager sees everything.
2. **Writes** go through database functions (`create_request`, `approve_request`,
   `deny_request`, and so on). Each one checks the caller's role and the booking
   rules before it changes anything. The app can't write to the tables any other way.
3. **Live updates:** after sign-in, each phone subscribes to changes on the
   booking tables (Supabase Realtime). When a manager approves a request, the
   family's phone gets a change message within about a second, and `useData()`
   reloads the screen. Families only listen to their own rows, plus time slots,
   instructors and offers. If live updates are cut off, the app checks about
   once a minute instead.

## Many people at once

- **Reads are remembered** (`src/data/read-cache.ts`). A list is asked for once,
  shared by every screen, and asked for again only when one of its tables
  changes. **When you add a read to the Supabase backend, add it to `READS`
  (with its tables) or `READS_NOT_LIVE`.**
- **Another family's booking** refreshes the open times on everyone else's
  phone within 1 to 5 seconds, spread out so 200 phones don't ask at once.
- **Read rules:** in a Row Level Security policy write `(select public.my_role())`,
  not `public.my_role()`. The first runs once per read, the second once per row.
  `supabase/scale-200.sql` does this for every table; run it last, and again
  after re-running `schema.sql`, `team-features.sql` or `launch.sql`.

Load test (Dec 21, a local copy with 2 CPU cores, 2,400 time slots, 180 families,
17 instructors, 3 managers). The local copy had no Realtime server; its messages were simulated.

| | Before | After |
| --- | --- | --- |
| 200 people sign in and open the app within 10 s | 63 couldn't sign in; half waited over 6.7 s | everyone in; half within 0.8 s, 95% within 1.3 s |
| 20 bookings in 10 s with 200 apps open | 19,919 requests, slowest booking 15 s, no screen caught up in time | 4,237 requests, slowest booking 0.05 s, every screen up to date |
| 180 families tap Request in the same second on 30 times | not measured | 30 booked, 150 told it's taken, none double-booked, 95% answered within 0.2 s |

### What 200 people need from Supabase

- **Pro plan.** Free allows 200 live connections (every open tab or phone is one)
  and 100 live messages a second. One booking with 200 apps open sends a few
  hundred. Pro includes 500 connections and allows 2,500 messages a second.
- **Sign-in limit.** Supabase allows 30 sign-ins at once and 150 per 5 minutes
  from one internet address. Everyone on the club's Wi-Fi shares one address, so
  raise the token limit in **Authentication → Rate Limits** before a sign-up event.

## Rules the database enforces

| Rule | What happens |
| --- | --- |
| Role checks | Only managers approve, deny, add instructors or reset data. Instructors open and cancel only their own slots. Families request and check out only for their own family. |
| No duplicate requests | A slot can have one live request. Tapping *Request* twice returns the first request. A second family gets "That slot is no longer open." |
| No overlaps | An instructor can't have two live slots at the same time. A swimmer can't be booked into two lessons at the same time. |
| Denial reason | A request can't be denied without a reason. The family sees it. |
| Checkout gating | Checkout (`confirmRequest`) only works after a manager approves. It records a sample payment time (`paidAt`); no real money moves. |
| Online payment | With `app_settings.payments_mode` set to Stripe, a family can only book by paying on Stripe; the Stripe webhook books the lesson. See [payments-and-google.md](payments-and-google.md). |
| Lesson records | Only the lesson's instructor (or a manager) fills one in, only for a booked lesson. The parent signs once; then it's locked. |
| Instructor accounts | A manager adds an instructor on *Add an instructor*. The app gives back the new member ID (06, 07, ...) and the password the manager chose. |
| What instructors read | An instructor reads a family's full record (phone, email, swimmer notes) only when they work with them: a request or booking on one of their slots, a lesson record, an assigned swimmer, an offer, or an open "any instructor" request. For matching and search, every other family comes from `instructor_family_directory()` / `instructor_swimmer_directory()`: names, ages, levels and free times, no contact details, membership numbers or notes. |
| Membership number | First-time setup never changes a family's membership number; it stays the one they signed up with. Sign-up only attaches to an existing family record that no login uses yet. |
| Which functions the app may call | Supabase lets every signed-in account call every database function unless told otherwise. The end of `team-features.sql` takes that away and allows only the functions the app calls (and the who-am-I helpers the read rules use). Internal helpers and server-only functions (`issue_email_code`, `mark_request_paid`) can't be called from the app. **When you add a function the app calls, add it to that list.** |
| Settings and secrets | Every signed-in account can read `app_settings` (payment mode, member billing). Secrets, like the live Excel token, live in `app_secrets`, which only the server can read. |
| Weekly series | At most 52 weeks. |
| Lesson records | Only for a real date of the booking (moved and skipped weeks applied), on the day of the lesson or after (Pacific time). |

The in-memory backend follows the same rules, so the app behaves the same either way.

Not covered yet: overlap checks across every week of a recurring series (they
check the first lesson only) arrive with the recurring series work.

## Test logins

Every test login uses the password `swim-test-2027`. These are fictional people only.

The login screen's quick buttons (and "leave the password blank") only appear
with sample data, or when `.env` sets `EXPO_PUBLIC_SHOW_TEST_ACCOUNTS=1`. Turn
that on for the shared test project only, never for the club's real app.

| Member ID | Role | Who |
| --- | --- | --- |
| 01 | Family | Pat Morgan (`fam-1`, swimmer Ellie) |
| 02 | Instructor | Coach Rowan Tide (`ins-1`) |
| 03 | Manager | Alex Chen |
| 04 | Family | Jordan Rivera (`fam-2`, swimmer Max) |
| 05 | Instructor | Coach Milo Reef (`ins-2`) |

## Reset the sample data

Sign in as a manager (03) and tap **Reset sample data** at the bottom of the
manager screen. The fictional sample families, swimmers, instructors, slots and
requests (and their charges, notes, trades, offers and notifications) go back
to `src/data/sample-data.ts`. Only those sample ids are touched: families who
signed up with a real membership number, instructors a manager added, and
everything of theirs are kept. (A real family's request on one of the
fictional sample instructors' slots is removed with that slot.)

Changed `src/data/sample-data.ts`? Run `npm run db:sample-sql` to regenerate
`supabase/sample-data.sql`, then run that file in the Supabase SQL Editor.

## Set up the Supabase project (one time, about 10 minutes)

**Already done:** the team's test project is in `.env` in the repo, so pulling main is enough to connect. These steps are for setting up a fresh project.

1. Go to **supabase.com**, sign up for free, and click **New project**.
   Name it `mibc-swim-test`, pick the **West US** region, and set a database
   password. Save that password somewhere private. Don't put it in the app or the repo.
2. When the project is ready, open **SQL Editor**, click **New query**, paste all
   of `supabase/schema.sql`, and click **Run**.
3. Click **New query** again, paste all of `supabase/team-features.sql`, and click **Run**.
   Always run it after `schema.sql`: it also sets which functions the app may call.
   Then do the same with `supabase/sample-data.sql`.
4. Open **Project Settings → API Keys**. Copy the **Project URL** and the
   **Publishable key** (it starts with `sb_publishable_`). Both are safe to share.
5. Create a file named `.env` in the repo folder (see `.env.example`):

   ```
   EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

   Commit `.env` so every teammate connects to the same test project. The
   publishable key is meant to be public; Row Level Security protects the data.
   Never commit a **secret** key or the database password.
6. Restart the app (`npm run ios`). The login screen should say *Connected to the shared test database*.

Running `supabase/schema.sql` again wipes the app's tables and starts over.
Run `supabase/team-features.sql` and then `supabase/sample-data.sql` after it.

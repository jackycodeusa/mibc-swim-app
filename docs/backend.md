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
- **A booking is applied, not downloaded.** Supabase Realtime sends the changed
  slot or request, and every open app corrects its lists with it (`patchRow`).
- **Missed messages heal themselves.** About every 45 seconds, after a dropped
  connection and after each save, the app asks "which slots and requests changed
  since I last asked?" (`catchUp`, using `updated_at` from `scale-200.sql`). The
  smaller lists are read again about every 2 minutes. If that SQL hasn't been
  run, the app still works but reads the whole lists every 2 to 3 minutes.
- **A busy sign-in tries once more** by itself after a few seconds.
- **Read rules:** in a Row Level Security policy write `(select public.my_role())`,
  not `public.my_role()`. The first runs once per read, the second once per row.
  `supabase/scale-200.sql` does this for every table. Run it near the end, then
  `supabase/scale-100k.sql` last of all, and both again after re-running
  `schema.sql`, `team-features.sql`, `club-programs.sql` or `launch.sql`.
- **Lists come one page at a time.** The staff searches, counts, decided requests,
  the calendar and the family's open times ask the database for what's on the
  screen (`src/data/queries.ts`, functions in `supabase/scale-100k.sql`) and grow
  while scrolling (`src/components/grow.tsx`). Never add a screen that calls
  `getFamilies()`, `getRequests()` or `getSlots()` without a filter. Without
  `scale-100k.sql` the app still works, but reads the whole lists.
- **Google and the live Excel link have a ceiling.** Above 5,000 families or
  bookings (`isBigClub` in `supabase/functions/_shared/load-records.ts`) one Edge
  Function call can't copy everything. The calendar then gets each new booking
  or change by itself, the Google Sheet stops updating, and the live Excel link
  says to use **Download Excel** in the app, which still has every row.

### Load test (Dec 27): 100,000 families

A throwaway copy on 4 CPU cores with 100,000 families, 133,000 swimmers, 500
instructors, 225,000 bookings, 245,000 lesson times and
600,000 notifications.

| | Before | After |
|---|---|---|
| Manager signs in and the home screen settles | not finished after 75 s (932 requests) | 1.6 s (13 requests) |
| Instructor | 4.1 s | 1.6 s |
| Family | 8.8 s (54 requests) | 4.4 s (21 requests) |
| Data downloaded by those three | 432 MB | about 4 MB |

- Every section of every role then opens in about a second or less.
- With 200 people opening the family home at the same instant, over and over,
  nothing failed; the copy served about 37 opens a second, and the slowest took
  about 8 seconds. A bigger database computer raises that.
- **Download Excel** with every record: about 80 seconds and 64 MB.
- What this couldn't measure: Supabase's own limits on your plan. Each open app
  holds one live connection, so check **Realtime** connections and messages, and
  the database computer size, before a launch that big. When live updates run
  out, the app checks for changes about once a minute instead.

### Load test (Dec 22)

A throwaway copy on 2 CPU cores, about the size of Supabase's smallest paid
computer, with Supabase's real sign-in and Realtime servers, 1,000 families, 40
instructors, 5 managers and about 4,700 time slots. Simulated people ran the app's
real data code: sign in with a password, move between screens, request, pay,
approve, deny and open times, far faster than real people would.

| People | Everyone got in | First screen, 95% within | Tap answered, 95% within | Others see a booking, 95% within |
| --- | --- | --- | --- | --- |
| 200 over 20 s | yes | 2.4 s | 0.07 s | 1.4 s |
| 200 over 20 s, 4 times the bookings | yes | 4.8 s | 0.17 s | 2.5 s |
| 200 all in 5 s | yes, 24 sign-ins had to try again | 15 s | 0.13 s | 1.4 s |
| 200 for 5 minutes, live server restarted halfway | yes | 2.6 s | 0.09 s | 1.6 s |
| 200 on the free plan's limits | yes | 1.4 s | 0.04 s | 46 s |
| 200 with live updates switched off | yes | 0.9 s | 0.05 s | 42 s |
| 300 over 30 s | yes | 3.5 s | 0.14 s | 2.0 s |
| 400 over 60 s | yes | 2.4 s | 0.2 s | 6 s, some up to a minute |
| 400 over 20 s | yes, slowly | 27 s | 0.32 s | 3 s |
| 600 over 40 s | no, 72 never got in | 46 s | 0.32 s | 12 s, some up to a minute |

What gives way first is signing in: checking a password is slow on purpose, and 2
cores manage about 20 a second. People already in keep a fast app. Next is the
paid plan's limit of 2,500 live messages a second, reached at 400 people with
about 9 bookings a second; screens then catch up within a minute. No run had a
double booking, a wrong charge or a wrong number of places.

**Not covered:** Supabase's own computers and network, more than 5 minutes,
200 sign-ins from one internet address, sign-up, Stripe, Google sync, email, the
web host, and real phones.

### What 200 people need from Supabase

- **Pro plan.** Free allows 200 live connections (every open tab or phone is one)
  and 100 live messages a second. One booking with 200 apps open sends a few
  hundred, so on Free most screens are up to a minute behind. Pro includes 500
  connections and allows 2,500 messages a second.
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

With sample data, every test login uses the password `swim-test-2027`. These are fictional people only.

That password is public in this repo, so on the club's Supabase project (the one in
`.env`) logins 01 to 11 have a different, private one since December 27, 2026. Ask
the project owner for it, and never commit it. Running `supabase/sample-data.sql`
there would put the public one back.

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
   Then do the same, in this order, with `supabase/sample-data.sql` (test projects
   only), `club-programs.sql`, `launch.sql`, `scale-200.sql` and `scale-100k.sql`.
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
Run the other files after it, in the same order as step 3.

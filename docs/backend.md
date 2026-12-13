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
   reloads the screen.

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

The in-memory backend follows the same rules, so the app behaves the same either way.

Not covered yet: overlap checks across every week of a recurring series (they
check the first lesson only) arrive with the recurring series work.

## Test logins

Every test login uses the password `swim-test-2027`. The login screen's quick
buttons fill it in for you. These are fictional people only.

| Member ID | Role | Who |
| --- | --- | --- |
| 01 | Family | Pat Example (`fam-1`, swimmer Ellie) |
| 02 | Instructor | Coach Rowan Tide (`ins-1`) |
| 03 | Manager | Sample Manager |
| 04 | Family | Jordan Sample (`fam-2`, swimmer Max) |
| 05 | Instructor | Coach Milo Reef (`ins-2`) |

## Reset the sample data

Sign in as a manager (03) and tap **Reset sample data** at the bottom of the
manager screen. All slots, requests, families and swimmers go back to
`src/data/sample-data.ts`. Instructors a manager added are kept.

Changed `src/data/sample-data.ts`? Run `npm run db:sample-sql` to regenerate
`supabase/sample-data.sql`, then run that file in the Supabase SQL Editor.

## Set up the Supabase project (one time, about 10 minutes)

**Already done:** the team's test project is in `.env` in the repo, so pulling main is enough to connect. These steps are for setting up a fresh project.

1. Go to **supabase.com**, sign up for free, and click **New project**.
   Name it `mibc-swim-test`, pick the **West US** region, and set a database
   password. Save that password somewhere private. Don't put it in the app or the repo.
2. When the project is ready, open **SQL Editor**, click **New query**, paste all
   of `supabase/schema.sql`, and click **Run**.
3. Click **New query** again, paste all of `supabase/sample-data.sql`, and click **Run**.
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
Run `supabase/sample-data.sql` after it.

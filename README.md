# MIBC Swim Lessons

Lesson booking for the Mercer Island Beach Club swim program. Families request
lessons, instructors publish their hours and write up each lesson, and managers
approve requests, run the waitlist and send charges to the club's member billing.

One Expo Router codebase builds the website and the iPhone app.

| Role | What they do here |
| --- | --- |
| Family | Book open times, sign lesson slips, join group programs, see charges by month |
| Instructor | Open one-time or weekly times, fill out lesson slips, trade lessons, turn in slips for pay |
| Manager | Approve requests, offer waitlist spots, approve pay, export billing, manage accounts |

**Stack:** Expo SDK 58, React Native and React Native Web, TypeScript, Supabase
(Postgres with row level security, Auth, Realtime, Edge Functions), Stripe Checkout.

## Getting started

Needs Node.js 20 or newer. The iOS simulator also needs a Mac with Xcode.

```bash
git clone https://github.com/jackycodeusa/mibc-swim-app.git
cd mibc-swim-app
npm install
```

To work on made-up data, kept in memory and reset on every reload, create `.env.local`:

```bash
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
EXPO_PUBLIC_ALLOW_SAMPLE_DATA=1
```

Then start it:

```bash
npm run web      # website, http://localhost:8081
npm run ios      # iOS simulator
npm start        # QR code for a phone
```

Without `.env.local` the app uses the shared Supabase **test** project in `.env`,
where changes are saved and everyone sees them. The key in that file is Supabase's
publishable key, which is meant to ship in clients; row level security does the
protecting.

Sample accounts: **01** family, **02** instructor, **03** manager, password `swim-test-2027`
(sample data only; the shared project uses a private one).
All names and records in the sample data are fictional.

## Project layout

```
src/
  app/           Routes only. One folder per role: family/, instructor/, manager/
  features/      One folder per area (calendar, billing, waitlist, trades, ...): screens' parts and their logic
  components/    Shared UI: buttons, tables, form controls, sidebar, icons
  data/
    api.ts       The only way screens read or write data
    backends/    supabase.ts and memory.ts, two implementations of the same API
  constants/     Colours, type scale, spacing, club details
  types/         Domain types: Slot, Request, Swimmer, Instructor, Family
supabase/
  *.sql          Tables, policies and database functions
  functions/     Edge Functions: checkout, Stripe webhook, Google sync, email codes
scripts/         Secret scan, launch check, icon and sample-data generators
```

## How it works

- **Screens never touch Supabase directly.** They call functions in `src/data/api.ts` through the
  `useData()` hook, which reloads when anything changes, on this device or another.
- **Rules live in the database.** Every write goes through a Postgres function that checks the
  caller's role, so two people can't book the same time and a modified client can't skip approval.
  `backends/memory.ts` applies the same rules to the sample data.
- **A request moves** `pending` → `approved` → `confirmed`, or ends as `denied` (with a reason) or
  `cancelled`. A weekly booking is one slot with a recurrence; each lesson date is worked out from it.
- **Times are Pacific wall-clock times**, because lessons happen at one pool.

## Checks

```bash
npm run lint           # secret scan, then ESLint
npm run typecheck
npm run check:launch   # settings that must be right before real families use it
```

Work on a branch and open a pull request; run lint and typecheck first.

## Docs

- [Backend](docs/backend.md): database, roles and setup
- [Web hosting](docs/web-hosting.md) and [App Store](docs/app-store.md)
- [Before launch](docs/before-launch.md): the checklist for going live
- [Payments, lesson slips, Google and Excel](docs/payments-and-google.md)
- [Member billing, trading board, notes and notifications](docs/team-features.md)
- [Waitlist and group programs](docs/waitlist-and-programs.md)

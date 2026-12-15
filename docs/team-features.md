# Team priorities: what was built and where it saves

This covers the features the team picked before the presentation (Dec 14, 2026).
Every screen still calls only `src/data/api.ts`. In sample mode the data lives in memory;
with Supabase connected, every write below goes through a database function that checks the role first.

## One-time setup on the shared Supabase

1. Open the Supabase **SQL Editor** and run `supabase/team-features.sql`. It only adds tables, columns and functions, so it doesn't wipe any data, and it is safe to run more than once.
2. Run `supabase/sample-data.sql` again so *Reset sample data* knows about the new tables. Families who signed up with their membership number are kept.
3. Deploy the live Excel link and the updated Google sync:
   `npx supabase functions deploy live-excel --no-verify-jwt` and `npx supabase functions deploy google-sync`.
4. Optional: add `EXPO_PUBLIC_GOOGLE_SHEET_ID` to `.env` so managers get an *Open Google Sheet* button.

## Where each feature saves

| Feature | What people see | Saved in (Supabase) |
| --- | --- | --- |
| **Charge to member account** | Families tap *Charge to my member account* on *Book this lesson*. A weekly series puts each lesson on the bill for its own month. Card stays as the second option. | `charge_to_member_account()` → `member_charges` (one row per lesson date), `requests.payment_method` |
| **Member billing** | Family *Account* tab lists charges by month. Manager *Billing* tab shows totals per member, *Download for billing* (Excel) and *Mark as billed*. | `member_charges`, `mark_charges_billed()` |
| **Remember me / saved member** | The login screen says "Welcome back" with a *Sign in as Pat* button, so the member code is filled in for them. *Remember me* keeps them signed in after closing the app. *Not you?* clears it. | Session kept on the device (`expo-sqlite` storage on phones, browser storage on web). Nothing secret is added to the app. |
| **Member ID database** | Manager *Members* tab: search, add one, paste a list from the club (with *replace*, which marks missing members inactive and never deletes), switch members on or off. | `club_members` table, `save_club_members()`, `set_club_member_status()` |
| **Family sign-up with membership number** | *New family? Create your account* asks for the membership number, last name and a password, then opens first-time setup with the number locked. | `register_family()` checks `club_members`, limited to 5 tries per 15 minutes (`sign_up_attempts`) |
| **Live Excel sheet** | Manager *Records* card: *Copy link* plus the steps to connect Excel (*Data → From Web*). The first tab, *Roster*, has instructor, role, swimmer, age, lesson level, family and family member ID. New instructors and families appear on the next refresh. | `live-excel` Edge Function, token in `app_secrets.records_link_token` (server-only table; managers get it through `get_records_link_token()`) |
| **Lesson strip** | A sideways strip of recent and upcoming lessons on the instructor schedule and the family home. It scrolls to the next lesson. | Reads existing slots and requests |
| **Shift trading board** | Instructors post a lesson to give away or swap, others take it, and a manager approves or denies it. Approving moves the lesson (and the swap lesson) and checks for clashes. | `shift_trades`, `post_trade()`, `claim_trade()`, `decide_trade()`, `withdraw_trade()` |
| **SOS for a lesson nobody took** | On a posted trade, *SOS: notify all instructors* sends every other instructor a notification (once an hour). The instructor who posted it or a manager can send it. | `sos_trade()`, `shift_trades.sos_at` |
| **Search pages** | Instructors get *Search families* (with each family's free times), families get *Search instructors*, managers get *Search coaches* and *Search families* (with each child underneath). | Reads families, swimmers and instructors |
| **Notifications** | A bell with an unread count in every header. Families get approve and deny decisions; instructors get trade results; instructors and managers get new feedback. | `notifications`, `push_notification()`, a trigger on request status, `mark_notifications_read()` |
| **Praise, feedback and notes** | Families leave praise or feedback for an instructor. Instructors write private family notes (managers only) and staff-only swimmer notes. Managers get *All feedback*. | `notes` with row-level security by note kind, `add_note()` |
| **Instructor filters for families** | Gender, level, experience (2+, 5+, 10+ years) and "teaches my swimmer's age". | Reads instructor profiles |
| **Quotes** | Rotating Michael Phelps and ocean/STEM quotes on the login and loading screens and in the sidebar. | No data |
| **Press animation** | Every button and calendar item shrinks slightly when pressed; cards fade in. | No data |

## How this was checked

- The SQL ran on a local Postgres 16 with a Supabase stand-in, twice in a row, followed by `sample-data.sql`: approve sends a notification, a 9-week series makes 9 charges split over 3 months, a trade moves the lesson after approval, and sign-up refuses a wrong last name and inactive members.
- The cloud workspace can't reach the shared Supabase, so it has not been run there yet. Run step 1 above and sign in as 01 to try it.
- The whole app was clicked through in a browser in sample mode as a manager, two instructors and a family, with no errors.

## Compared with the build plan

From [instructor-actions.md](instructor-actions.md), this work covers *Leave private feedback about a family that only managers can see*, *Add swimmer notes for staff* and *Read praise and feedback families leave about them*. Still open from the plan: a lesson recap the family sees (the lesson record covers skills worked on, but there's no separate recap view yet). If the Google Doc plan has anything else, add it here.

# Waitlist, group programs and instructor points

These come from the Aquatics Director's notes on how the club runs lessons today.

## What's in the app

| Who | Where | What it does |
| --- | --- | --- |
| Manager | **Scheduling > Waitlist** | The lesson waitlist. **Check the Google Form** brings in new form responses (already imported ones are skipped). Each membership number is checked against the club member list, and the club's **Waitlist rules** put everyone in order: membership type first, then who filled in the form first. Types the club doesn't take (for example non-members) are listed separately with the reason. **Mark offered**, **Mark placed** or **Remove** each entry. |
| Manager | **Staff and settings > Club members** | Each member now has a **membership type** (Family, Individual, Junior, Social, or the club's own names). Add it in *Add one member*, or as the fifth column when pasting the member list. |
| Manager | **Scheduling > Group programs** | The year's group programs: summer group lessons, Little Waves coaching, offseason groups. Add a program (dates, when it meets, ages, spots, price), see the roster, and open or close signups. |
| Manager | **Staff and settings > Instructor points** | Every instructor's points for the June 1 to May 31 year, highest first, with the arrows to look at other years. **Add points** (a minus sign takes points away). |
| Family | **Lessons > Group programs** | Sign each swimmer up. Ages are checked. Once a program is full, swimmers go on its waitlist and move in when someone cancels. |
| Instructor | **Teaching > My points** | Their points this year and what earned them. |

Matching also uses the family's usual days and times now: a weekly time that fits them ranks higher, one that doesn't ranks lower. Along with the coach's level assessment (ahead of the parent's guess), age, levels taught and instructor gender preference, that covers the matching criteria from the Director's notes.

## Set up on the shared database

1. In the Supabase SQL Editor, run `supabase/club-programs.sql` (after `team-features.sql`). It only adds things, and it's safe to run again.
2. Connect the Google Form:
   1. In the Google Form, open **Responses > Link to Sheets**.
   2. Share that sheet with the service account's email (the `client_email` in `GOOGLE_SERVICE_ACCOUNT_JSON`, the same one `google-sync` uses). Viewer is enough.
   3. Add the secret `GOOGLE_WAITLIST_SHEET_ID` (the long id in the sheet's link). If the tab isn't called "Form Responses 1", add `GOOGLE_WAITLIST_TAB` too.
   4. Deploy: `npx supabase functions deploy google-waitlist --no-verify-jwt`.

Until that's done, open **Paste form responses**: copy everything from the response sheet (header row included) and paste it. The app reads the columns by their questions (timestamp, parent name, email, phone, membership number, child's name or first and last name, age, level, one-time or weekly, days and times, notes), in any order.

## Guesses to check with the club

- The starting membership types and their order (Family 1, Individual 2, Junior 2, Social 3, non-members can't join). The manager can change them under **Waitlist rules**.
- What earns instructor points. For now a manager adds them by hand with a reason.

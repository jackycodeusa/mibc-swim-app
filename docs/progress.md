# What's already built

Read this before you start a task, so you don't rebuild something that exists.
Before a demo or launch, go through [before-launch.md](before-launch.md).
Each teammate updates their own section when a pull request merges.

Last updated: Dec 14, 2026.

## Shared setup (done)

Don't redo any of this. Just follow [SETUP.md](../SETUP.md) to get it on your Mac.

- **Expo project and GitHub repo.** The app is in this repo, `jackycodeusa/mibc-swim-app`. Clone it, run `npm install`, then run `npm run ios`.
- **Three role views.** The first screen lets you pick Family, Instructor or Manager. Each role has its own folder in `src/app/`, so you only edit yours.
- **Shared types** in `src/types/booking.ts`: `Slot`, `Request`, `Swimmer`, `Instructor` and `Family`, plus every status. Build your screens against these.
- **Fake backend** in `src/data/api.ts`. Read and change data only through these functions:
  - Slots: `getSlots()`, `createSlot()`, `cancelSlot()`
  - Requests: `getRequests()`, `createRequest()`, `approveRequest()`, `denyRequest()`, `confirmRequest()`
  - People: `getInstructors()`, `getInstructor()`, `getFamily()`, `getSwimmers()`
- **`useData()`** in `src/data/use-data.ts` loads data and refreshes the screen when any role changes it. For example, `const { data: slots } = useData(() => getSlots({ status: 'open' }))`.
- **Login screen** is the first screen. The member ID picks the view: **01** Family (Pat Morgan, `fam-1`), **02** Instructor (Coach Rowan Tide, `ins-1`), **03** Manager. Each view has a person icon at the top right with *Sign out*. `signIn(memberId)` in `src/data/api.ts` does the check, and `useSession()` from `src/features/auth/session.ts` tells a screen who is signed in (`role`, `accountId`, `displayName`).
- **Shared UI pieces** in `src/components/basics.tsx`: `Screen`, `Section`, `Card`, `Button`, `StatusPill` and `formatWhen()`.
- **The first flow works end to end.** An instructor opens a slot, a family requests it, and the manager approves or denies it.

Data lives in memory, so reloading the app resets everything to the sample data.

- **Light and dark mode.** Settings > Appearance picks Light, Dark or Auto, saved on the device (`src/features/settings/appearance.ts`). Take every colour from `useTheme()` and `useStatusColors()`, never `Colors.light` or a hex code, so new screens work in both. As text or an icon the accent is `theme.link`; `theme.tint` is only for fills and edges.

## Instructor (Jarvis)

| What | Where | Status |
| --- | --- | --- |
| One-time slot editor: date, time, 30 or 60 minutes, note. New slots show up in the family view. | `src/app/instructor/slot-editor.tsx`, PR 1 | Done |
| Sample instructor schedule for the week of Jan 11 | `src/data/sample-data.ts`, PR 2 | Done |
| List of every instructor action, with its plan date and status | [instructor-actions.md](instructor-actions.md), PR 2 | Done |

**What you can use from this:**

- **Family teammate:** the sample schedule gives you open slots to request. `slot-1`, `slot-2`, `slot-6` and `slot-7` are one-time slots with Coach Rowan Tide. `slot-5` is her weekly Wednesday spot, and `slot-9` is with Coach Milo Reef. Use `getSlots({ status: 'open' })` to list them.
- **Shared-system teammate:** the sample data has a slot in every status. There's a confirmed lesson (`slot-4` with `req-2`), a pending recurring match (`slot-3` with `req-1`), open slots, and a cancelled slot (`slot-8`). Use them to test the manager queue and status changes.

Next up for the instructor view: the profile, assigned requests with their status, the confirmed lesson schedule, and availability editing.

## Family

| What | Where | Status |
| --- | --- | --- |
| Login screen where the member ID picks the view (01 family, 02 instructor, 03 manager), with Sign out in every view | `src/app/index.tsx`, `src/app/_layout.tsx`, `src/features/auth/session.ts`, `signIn()` in `src/data/api.ts`, PR 3 | Done |
| Family home uses the signed-in family and says who is signed in | `src/app/family/index.tsx`, PR 3 | Done |

**What you can use from this:**

- **Everyone:** sign in with 01, 02 or 03 to test each view. Reloading the app signs you out.
- **Any screen that shows dates:** `src/features/calendar/` is the shared lesson calendar. `<EventCalendar>` (month, week and day layouts, hover summaries, a details panel with the people on each lesson) is used by the family, instructor and manager home screens; `useCalendarEvents(role, accountId)` loads the right lessons for each role, and `dates.ts` has the plain date helpers.
- **Any screen:** use `useSession()` to get who is signed in, instead of hard-coding `SAMPLE_FAMILY_ID` or `SAMPLE_INSTRUCTOR_ID`.
- **Shared-system teammate:** `signIn(memberId)` uses three test IDs for now. The real backend can look up the member and return their role with the same signature.

## Shared system and manager

| What | Where | Status |
| --- | --- | --- |
| Supabase test backend: data saved in a shared database, live updates between phones. Falls back to in-memory sample data when `.env` is empty. | `supabase/`, `src/data/backends/`, `src/data/api.ts`, [backend.md](backend.md) | In review |
| Test logins with roles (01 to 08, password `swim-test-2027`) and role checks on every write | `src/data/test-accounts.ts`, `supabase/schema.sql` | In review |
| Duplicate-tap prevention, overlap checks, required denial reason, checkout only after approval | `supabase/schema.sql`, `src/data/backends/memory.ts` | In review |
| Manager queue: deny asks for a reason, *Add an instructor* screen, *Reset sample data* button | `src/app/manager/` | In review |

**What you can use from this:**

- **Everyone:** read [backend.md](backend.md) for how data is stored and how the views connect. Keep calling only `src/data/api.ts`; nothing changes in your screens.
- **Everyone:** errors from the data layer are plain English (for example "That slot is no longer open."). Show `error.message` to the user.
- **Family teammate:** `confirmRequest(id)` is the sample checkout. It only works once a manager approved the request, and sets `paidAt`. Tapping *Request* twice is safe.
- **Instructor teammate:** `createSlot()` now refuses overlapping times for the same instructor. The instructor screens still use `SAMPLE_INSTRUCTOR_ID`; switch them to `useSession().accountId` so instructor 05 (and new instructors) see their own schedule.
- **New data functions:** `createInstructorAccount()`, `resetSampleData()`, and `BACKEND` (which backend is running).

## Payments, lesson records, Google Calendar and Excel

Full guide and one-time setup: [payments-and-google.md](payments-and-google.md).

| What | Where | Status |
| --- | --- | --- |
| **Pay and book**: one-screen summary, Stripe Checkout (card, Apple Pay, Google Pay) in test mode, sample checkout until keys are added | `src/app/family/checkout.tsx`, `src/features/payments/`, `supabase/functions/create-checkout/`, `supabase/functions/stripe-webhook/` | In review |
| **Lesson record + signature** instead of the paper slip: auto-filled form, parent signs on the instructor's phone or later in their app, locked once signed | `src/app/instructor/lesson-record.tsx`, `src/app/family/sign-lesson.tsx`, `src/features/lesson-records/`, `lesson_records` table | In review |
| **Verification and vouchers**: QR code so the parent signs in their own app, *Not me* report for signatures on the coach's phone, coach **Turn in** voucher, manager **Approve** + **Download for billing**, 48-hour unsigned list | `src/features/lesson-records/qr-code.tsx`, `src/features/vouchers/`, `vouchers` table | In review |
| **Google Calendar**: "Add to Google Calendar" on booked lessons, plus automatic detailed events on the club calendar | `src/features/google/calendar-link.ts`, `supabase/functions/google-sync/` | In review |
| **Excel**: manager's *Download Excel*, plus an automatic Google Sheet with the same tabs | `src/features/records/`, `supabase/functions/_shared/records.ts` | In review |

**What you can use from this:**

- **Everyone:** new data functions `startCheckout()`, `getSettings()`, `getLessonRecords()`, `saveLessonRecord()`, `signLessonRecord()`, `disputeLessonRecord()`, `getVouchers()`, `turnInVoucher()`, `approveVoucher()`, `getFamilies()` and `syncGoogle()`. New types `LessonRecord` and `LESSON_SKILLS` in `src/types/booking.ts`.
- **Calendar actions:** `actions` on `<EventCalendar>` now also gets a `close()` function. Call it before opening another screen so the details panel doesn't stay on top.
- **Family teammate:** an approved request shows **Pay and book**; unsigned lesson records show under **Lessons to sign**.
- **Instructor teammate:** booked lessons have **Fill out lesson record** and **Add to Google Calendar**; the new **Voucher** tab holds signed lessons to turn in.

## Slip prices, e-signature, profile photos and week 3

| What | Where | Status |
| --- | --- | --- |
| **Prices from the paper slips**: junior instructors $40 private / $25 semi-private per person per ½ hour; Aquatics Director and Coordinator $50 / $32.50. One price list used by the app and by Stripe checkout. A 60-minute lesson is charged as two half-hours. | `supabase/functions/_shared/prices.ts`, `src/features/payments/price.ts` | In review |
| **E-signature slip**: at the end of a lesson the instructor fills the record, sees the slip (light blue for junior instructors, white for Stephanie and Annie), signs first, then the parent signs on the phone or later in their own app with the QR code. A voucher can only include lessons signed by both sides. | `src/features/lesson-records/lesson-slip.tsx`, `src/app/instructor/lesson-record.tsx`, `src/app/family/sign-lesson.tsx` | In review |
| **Profile pictures** for families, instructors and managers from the profile menu (resized to 256 px) | `src/features/profile/photo.ts`, `src/components/profile-menu.tsx`, `account_photos` table | In review |
| **Semi-private lessons**: two swimmers share one slot, each family pays its own per-person price | `slots.lesson_type`, `src/app/family/index.tsx` | In review |
| **Week 3 (Dec 21 to 27): recurring lessons and pilot scenarios**: weekly series with an end date and a clash check on every date (Pacific time), list of every lesson date before booking, *Weekly* tab for instructors, change or skip one date, manager-approved recurring matches, waitlist claims for one-time openings, *Ask any eligible instructor* requests that instructors pick up, back-to-back offers with held-back fallback times | `src/features/scheduling/`, `src/features/instructor/weekly-series.tsx`, `src/features/instructor/open-requests.tsx`, `src/features/manager/offers-panel.tsx`, `src/features/family/` | In review |

**What you can use from this:**

- **Everyone:** re-run `supabase/schema.sql` and then `supabase/sample-data.sql` in the Supabase SQL editor; profile pictures survive *Reset sample data*.
- **New test logins:** 06 family (Casey Nguyen), 07 Stephanie Segovia (Aquatics Director), 08 Annie Moore (Aquatics Coordinator).
- **New data functions:** `instructorSignLessonRecord()`, `moveOccurrence()`, `pickUpRequest()`, `getOffers()`, `sendOffer()`, `releaseOfferFallback()`, `answerOffer()`, `withdrawOffer()`, `getProfilePhotos()`, `setMyPhoto()`.
- **Calendar:** weekly series now show one event per lesson date, with moved and skipped dates applied.

## First-time setup on sign-up

| What | Where | Status |
| --- | --- | --- |
| **First-time setup**: a brand-new account sees a short step-by-step setup before the rest of the app. Families enter the parent's name, email, phone and club membership number, then each swimmer (name, age, pronouns, swim level, experience, goals, notes for the instructor). Instructors enter their name, photo, bio, years teaching, the ages and levels they teach, and their weekly availability. Managers enter their name, title, contact details and photo, and whether they teach (with availability if they do). | `src/app/setup.tsx`, `src/features/setup/`, `complete_setup()` in `supabase/schema.sql` | In review |
| **Weekly availability editor**: turn days on, set from and to times in 30-minute steps, more than one block per day, overlap check | `src/features/availability/` | In review |
| **Email verification**: everyone verifies their email with a 6-digit code before setup can be saved (10 minutes, 5 tries, one code a minute). Sample data and test projects without an email service show the code on screen instead of emailing it. | `src/features/setup/email-verify.tsx`, `supabase/functions/send-email-code/`, `issue_email_code()` and `verify_email_code()` in `supabase/schema.sql` | In review |
| **Matching by time**: families pick the days and times that work for lessons during setup. Families get an *Instructors* tab, and instructors get a *Families* tab. People free at your times are listed first, with the times you share. Everyone else is grayed out and says why. | `src/features/family/instructor-matches.tsx`, `src/features/instructor/family-matches.tsx`, `sharedTimes()` in `src/features/availability/availability.ts`, `families.preferred_times` | In review |
| **Edit later** from the profile menu (*Edit family and swimmers*, *Edit profile and availability*, *Edit my profile*) | `src/components/profile-menu.tsx` | In review |

**What you can use from this:**

- **Everyone:** re-run `supabase/schema.sql` and then `supabase/sample-data.sql`, and deploy the new Edge Function: `npx supabase functions deploy send-email-code`. Until then, the shared test database treats everyone as set up and saving setup fails.
- **Real emails:** add the secrets `RESEND_API_KEY` and `EMAIL_FROM` (a sender on a domain verified in Resend). Without them the code shows on screen ("Test mode"). Set `EMAIL_TEST_CODES=off` before real families sign up, so codes are never shown.
- **New test logins:** 09 new family, 10 new instructor, 11 new manager. They go through setup; *Reset sample data* makes them new again. Instructors a manager adds also go through setup on their first sign-in.
- **New data:** `completeSetup()`, `sendEmailCode()`, `verifyEmailCode()`, `getManagerProfile()`, `SignedInAccount.email` and `emailVerified`, `SignedInAccount.needsSetup`, `Instructor.availability`, `Swimmer.notes`, `ManagerProfile` and `AvailabilityWindow` types, and `describeAvailability()` for showing availability. The manager's instructor cards now show availability.

## Team priorities for the presentation

Full list, where each one saves, and setup steps: [team-features.md](team-features.md).

| What | Where | Status |
| --- | --- | --- |
| **Charge to member account** (one charge per lesson date, on that month's bill), family *Account* tab, manager *Billing* tab | `src/app/family/checkout.tsx`, `src/features/billing/`, `member_charges` | In review |
| **Remember me** and the saved-member *Sign in as …* button | `src/app/index.tsx`, `src/data/remember.ts`, `src/data/device-store*.ts` | In review |
| **Member ID database** and family sign-up with the membership number | `src/features/members/`, `src/app/sign-up.tsx`, `club_members`, `register_family()` | In review |
| **Live Excel link** with a *Roster* tab | `supabase/functions/live-excel/`, `supabase/functions/_shared/` | In review |
| **Lesson strip**, **shift trading board**, **notifications bell**, **praise, feedback and notes**, **instructor filters**, **quotes**, press animations | `src/features/calendar/lesson-strip.tsx`, `src/features/trades/`, `src/features/notifications/`, `src/features/notes/`, `src/features/quotes/` | In review |

**What you can use from this:**

- **Everyone:** run `supabase/team-features.sql`, then `supabase/sample-data.sql`, and deploy `live-excel` with `--no-verify-jwt`. Nothing is wiped.
- **New data functions:** `restoreSession()`, `registerFamily()`, `chargeToMemberAccount()`, `getMemberCharges()`, `markChargesBilled()`, `getClubMembers()`, `saveClubMembers()`, `setClubMemberStatus()`, `getTrades()`, `postTrade()`, `claimTrade()`, `decideTrade()`, `withdrawTrade()`, `getNotifications()`, `markNotificationsRead()`, `getNotes()`, `addNote()`, `getLiveRecordLinks()`.
- **Sample member numbers:** MIBC-2001 Okafor, MIBC-2002 Patel and MIBC-2003 Garcia can sign up as new families; MIBC-2004 Lee is inactive.

## Waitlist rules, Google Form waitlist, group programs and instructor points

Full guide and setup: [waitlist-and-programs.md](waitlist-and-programs.md).

| What | Where | Status |
| --- | --- | --- |
| **Membership type** on the club member list, and **waitlist rules** by type | `src/features/waitlist/rules.ts`, `src/features/members/club-members.tsx`, `membership_rules` | In review |
| **Waitlist** from the Google Form: one-tap import (or paste), ranked by the rules | `src/features/waitlist/`, `supabase/functions/google-waitlist/`, `waitlist_entries` | In review |
| **Group programs** (summer, Little Waves, offseason) with family signups and a waitlist when full | `src/features/programs/`, `group_programs`, `program_signups` | In review |
| **Instructor points**, June to May balances | `src/features/points/`, `instructor_points` | In review |
| Matching ranks times that fit the family's usual days and times | `fitsTimes()` in `src/features/scheduling/matching.ts` | In review |

**What you can use from this:**

- **Everyone:** run `supabase/club-programs.sql` after `team-features.sql`. Nothing is wiped.
- **New data functions:** `getMembershipRules()`, `saveMembershipRules()`, `getWaitlist()`, `importWaitlist()`, `setWaitlistStatus()`, `fetchGoogleFormWaitlist()`, `getPrograms()`, `saveProgram()`, `getProgramSignups()`, `signUpForProgram()`, `cancelProgramSignup()`, `getPointEntries()`, `addPointEntry()`. New types `MembershipRule`, `WaitlistEntry`, `GroupProgram`, `ProgramSignup`, `PointEntry`, and `ClubMember.membershipType`.

## Bug-fix pass (Dec 17)

A stress test of every page and role, with fixes. Re-run the five SQL files in order (see [before-launch.md](before-launch.md)).

- **Never stuck on a page:** every Back, Cancel and Done button works when a page was opened from a link, a new tab or a reload (`goBack()` in `src/features/navigation/go.ts`), those pages get a *Home* link in the header, not-found pages have a way back, and on the web each sidebar section is its own browser history entry, so the browser's Back button returns to the previous section. A link opened while signed out opens after signing in. Dropdown lists and the notifications panel no longer close when tapped inside.
- **Booking rules:** no opening, requesting or moving lessons in the past; impossible dates (Feb 30) and series over 52 weeks are caught in the form; moved weeks must fit pool hours. Families can **Withdraw request** (new `cancelMyRequest()`). Semi-private lessons count other families' swimmers (`Slot.placesTaken`).
- **Manager tools:** each page keeps its own search; the waitlist import leaves out rows with a missing or impossible timestamp instead of putting them first; program and points forms reject bad dates, ages, prices and amounts.
- **Database:** races that could double-book a swimmer or an instructor, cancelled lessons left on the trading board, deleted accounts leaving times stuck, and re-running `team-features.sql` are fixed. Live refresh between phones works again (it was cut off at sign-in), and lists read past 1,000 rows.

## Missing launch features (Dec 22)

| What | Where | Status |
| --- | --- | --- |
| **Cancel a booked lesson**: families (24-hour rule), instructors and managers | `src/features/calendar/cancel-lesson.tsx`, `cancel_booking()` | In review |
| **Change, reset and forgotten passwords** | `src/features/auth/change-password.tsx`, `src/features/members/reset-password.tsx`, `src/app/forgot-password.tsx`, `supabase/functions/reset-password/` | In review |
| **Group programs billed** to the member account on approval | `bill_program_signup()` in `supabase/launch.sql` | In review |
| **Add a manager**, and a list of managers under *Staff* | `src/app/manager/add-manager.tsx`, `src/features/manager/manager-list.tsx` | In review |
| **Deleted accounts erased daily** | `erase-deleted-accounts` job in `supabase/launch.sql` | In review |

- **Setup:** see the top of [before-launch.md](before-launch.md).
- **New data functions:** `cancelBooking()`, `changeMyPassword()`, `resetAccountPassword()`, `sendPasswordReset()`, `finishPasswordReset()`, `getManagers()`, `createManagerAccount()`.

## Whole-app polish pass (Dec 21)

Every screen for families, instructors and managers, on a phone and on the web. No database changes.

- **Families:** pick which child a time is for right in the lesson window (two for semi-private). Each instructor card has a *See open times* button that opens Book a lesson on that instructor. Past and cancelled requests sit apart from the ones ahead. Giving up a program spot asks first.
- **Instructors:** *Sign* on a lesson slip opens the right lesson again. Dates can be typed or picked from a small calendar (`DateField` in `src/features/calendar/date-field.tsx`). Cancelling an open time asks first and says when it takes off a whole series.
- **Managers:** the first page links to everything else that is waiting (pay, trades, program signups). All lessons can be filtered by instructor.
- **Shared pieces:** `Labeled` wraps any control with a label and hint (`src/features/manager/field.tsx`), and `splitRequests()` in `src/features/scheduling/request-timing.ts` decides what counts as past.

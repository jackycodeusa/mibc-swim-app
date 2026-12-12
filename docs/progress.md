# What's already built

Read this before you start a task, so you don't rebuild something that exists.
Each teammate updates their own section when a pull request merges.

Last updated: Dec 10, 2026.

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
- **Login screen** is the first screen. The member ID picks the view: **01** Family (Pat Example, `fam-1`), **02** Instructor (Coach Rowan Tide, `ins-1`), **03** Manager. Each view has a person icon at the top right with *Sign out*. `signIn(memberId)` in `src/data/api.ts` does the check, and `useSession()` from `src/features/auth/session.ts` tells a screen who is signed in (`role`, `accountId`, `displayName`).
- **Shared UI pieces** in `src/components/basics.tsx`: `Screen`, `Section`, `Card`, `Button`, `StatusPill` and `formatWhen()`.
- **The first flow works end to end.** An instructor opens a slot, a family requests it, and the manager approves or denies it.

Data lives in memory, so reloading the app resets everything to the sample data.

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

Starter app above. Add new work here.

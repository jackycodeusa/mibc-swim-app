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
- **Sample sign-ins** in `src/data/session.ts`. The family is `fam-1` (Pat Example) and the instructor is `ins-1` (Coach Rowan Tide).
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
| Family login: member ID plus the email on file, with a "Use the sample family" button for testing, and a Sign out button on the family home | `src/app/family/login.tsx`, `src/features/family/family-session.ts`, `signInFamily()` in `src/data/api.ts` | In review |

**What you can use from this:**

- **Everyone testing the Family view:** tap Family, then *Use the sample family* (TEST-1001, pat@example.com). TEST-1002 with jordan@example.com signs in as the second sample family. Reloading the app signs you out.
- **Family screens:** get the signed-in family with `useFamilySession()` from `@/features/family/family-session`. It gives `familyId` and `guardianName`. Use it instead of `SAMPLE_FAMILY_ID`.
- **Shared-system teammate:** `signInFamily({ memberId, email })` is a fake check against the sample families. The real backend can swap in real sign-in with the same signature.

## Shared system and manager

Starter app above. Add new work here.

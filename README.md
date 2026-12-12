# MIBC Swim Lessons (Expo starter)

iPhone app for booking MIBC swim lessons, built with Expo (React Native) and Expo Router.
It has three role views (Family, Instructor, Manager) that share one fake data layer
with **fictional sample data**. No real members, prices, or logins are in this repo.

**New here? Follow [SETUP.md](SETUP.md) step by step.**

**Before each task, read [docs/progress.md](docs/progress.md) to see what's already built.**

## Run it

You need a Mac with Xcode (and its iOS Simulator) and Node.js 20 or newer.

```bash
git clone <repo-url>
cd mibc-swim
npm install
npm run ios        # starts Expo and opens the iPhone simulator
```

Other options: `npm start` and scan the QR code with Expo Go on a test iPhone, or `npm run web`.

Before you push, run:

```bash
npm run typecheck
npm run lint
```

## Try the first flow

The first screen is a login. The member ID decides which view opens:
**01** is Family, **02** is Instructor and **03** is Manager. To switch, tap
the person icon at the top right and choose *Sign out*.

1. Sign in with **02** (Instructor), tap *Open a one-time slot*, fill in a future date and time, and save.
2. Sign out, sign in with **01** (Family). Find the new slot in the Day, Week or Month view and tap *Request*.
3. Sign out, sign in with **03** (Manager). The request is under *Pending*. Approve or deny it.
4. Sign in with **01** again to see the new status under *My requests* (and the reason, if denied).

Without a `.env`, data lives in memory, so reloading the app resets it. With the Supabase test project in `.env`, data is saved and shared by every phone. See [docs/backend.md](docs/backend.md).

## Where things live

| Path | What it is | Owner |
| --- | --- | --- |
| `src/app/family/` | Family screens | Family teammate |
| `src/app/instructor/` | Instructor screens | Instructor teammate |
| `src/app/manager/` | Manager screens | Shared-system teammate |
| `src/app/index.tsx`, `src/app/_layout.tsx` | Login screen and root navigation (only your role's view is reachable) | Shared-system teammate |
| `src/types/booking.ts` | **The contract**: Slot, Request, Swimmer, Instructor, Family and all statuses | Shared-system teammate reviews every change |
| `src/data/api.ts` | Fake data layer: `getSlots()`, `createSlot()`, `createRequest()`, `approveRequest()`, `denyRequest()`… | Shared-system teammate |
| `src/data/sample-data.ts` | Fictional sample instructors, families, swimmers, slots, requests | Anyone (instructor teammate maintains sample schedules) |
| `src/data/use-data.ts` | `useData()` hook: loads data and refreshes when any role changes it | Shared-system teammate |
| `src/features/auth/session.ts` | Who is signed in: `useSession()` gives `role`, `accountId`, `displayName` | Shared-system teammate |
| `src/data/session.ts` | Sample family and instructor ids | Shared-system teammate |
| `src/components/basics.tsx` | Shared UI bits: `Screen`, `Card`, `Button`, `StatusPill` | Anyone; keep changes small |

Each route folder is a screen stack. To add a screen, add a file such as
`src/app/instructor/slot-editor.tsx`; it is reachable at `/instructor/slot-editor`.

### Rules for the data layer

- Screens **only** talk to data through the functions in `src/data/api.ts`. Never import `sample-data.ts` into a screen.
- The real backend will replace the function bodies later. Signatures stay the same, so your screens won't need changes.
- Need a new function or field? Open a small PR that touches `src/types/booking.ts` / `src/data/api.ts` and ask the shared-system teammate to review.

### Statuses

- **Slot:** `open` → `pending` (someone requested it) → `confirmed`, or back to `open` if the request is denied. `cancelled` if withdrawn.
- **Request:** `pending` → `approved` (family then does forms and payment) → `confirmed`. Or `denied` (reason required). `cancelled` if withdrawn.

## How we work

1. **Agree on the day's pass check** at the start of each workday.
2. **One small branch per task**, named `<role>/<task>`, for example `instructor/slot-editor`, `family/request-screen`, `shared/backend-setup`.
   ```bash
   git checkout main && git pull
   git checkout -b instructor/slot-editor
   ```
3. **Stay in your folder.** Changes outside it (types, data layer, shared components) go through the shared-system teammate.
4. **Open a pull request** that lists the files changed and how you tested it.
5. **Someone from another role runs the flow** on your branch before it merges. The shared-system teammate reviews any booking or permission change.
6. Merge into `main`, delete the branch, and pull.

## Still to confirm with the club

- Lesson prices (`LESSON_PRICES` in `src/types/booking.ts` is `null` until then) and payment forms.
- Where membership status and type come from.
- Apple developer account access for TestFlight and App Store builds.

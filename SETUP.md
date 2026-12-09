# Setup guide (start here if you've never done this before)

This gets you from nothing to the swim app running on your computer, with your own
area to build in. It takes about an hour, and most of that is waiting for downloads.

**You need:** a Mac (best), or any computer plus an iPhone.

---

## Where the code is

The code lives in **two places** that stay in sync:

1. **Online on GitHub:** https://github.com/jackycodeusa/mibc-swim-app. This is the shared master copy.
   The `main` branch is the official version everyone builds on.
2. **On your Mac:** `Documents/GitHub/mibc-swim-app`. This is your own copy. You change this one,
   then upload (Push) it so it reaches GitHub.

Inside, the parts you care about:

```
src/app/family/       <- family screens (each .tsx file is one screen)
src/app/instructor/   <- instructor screens
src/app/manager/      <- manager screens
src/types/booking.ts  <- what a Slot, Request, Swimmer, Instructor looks like
src/data/api.ts       <- getSlots(), createSlot(), createRequest()... (fake data for now)
src/data/sample-data.ts <- the made-up coaches, families and slots
```

## How the app grows day by day

- Every finished task gets **merged into `main`** on GitHub. `main` keeps growing.
- Each time you start, you **Pull** `main`, so your copy has everything everyone finished so far.
- You make a **branch** (your own scratch copy), build one thing, and merge it back.
- Tomorrow you Pull again and build on top of today. Nothing gets lost, and GitHub keeps every old version.

## Part 1: Accounts (5 minutes)

1. Go to **github.com** and click **Sign up**. Make a free account.
2. Text your GitHub username to Jarvis, who will add you to the project.
3. Check your email for **"invited you to collaborate on jackycodeusa/mibc-swim-app"** and click **Accept invitation**.

## Part 2: Install 4 free apps (start these now, they're big)

| App | Where to get it | Notes |
| --- | --- | --- |
| **Xcode** (Mac only) | Mac App Store, search "Xcode" | About 10 GB. Open it once when done, agree to the terms, and if it asks which platforms to install, tick **iOS**. |
| **Node.js** | nodejs.org, click the big **LTS** button | Run the installer, click Continue until it's done. |
| **GitHub Desktop** | desktop.github.com | Sign in with your GitHub account when it opens. |
| **VS Code** | code.visualstudio.com | This is where you'll edit the code. |

No Mac? Skip Xcode. Install **Expo Go** from the App Store on your iPhone instead.

## Part 3: Download the app code (2 minutes)

1. Open **GitHub Desktop**.
2. Click **File → Clone Repository**.
3. Pick **jackycodeusa/mibc-swim-app** from the list. Leave the folder as it is. Click **Clone**.
4. Click **Repository → Open in Terminal** (on Windows: **Open in Command Prompt**).
5. In the window that opens, type this and press Enter. Wait until it finishes (1 to 3 minutes):

   ```
   npm install
   ```

## Part 4: Run the app

In that same Terminal window, type:

```
npm run ios
```

After a minute, a pretend iPhone opens on your screen with the app on it. Tap a role
(Family, Instructor or Manager) to look around.

**No Mac / using your own iPhone:** type `npx expo start` instead. A QR code appears.
Open the iPhone **Camera**, point it at the QR code, and tap the banner to open it in Expo Go.
Your phone and computer must be on the same Wi-Fi.

To stop the app, click the Terminal window and press **Control + C**.

✅ **You're at the starting line** when the app opens and you can tap into your role.

---

## Your part of the app

Each person builds in their own folder, so nobody gets in anyone's way.

| Person | Your folder | What you build |
| --- | --- | --- |
| Family teammate | `src/app/family/` | Signup, swimmer profiles, picking an instructor, requesting lessons, lesson history |
| Instructor (Jarvis) | `src/app/instructor/` | Instructor profile, opening time slots, requests, lesson notes |
| Shared + manager teammate | `src/app/manager/` and `src/data/` | Manager approve/deny screen, and later the real database |

To open the code: in GitHub Desktop click **Repository → Open in Visual Studio Code**.
While `npm run ios` is running, every time you save a file the pretend iPhone updates by itself.

The app uses **made-up sample data** (fake families, coaches and time slots in `src/data/sample-data.ts`).
That way you can build your screens today without waiting for anyone else.

## Building with Claude

Each person uses **their own Claude account** (free works to start). Claude accounts are for one person each.

1. Sign in at **claude.ai/code** and connect your GitHub account when it asks. Pick the **jackycodeusa/mibc-swim-app** repo.
2. Ask for one task at a time and say which part you own. For example:
   *"I'm the family teammate. On a new branch called family/request-screen, build the screen where a parent picks an open slot and requests it for their swimmer. Only change files in src/app/family. Open a pull request when done."*
3. Claude writes the code, uploads the branch, and opens a pull request. It sends you the link.
4. To try it on your Mac: in GitHub Desktop click **Fetch origin**, then **Current branch**, pick that branch,
   and run `npm run ios`. Tell Claude what to fix, if anything.
5. When it works, a teammate from another part tries it too, then clicks **Merge** on GitHub.

Claude can't run the pretend iPhone for you, so you still need the setup above to see your work.

## How to save and share your work yourself (every task)

1. **Start fresh:** in GitHub Desktop, set **Current branch** to `main` and click **Fetch origin** (then **Pull** if it shows up).
2. **Make a branch for your task:** click **Current branch → New branch**. Name it after your folder and the task, like `family/request-screen`. Click **Create branch**.
3. **Build.** Edit files in VS Code and check them in the pretend iPhone.
4. **Save a checkpoint:** in GitHub Desktop, type a short summary at the bottom left (like "Add request button") and click **Commit**.
5. **Upload it:** click **Publish branch** (later it says **Push origin**).
6. **Ask for a check:** click **Create Pull Request**. On the page that opens, write what you changed and how you tested it. Then click **Create pull request**.
7. A teammate from a different part tries it. When it works, they click **Merge** on GitHub.

**Checking someone else's work:** in GitHub Desktop click **Current branch** and pick their branch.
The pretend iPhone switches to their version. Try it, then click **Merge pull request** on their
pull request page. Switch back to `main` and do step 1 again.

**Done for the day:** Commit and Push anything you want to keep, click the Terminal window and press
**Control + C** to stop the app, then close VS Code.

Rules that keep us from breaking each other's work:
- Only change files in **your folder**. If you need something in `src/types/` or `src/data/`, ask the shared teammate or include it in your pull request and tag them.
- Get data only through the functions in `src/data/api.ts` (like `getSlots()`), never from `sample-data.ts` directly.
- Keep each branch small: one screen or one fix.
- Never work directly on `main`. Always make your own branch first.

## If something goes wrong

- **"command not found: npm"**: Node.js didn't install. Reinstall it from nodejs.org, then close and reopen Terminal.
- **"xcrun: error" or no pretend iPhone appears**: open Xcode once, accept the terms, and install the iOS platform (Xcode → Settings → Components). Then try `npm run ios` again.
- **The app shows a red error screen**: read the first line. It usually names the file and line you just changed.
- **Something breaks right after you Pull**: in Terminal press **Control + C**, type `npm install`, then `npm run ios` again.
- **App is stuck or acting weird**: press **Control + C** in Terminal, then `npm run ios` again.
- **Still stuck**: copy the error and ask Claude: "I'm working on an Expo app and got this error: …"

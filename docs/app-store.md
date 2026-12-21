# Putting MIBC Swim on the App Store

The settings are ready; the account, approvals and submission are done by people.
Checked against Apple's and Expo's pages on December 21, 2026. Never put a password in this file.

## What is set up

- `app.json`: bundle ID `com.mibeachclub.swim` (can't change after the first upload), iPhone only,
  light look, "no special encryption" answer, and Apple's privacy manifest.
- `eas.json`: a `production` store build that raises the build number by itself and keeps the test
  account buttons and sample data off.
- iPhone builds hide the card button until `payments_mode` is `stripe-live`. Charging to the member account works.

## Before the first build

1. The club enrols in the Apple Developer Program as an **organization** (99 USD a year; needs a D-U-N-S number).
   The app handles children's details and health notes, and Apple wants the organization itself to submit such apps (5.1.1(ix)).
2. The club approves the privacy, health data and terms pages; set `POLICIES_APPROVED` in `src/constants/club.ts`.
3. The privacy policy is at a public web address.
4. Everything in [before-launch.md](before-launch.md) that concerns the real database is done, including
   `launch.sql` (Delete account) and real emails (`RESEND_API_KEY`, `EMAIL_TEST_CODES=off`).
5. `npm run check:launch` has nothing left under "Must fix".

## Build and submit (Windows is fine, no Mac needed)

```bash
npx eas-cli@latest login
npx eas-cli@latest init                                      # once; commit the project ID it adds to app.json
npx eas-cli@latest build --platform ios --profile production
npx eas-cli@latest submit --platform ios --profile production
```

The build appears in App Store Connect under TestFlight. Test it on a real iPhone before sending it to review.

## Unlisted, by link only

Members install the app from a link; it isn't in App Store search. Say "intended for unlisted
distribution" in the review notes, choose manual release, submit for review, then send
[Apple's request form](https://developer.apple.com/contact/request/unlisted-app/). Release only once
Pricing and Availability shows "Unlisted App".

## Check on a real iPhone

These can't be checked in a browser:

- Every screen opens with no pop-up message, and the clock and battery stay readable.
- The keyboard never covers the field being typed in (sign in, sign up, setup).
- Scanning a lesson slip's QR code opens that slip, with the app closed and with it open.
- Picking a profile photo, signing with a finger, and downloading Excel.
- Settings, then Delete my account (use a throwaway account).

## App privacy answers

All "linked to the user", "App functionality" only, never tracking. Keep these in step with
`ios.privacyManifests` in `app.json`: Name, Email Address, Phone Number, Health (swimmer notes),
Photos or Videos, Other User Content, User ID, Purchase History.

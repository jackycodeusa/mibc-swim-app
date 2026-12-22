#!/usr/bin/env node
/**
 * Launch check: lists everything that still looks like a placeholder, a test
 * setting or a draft. Run before publishing the website or a store build:
 *
 *   npm run check:launch
 *
 * Exits with 1 while anything in "Must fix" is left. "Check" items are
 * reminders that depend on how the club launches (for example store builds).
 */
import { existsSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

const mustFix = [];
const check = [];

// ---- Club details ---------------------------------------------------------------
const club = read('src/constants/club.ts');
const email = club.match(/CLUB_CONTACT_EMAIL\s*=\s*'([^']*)'/)?.[1] ?? '';
if (/yourclub|example\.|placeholder|@test\b/i.test(email)) {
  mustFix.push(`Club contact email is a placeholder "${email}" (src/constants/club.ts, CLUB_CONTACT_EMAIL).`);
} else if (!email) {
  check.push('No club contact email yet (src/constants/club.ts, CLUB_CONTACT_EMAIL): Contact links call the club instead. Add one for privacy and refund requests if the club has it.');
}
const phone = club.match(/CLUB_PHONE\s*=\s*'([^']*)'/)?.[1] ?? '';
if (!phone || /555-01\d\d/.test(phone)) mustFix.push(`Club phone "${phone}" looks missing or made up (src/constants/club.ts, CLUB_PHONE).`);
if (/POLICIES_APPROVED\s*=\s*false/.test(club)) {
  mustFix.push('The privacy, health data and terms pages still show "Draft for the club to review" (src/constants/club.ts, POLICIES_APPROVED).');
}

// ---- Policy pages -----------------------------------------------------------------
for (const page of ['src/app/privacy.tsx', 'src/app/terms.tsx', 'src/app/health-data.tsx']) {
  const text = read(page);
  const n = (text.match(/to\s+be\s+confirmed/gi) ?? []).length;
  if (n) mustFix.push(`${page} still has ${n} part${n === 1 ? '' : 's'} marked "to be confirmed by the club".`);
}

// ---- Environment (.env, or the build's own environment such as EAS) ---------------
const env = { ...process.env };
// The files Expo loads for a release build, most specific first.
for (const file of ['.env.production.local', '.env.local', '.env.production', '.env']) {
  if (!existsSync(new URL(file, root))) continue;
  for (const line of read(file).split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}
if (!env.EXPO_PUBLIC_SUPABASE_URL || !env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
  mustFix.push('No Supabase URL and key: a build would have no database (EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY).');
}
if (env.EXPO_PUBLIC_SHOW_TEST_ACCOUNTS === '1') {
  mustFix.push('EXPO_PUBLIC_SHOW_TEST_ACCOUNTS=1 is on: the sign-in page would show the one-tap test accounts and accept a blank password.');
}
if (env.EXPO_PUBLIC_ALLOW_SAMPLE_DATA === '1') {
  mustFix.push('EXPO_PUBLIC_ALLOW_SAMPLE_DATA=1 is on: a build without Supabase keys would run on made-up sample data.');
}

// ---- App name and store details ----------------------------------------------------
const app = JSON.parse(read('app.json')).expo ?? {};
if (!app.ios?.bundleIdentifier) check.push('app.json has no ios.bundleIdentifier (needed for an App Store build).');
if (!app.extra?.eas?.projectId) check.push('app.json has no EAS project yet: run `npx eas-cli@latest init` once before a store build (docs/app-store.md).');
if (!app.android?.package) check.push('app.json has no android.package (needed for a Google Play build).');

check.push('Supabase: run supabase/remove-test-accounts.sql once (deletes the test sign-ins 01 to 11, whose password is in the repo), and never run supabase/schema.sql or supabase/sample-data.sql on the real database.');
check.push('Supabase secrets: payments_mode, EMAIL_TEST_CODES=off, ALLOWED_ORIGINS and EMAIL_FROM on the club\'s domain (docs/before-launch.md).');

// ---- Report -------------------------------------------------------------------------
if (mustFix.length) {
  console.log('Must fix before launch:');
  for (const m of mustFix) console.log(`  - ${m}`);
} else {
  console.log('Must fix before launch: nothing left.');
}
console.log('\nCheck:');
for (const c of check) console.log(`  - ${c}`);
process.exit(mustFix.length ? 1 : 0);

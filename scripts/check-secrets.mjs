// Fails if a file that git tracks holds something that looks like a secret
// key. Runs before lint (npm run lint). The Supabase *publishable* key in .env
// is meant to be public; secret keys, the service role key, Stripe secret
// keys, Resend keys and private keys must never be committed.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const PATTERNS = [
  [/sb_secret_[A-Za-z0-9_-]{10,}/, 'Supabase secret key'],
  [/\bsk_(live|test)_[A-Za-z0-9]{10,}/, 'Stripe secret key'],
  [/\brk_(live|test)_[A-Za-z0-9]{10,}/, 'Stripe restricted key'],
  [/\bwhsec_[A-Za-z0-9]{10,}/, 'Stripe webhook secret'],
  [/\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{8,}/, 'Resend API key'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/"type":\s*"service_account"/, 'Google service account file'],
  [/SERVICE_ROLE_KEY\s*=\s*\S{20,}/, 'Supabase service role key'],
];

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
const found = [];
for (const file of files) {
  if (file === 'scripts/check-secrets.mjs' || /\.(png|jpe?g|gif|webp|ico|ttf|otf|woff2?|mp4|gz|zip|xlsx)$/i.test(file)) continue;
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  for (const [re, what] of PATTERNS) if (re.test(text)) found.push(`${file}: looks like a ${what}`);
}
if (found.length) {
  console.error('Possible secrets in files git tracks. Move them to Supabase secrets or an ignored .env file:\n' + found.join('\n'));
  process.exit(1);
}
console.log(`No secrets found in ${files.length} tracked files.`);

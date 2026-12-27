# Hosting the web app: security headers

The web build uses server output (`"web": { "output": "server" }` in `app.json`),
so pages come from the Expo server (EAS Hosting, or `expo-server` adapters for
Express, Vercel, Netlify, Cloudflare Workers or Bun).

## The free website on GitHub Pages

Every change to `main` is built and put at **https://jackycodeusa.github.io/mibc-swim-app/**
by `.github/workflows/website.yml`. It needs one setting, once: in the GitHub
repo, **Settings → Pages → Source → GitHub Actions**. The workflow sets
`WEB_BASE_PATH`, and `app.config.ts` then builds plain files for that folder.

It's a good place to start, with two limits: GitHub Pages can't send the
security headers below, and the address isn't the club's. Before real families
use it, move to the club's own address: either add it under **Settings →
Pages → Custom domain** (and set `WEB_BASE_PATH` to nothing, with
`output: 'static'`), or use a host from the list above, which sends the headers.
Then set the Supabase secret `ALLOWED_ORIGINS` to the new address.

## Supabase keys: set them on the host too

`EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` must be
set in **two** places, with the same values:

1. where `npx expo export -p web` runs, so the browser code has them, and
2. on the web host, as run-time environment variables, because the server draws
   each page first and reads them again then.

With only the first, the server sends "MIBC Swim isn't connected yet" and the
browser replaces it with the sign-in page a moment later (React error #418 in
the console). To check a deployed site, this should print nothing:
`curl -s https://YOUR-SITE/ | grep "connected yet"`.

## What the app already sends

`app.json` sets these on every response through the `expo-router` plugin's
`headers` option (a documented option of the SDK 58 `expo-router` config
plugin, see `node_modules/expo-router/plugin/options.json`). You can see them
in dev too: `curl -I http://localhost:8081/`.

| Header | Value | Why |
| --- | --- | --- |
| `X-Content-Type-Options` | `nosniff` | Browsers trust the declared file type and don't guess. |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Other sites (Stripe, Google) see only our domain, never the page address with `?section=` or IDs. |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` | The web app doesn't use these. (Photo upload uses a file picker, which isn't affected. Stripe Checkout runs on Stripe's own page.) |
| `X-Frame-Options` | `DENY` | No one can frame the app (clickjacking). Older browsers. |
| `Content-Security-Policy` | `frame-ancestors 'none'; base-uri 'self'; object-src 'none'` | The same protection for modern browsers, plus two safe defaults. It does **not** restrict scripts yet; see below. |
| `Strict-Transport-Security` | `max-age=31536000` | Once a browser has seen the site over HTTPS, it always uses HTTPS for a year. Browsers ignore it over plain `http://` (local dev). |

## Before launch: add a full Content-Security-Policy

A full script/connect policy depends on the production domain and on which
services are switched on, so it isn't hard-coded yet. Recommended starting
point (replace `YOUR-PROJECT` with the Supabase project ref):

```
Content-Security-Policy:
  default-src 'self';
  script-src 'self';
  style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob: https://YOUR-PROJECT.supabase.co;
  font-src 'self' data:;
  connect-src 'self' https://YOUR-PROJECT.supabase.co wss://YOUR-PROJECT.supabase.co;
  frame-src https://checkout.stripe.com;
  form-action 'self' https://checkout.stripe.com;
  frame-ancestors 'none';
  base-uri 'self';
  object-src 'none';
  upgrade-insecure-requests
```

Notes:

- `style-src 'unsafe-inline'` is needed because React Native Web writes styles
  into a `<style>` tag at runtime.
- The server-rendered page includes a small inline script for hydration in some
  Expo versions. If the browser console reports a blocked inline script, either
  add its hash to `script-src` or (if the host supports it) a per-request nonce.
- The page also has our own small inline script (`MARK_DARK` in
  `src/app/+html.tsx`) that stops dark mode from flashing white. A plain
  `script-src 'self'` blocks it, so add its hash too. The browser console
  prints the exact `'sha256-…'` to copy, and it changes if the script does.
- Stripe Checkout opens on `checkout.stripe.com` as a full page or popup, so
  only `form-action`/`frame-src` need it. Google Calendar/Sheets and Resend are
  called from Supabase Edge Functions, not the browser, so they don't appear.
- **Roll it out safely:** send it first as
  `Content-Security-Policy-Report-Only`, use the app as each role (family,
  instructor, manager, checkout), check the console for reports, then switch
  to the enforcing header and replace the short CSP in `app.json`.

## Other host settings

- **HSTS:** after the domain is confirmed HTTPS-only (including subdomains),
  raise it to `max-age=63072000; includeSubDomains; preload` and consider
  submitting it to hstspreload.org. Don't add `includeSubDomains` if the club
  has other subdomains that still serve plain HTTP.
- **Cross-Origin-Opener-Policy:** `same-origin-allow-popups` is safe (the
  Stripe payment window is a popup that the app checks on).
- **Cache:** let the host cache `/_expo/static/*` forever (file names change
  with each build); keep HTML uncached.
- If the host serves static files outside the Expo server (a CDN in front),
  set the same headers there too, so `/favicon.png`, `/og-image.png` and the
  JS bundles get them.

## Where to change them

- All responses: `app.json` → `plugins` → `expo-router` → `headers`.
- Only some paths: the same plugin's `pageHeaders` option
  (`[{ "source": "/manager", "headers": { … } }]`).
- Per request (computed values like a nonce): a `src/app/+middleware.ts` can
  only return its own `Response` or pass through, so for values that depend on
  the request, set them in the host adapter (Express/Vercel/Workers) instead.

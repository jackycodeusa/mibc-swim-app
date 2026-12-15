/** Small helpers shared by the Edge Functions (Deno). */

/**
 * Which web pages may call the functions from a browser. Set the secret
 * ALLOWED_ORIGINS to a comma-separated list (e.g.
 * "https://swim.mibc.org,http://localhost:8081"); APP_WEB_URL is allowed too.
 * With neither set, any origin is allowed ('*'), which is fine for the test
 * project but should be tightened before launch (docs/before-launch.md).
 * The phone apps don't send an Origin, so this only matters for the web app.
 */
function allowedOrigins(): string[] {
  const list = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
  const web = Deno.env.get('APP_WEB_URL');
  if (web) {
    try {
      list.push(new URL(web).origin);
    } catch {
      // not a URL: ignore
    }
  }
  return list;
}

function corsHeaders(req: Request): Record<string, string> {
  const allowed = allowedOrigins();
  const origin = req.headers.get('Origin') ?? '';
  const allowOrigin = allowed.length === 0 ? '*' : allowed.includes(origin) ? origin : allowed[0];
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    ...(allowed.length ? { Vary: 'Origin' } : {}),
  };
}

/**
 * Deno.serve with CORS: answers the browser's OPTIONS check and adds the CORS
 * headers to every reply.
 */
export function serve(handler: (req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    const headers = corsHeaders(req);
    if (req.method === 'OPTIONS') return new Response('ok', { headers });
    const res = await handler(req);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  });
}

/** JSON reply. Errors use { error: "plain English message" }, which the app shows as is. */
export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** What the app sees when something unexpected fails. The details go to the function's logs only. */
export const GENERIC_ERROR = 'Something went wrong. Please try again, or ask a manager if it keeps happening.';

/** Log the real error and reply with a generic message. */
export function failed(where: string, e: unknown, status = 500): Response {
  console.error(where, e);
  return json({ error: GENERIC_ERROR }, status);
}

export function env(name: string, fallback?: string): string {
  const v = Deno.env.get(name) ?? fallback;
  if (v === undefined || v === '') throw new Error(`Missing secret ${name}. See docs/payments-and-google.md.`);
  return v;
}

/** Compare two secrets without leaking (through timing) how much of them matched. */
export function sameSecret(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

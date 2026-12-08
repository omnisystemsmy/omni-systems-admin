// Google Search Console for omnisystems.my, read-only, for the admin's Search page. Admins only.
//   POST { action: 'report', days }  → totals (and the period before), clicks and impressions per day, top queries,
//                                      pages, countries and devices for the last `days` days
//   POST { action: 'status' }        → whether it is set up, the property and the service account's email
//
// Set up once (see the Search page in the admin for the steps):
//   GSC_SERVICE_ACCOUNT   the JSON key of a Google Cloud service account with the Search Console API enabled,
//                         added in Search Console → Settings → Users and permissions (Restricted is enough)
//   GSC_SITE_URL          the property: sc-domain:omnisystems.my (Domain property) or https://www.omnisystems.my/
// Google never says who searched: only queries, pages, countries and devices, in totals.
import { env, json, cors, requireAdmin, serviceClient } from '../_shared/util.ts';

const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

interface Key { client_email: string; private_key: string }
interface Row { keys?: string[]; clicks: number; impressions: number; ctr: number; position: number }

function readKey(): Key | null {
  const raw = env('GSC_SERVICE_ACCOUNT');
  if (!raw) return null;
  try {
    const key = JSON.parse(raw);
    return key.client_email && key.private_key ? key : null;
  } catch {
    return null;
  }
}

const b64url = (data: ArrayBuffer | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

let cached: { token: string; until: number } | null = null;

// A service account signs its own JWT and trades it for an access token (no browser, no refresh token to expire).
async function accessToken(key: Key): Promise<string> {
  if (cached && cached.until > Date.now() + 60_000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify({ iss: key.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 }))}`;
  const pem = key.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const signer = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', signer, new TextEncoder().encode(unsigned));
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(signature)}` }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(`Google sign-in failed: ${data.error_description || data.error || res.status}`);
  cached = { token: data.access_token, until: Date.now() + Number(data.expires_in || 3600) * 1000 };
  return cached.token;
}

class SetupError extends Error {}

async function query(token: string, site: string, body: Record<string, unknown>): Promise<Row[]> {
  const res = await fetch(`https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'web', dataState: 'all', ...body }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 403 || res.status === 404) throw new SetupError(data.error?.message || 'No access to this Search Console property.');
  if (!res.ok) throw new Error(data.error?.message || `Search Console answered ${res.status}.`);
  return data.rows ?? [];
}

// Dates in Malaysia time, as YYYY-MM-DD.
const day = (offset: number) => new Date(Date.now() + 8 * 3600_000 - offset * 86400_000).toISOString().slice(0, 10);
const totals = (rows: Row[]) => rows[0] ? { clicks: rows[0].clicks, impressions: rows[0].impressions, ctr: rows[0].ctr, position: rows[0].position } : { clicks: 0, impressions: 0, ctr: 0, position: 0 };
const flat = (rows: Row[], name: string) => rows.map(r => ({ [name]: r.keys?.[0] ?? '', clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position }));

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { ok: false, error: 'Use POST.' }, 405);
  if (!(await requireAdmin(req, serviceClient()))) return json(req, { ok: false, error: 'Admins only.' }, 401);

  const body = await req.json().catch(() => ({}));
  const key = readKey();
  const site = env('GSC_SITE_URL', 'sc-domain:omnisystems.my');
  if (!key) return json(req, { ok: false, setup: 'key', site, error: 'Search Console is not connected yet.' });
  if (body.action === 'status') return json(req, { ok: true, site, email: key.client_email });

  const days = Math.max(1, Math.min(480, Number(body.days) || 28));
  const range = { startDate: day(days - 1), endDate: day(0) };
  const before = { startDate: day(2 * days - 1), endDate: day(days) };
  try {
    const token = await accessToken(key);
    const [now, prev, daily, queries, pages, countries, devices] = await Promise.all([
      query(token, site, range),
      query(token, site, before),
      query(token, site, { ...range, dimensions: ['date'], rowLimit: 500 }),
      query(token, site, { ...range, dimensions: ['query'], rowLimit: 250 }),
      query(token, site, { ...range, dimensions: ['page'], rowLimit: 50 }),
      query(token, site, { ...range, dimensions: ['country'], rowLimit: 20 }),
      query(token, site, { ...range, dimensions: ['device'], rowLimit: 5 }),
    ]);
    return json(req, {
      ok: true, site, email: key.client_email, range,
      totals: totals(now), previous: totals(prev),
      daily: flat(daily, 'date'), queries: flat(queries, 'query'), pages: flat(pages, 'page'),
      countries: flat(countries, 'country'), devices: flat(devices, 'device'),
    });
  } catch (error) {
    if (error instanceof SetupError) return json(req, { ok: false, setup: 'permission', site, email: key.client_email, error: error.message });
    return json(req, { ok: false, error: error instanceof Error ? error.message : 'Search Console could not be reached.' }, 502);
  }
});

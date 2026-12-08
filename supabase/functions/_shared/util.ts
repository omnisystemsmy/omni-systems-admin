// Helpers shared by the social Edge Functions.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

export const env = (name: string, fallback = ''): string => Deno.env.get(name)?.trim() || fallback;

export const SUPABASE_URL = env('SUPABASE_URL');
export const ADMIN_URL = env('ADMIN_URL', 'https://admin.omnisystems.my').replace(/\/+$/, '');
// Providers send the browser back here. Vercel proxies <admin>/oauth/callback to social-callback
// (see vercel.json), so every app registers a URL on our own domain.
export const CALLBACK_URL = env('SOCIAL_CALLBACK_URL', `${ADMIN_URL}/oauth/callback`);
export const GRAPH_VERSION = env('META_GRAPH_VERSION', 'v24.0');
export const LINKEDIN_VERSION = env('LINKEDIN_VERSION', '202609');

// service_role client: bypasses RLS. Only ever used inside Edge Functions.
export function serviceClient(): SupabaseClient {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

// Where the admin is opened from. A call from any other origin is refused by the browser, silently: keep this in
// step with the admin's real domain (admin.yusufaiman.me is the old one, kept so a bookmark still works).
export const ALLOWED_ORIGINS = [...new Set([ADMIN_URL, 'https://admin.omnisystems.my', 'https://admin.yusufaiman.me', 'http://localhost:5180', 'http://127.0.0.1:5180'])];

export function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ADMIN_URL,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

export const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } });

// The caller must be signed in and listed in admin_users.
export async function requireAdmin(req: Request, db: SupabaseClient): Promise<string | null> {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return null;
  const { data: row } = await db.from('admin_users').select('user_id').eq('user_id', data.user.id).maybeSingle();
  return row ? data.user.id : null;
}

export function randomToken(bytes = 32): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...buf)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const secondsFromNow = (seconds?: number | null) =>
  seconds ? new Date(Date.now() + Number(seconds) * 1000).toISOString() : null;

/** An error from a platform. `retry` marks temporary problems (rate limits, outages). `auth` means reconnect. */
export class PlatformError extends Error {
  retry: boolean;
  auth: boolean;
  constructor(message: string, { retry = false, auth = false } = {}) {
    super(message);
    this.retry = retry;
    this.auth = auth;
  }
}

/** fetch + JSON with readable errors. */
export async function call(url: string, init: RequestInit = {}, label = 'Request'): Promise<{ data: any; res: Response }> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (error) {
    throw new PlatformError(`${label}: network error (${(error as Error).message})`, { retry: true });
  }
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const detail = describe(data) || res.statusText;
    throw new PlatformError(`${label} failed (${res.status}): ${detail}`.slice(0, 900), {
      retry: res.status === 429 || res.status >= 500,
      auth: res.status === 401 || isAuthError(data),
    });
  }
  return { data, res };
}

function describe(data: any): string {
  if (!data) return '';
  if (typeof data === 'string') return data.slice(0, 400);
  const e = data.error;
  if (e && typeof e === 'object') return [e.message, e.error_user_msg, e.code && `code ${e.code}`, e.error_subcode && `subcode ${e.error_subcode}`].filter(Boolean).join(' · ');
  if (typeof e === 'string') return [e, data.error_description].filter(Boolean).join(': ');
  return data.message || data.error_description || JSON.stringify(data).slice(0, 400);
}

function isAuthError(data: any): boolean {
  const code = data?.error?.code;
  return code === 190 || code === 102 || data?.error?.code === 'access_token_invalid' || data?.error === 'invalid_grant';
}

export const form = (values: Record<string, string | number | boolean | undefined | null>) => {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== undefined && value !== null) body.set(key, String(value));
  return body;
};

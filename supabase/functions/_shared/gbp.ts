// Google Business Profile helpers shared by business-profile and business-callback.
//
// Secrets: GBP_CLIENT_ID and GBP_CLIENT_SECRET, a Google Cloud OAuth client (Web application) whose authorised
// redirect URI is REDIRECT_URI below. GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET (the YouTube client) are used when
// the GBP ones are not set. Google only answers once the project is approved for the Business Profile APIs;
// until then every call fails with a quota of 0, which surfaces here as setup 'access'.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { SUPABASE_URL, env } from './util.ts';

export const SCOPE = 'https://www.googleapis.com/auth/business.manage openid email';
export const REDIRECT_URI = env('GBP_REDIRECT_URI', `${SUPABASE_URL}/functions/v1/business-callback`);
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export const API = {
  accounts: 'https://mybusinessaccountmanagement.googleapis.com/v1',
  info: 'https://mybusinessbusinessinformation.googleapis.com/v1',
  performance: 'https://businessprofileperformance.googleapis.com/v1',
  v4: 'https://mybusiness.googleapis.com/v4',
};

export const client = () => ({
  id: env('GBP_CLIENT_ID') || env('GOOGLE_CLIENT_ID'),
  secret: env('GBP_CLIENT_SECRET') || env('GOOGLE_CLIENT_SECRET'),
});

/**
 * An error from Google, sorted by what the admin has to do about it.
 * setup: 'access' (the project is not approved yet), 'api' (an API is not enabled), 'reconnect' (sign in again),
 * 'permission' (the Google account cannot manage this profile), or '' for anything else.
 */
export class GbpError extends Error {
  setup: string;
  service: string;
  constructor(message: string, setup = '', service = '') {
    super(message);
    this.setup = setup;
    this.service = service;
  }
}

function classify(status: number, data: any, label: string): GbpError {
  const e = data?.error;
  const message = (typeof e === 'object' ? e?.message : data?.error_description || e) || `${label} answered ${status}.`;
  const details: any[] = Array.isArray(e?.details) ? e.details : [];
  const reason = details.map(d => d?.reason).find(Boolean) || '';
  const service = details.map(d => d?.metadata?.service).find(Boolean) || '';
  if (status === 401 || e === 'invalid_grant') return new GbpError('Google signed this connection out. Connect again.', 'reconnect');
  if (reason === 'SERVICE_DISABLED' || /has not been used in project|is disabled/i.test(message)) {
    return new GbpError(`${service || 'A Business Profile API'} is not enabled in the Google Cloud project.`, 'api', service);
  }
  if (status === 429 && /quota/i.test(message)) {
    return new GbpError('Google has not approved this project for the Business Profile APIs yet (its quota is 0).', 'access', service);
  }
  if (status === 403) return new GbpError(`${label}: ${message}`, 'permission');
  return new GbpError(`${label}: ${message}`.slice(0, 600));
}

export async function google(url: string, token: string, init: RequestInit = {}, label = 'Google'): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
  } catch (error) {
    throw new GbpError(`${label}: network error (${(error as Error).message}).`);
  }
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw classify(res.status, data, label);
  return data ?? {};
}

async function tokenCall(body: Record<string, string>, label: string) {
  const res = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw classify(res.status === 400 && data.error === 'invalid_grant' ? 401 : res.status, data, label);
  return data;
}

export async function exchangeCode(code: string) {
  const { id, secret } = client();
  return tokenCall({ code, client_id: id, client_secret: secret, redirect_uri: REDIRECT_URI, grant_type: 'authorization_code' }, 'Google sign-in');
}

/** The email in an id_token straight from Google's token endpoint (over TLS, so not verified again). */
export function emailFrom(idToken?: string): string | null {
  try {
    const part = (idToken || '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), '='))).email || null;
  } catch {
    return null;
  }
}

export interface Connection {
  id: number; email: string | null; account: string | null; account_name: string | null; location: string | null;
  location_title: string | null; location_meta: Record<string, unknown>; refresh_token: string; access_token: string | null;
  expires_at: string | null; status: string; status_detail: string | null; connected_at: string;
}

export async function loadConnection(db: SupabaseClient): Promise<Connection | null> {
  const { data } = await db.from('gbp_connection').select('*').eq('id', 1).maybeSingle();
  return (data as Connection) || null;
}

/** A live access token for the connection, refreshed and saved when it is about to run out. */
export async function accessToken(db: SupabaseClient, c: Connection): Promise<string> {
  if (c.access_token && c.expires_at && new Date(c.expires_at).getTime() > Date.now() + 60_000) return c.access_token;
  const { id, secret } = client();
  const data = await tokenCall({ refresh_token: c.refresh_token, client_id: id, client_secret: secret, grant_type: 'refresh_token' }, 'Google token refresh');
  const expires_at = new Date(Date.now() + Number(data.expires_in || 3600) * 1000).toISOString();
  await db.from('gbp_connection').update({ access_token: data.access_token, expires_at, updated_at: new Date().toISOString() }).eq('id', 1);
  c.access_token = data.access_token;
  c.expires_at = expires_at;
  return data.access_token;
}

export interface Place { account: string; account_name: string; location: string; title: string; address: string; maps: string | null }

/** Every location the signed-in Google account can manage, across its accounts. */
export async function listPlaces(token: string): Promise<Place[]> {
  const { accounts = [] } = await google(`${API.accounts}/accounts?pageSize=20`, token, {}, 'Business accounts');
  const places: Place[] = [];
  for (const account of accounts) {
    let pageToken = '';
    do {
      const q = new URLSearchParams({ readMask: 'name,title,storefrontAddress,metadata', pageSize: '100' });
      if (pageToken) q.set('pageToken', pageToken);
      const data = await google(`${API.info}/${account.name}/locations?${q}`, token, {}, 'Business locations');
      for (const l of data.locations || []) {
        const a = l.storefrontAddress || {};
        places.push({
          account: account.name,
          account_name: account.accountName || account.name,
          location: l.name,
          title: l.title || l.name,
          address: [...(a.addressLines || []), a.locality, a.administrativeArea].filter(Boolean).join(', '),
          maps: l.metadata?.mapsUri || null,
        });
      }
      pageToken = data.nextPageToken || '';
    } while (pageToken);
  }
  return places;
}

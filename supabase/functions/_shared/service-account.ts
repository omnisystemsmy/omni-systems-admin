// A Google Cloud service account signing its own JWT for an access token (no browser, no refresh token to expire).
// Used by analytics (GA4); search-console carries its own copy of the same steps.
import { env } from './util.ts';

export interface ServiceKey { client_email: string; private_key: string }

/** The first secret that holds a usable service-account JSON key. */
export function readServiceKey(...names: string[]): ServiceKey | null {
  for (const name of names) {
    const raw = env(name);
    if (!raw) continue;
    try {
      const key = JSON.parse(raw);
      if (key.client_email && key.private_key) return key;
    } catch { /* try the next one */ }
  }
  return null;
}

const b64url = (data: ArrayBuffer | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const cache = new Map<string, { token: string; until: number }>();

export async function serviceToken(key: ServiceKey, scope: string): Promise<string> {
  const id = `${key.client_email} ${scope}`;
  const hit = cache.get(id);
  if (hit && hit.until > Date.now() + 60_000) return hit.token;
  const aud = 'https://oauth2.googleapis.com/token';
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify({ iss: key.client_email, scope, aud, iat: now, exp: now + 3600 }))}`;
  const pem = key.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const signer = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', signer, new TextEncoder().encode(unsigned));
  const res = await fetch(aud, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(signature)}` }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(`Google sign-in failed: ${data.error_description || data.error || res.status}`);
  cache.set(id, { token: data.access_token, until: Date.now() + Number(data.expires_in || 3600) * 1000 });
  return data.access_token;
}

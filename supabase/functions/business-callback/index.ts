// Google sends the browser back here after "Connect Google" on the admin's Business page (verify_jwt is off).
// It checks the one-time state, swaps the code for tokens, saves the connection and picks the location when there
// is only one, then returns to the admin. Saved even before Google approves the API, so the admin can show that.
import { GbpError, emailFrom, exchangeCode, listPlaces } from '../_shared/gbp.ts';
import { ADMIN_URL, serviceClient } from '../_shared/util.ts';

const back = (base: string, params: Record<string, string>) =>
  new Response(null, { status: 302, headers: { Location: `${base}/business?${new URLSearchParams(params)}` } });

Deno.serve(async req => {
  const url = new URL(req.url);
  const state = url.searchParams.get('state') || '';
  const code = url.searchParams.get('code') || '';
  const denied = url.searchParams.get('error');

  const db = serviceClient();
  const { data: row } = state
    ? await db.from('gbp_oauth_states').delete().eq('state', state).select('return_to, created_at').maybeSingle()
    : { data: null };
  if (!row || Date.now() - new Date(row.created_at).getTime() > 15 * 60 * 1000) {
    return back(ADMIN_URL, { error: 'The sign-in link expired or was already used. Try Connect again.' });
  }
  const base = row.return_to;
  if (denied || !code) return back(base, { error: `Not connected: ${denied || 'Google returned no code'}.` });

  try {
    const tokens = await exchangeCode(code);
    if (!tokens.refresh_token) {
      return back(base, { error: 'Google did not return a refresh token. Remove the app at myaccount.google.com/permissions, then connect again.' });
    }
    const now = new Date().toISOString();
    const saved: Record<string, unknown> = {
      id: 1,
      email: emailFrom(tokens.id_token),
      refresh_token: tokens.refresh_token,
      access_token: tokens.access_token,
      expires_at: new Date(Date.now() + Number(tokens.expires_in || 3600) * 1000).toISOString(),
      scope: tokens.scope || null,
      account: null, account_name: null, location: null, location_title: null, location_meta: {},
      connected_at: now, updated_at: now,
    };
    try {
      const places = await listPlaces(tokens.access_token);
      if (places.length === 1) {
        const [p] = places;
        Object.assign(saved, { account: p.account, account_name: p.account_name, location: p.location, location_title: p.title, location_meta: { address: p.address, maps: p.maps }, status: 'connected', status_detail: null });
      } else {
        Object.assign(saved, { status: places.length ? 'choose_location' : 'error', status_detail: places.length ? null : 'This Google account manages no Business Profile. Connect the account that owns it.' });
      }
    } catch (error) {
      const access = error instanceof GbpError && (error.setup === 'access' || error.setup === 'api');
      Object.assign(saved, { status: access ? 'pending_access' : 'error', status_detail: (error as Error).message.slice(0, 500) });
    }
    const { error } = await db.from('gbp_connection').upsert(saved);
    if (error) throw error;
    return back(base, { connected: '1' });
  } catch (error) {
    console.error('business-callback', error);
    return back(base, { error: (error as Error).message.slice(0, 400) });
  }
});

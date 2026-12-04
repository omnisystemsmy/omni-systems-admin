// The redirect URI every provider sends the browser back to (no Supabase JWT: verify_jwt is off).
// It checks the one-time state, swaps the code for tokens, saves the accounts, and returns to the admin.
import { type Provider, exchange } from '../_shared/providers.ts';
import { ADMIN_URL, serviceClient } from '../_shared/util.ts';

const back = (params: Record<string, string>) =>
  new Response(null, { status: 302, headers: { Location: `${ADMIN_URL}/social/accounts?${new URLSearchParams(params)}` } });

Deno.serve(async req => {
  const url = new URL(req.url);
  const state = url.searchParams.get('state') || '';
  const code = url.searchParams.get('code') || '';
  const denied = url.searchParams.get('error_description') || url.searchParams.get('error_message') || url.searchParams.get('error');

  const db = serviceClient();
  const { data: row } = state
    ? await db.from('social_oauth_states').delete().eq('state', state).select('provider, created_at').maybeSingle()
    : { data: null };
  if (!row || Date.now() - new Date(row.created_at).getTime() > 15 * 60 * 1000) {
    return back({ error: 'The sign-in link expired or was already used. Try Connect again.' });
  }
  if (denied || !code) return back({ error: `Not connected: ${denied || 'no code returned'}.`, provider: row.provider });

  try {
    const accounts = await exchange(row.provider as Provider, code);
    for (const account of accounts) {
      const { token, ...fields } = account;
      const { data: saved, error } = await db.from('social_accounts').upsert({
        ...fields,
        meta: fields.meta || {},
        status: 'connected',
        status_detail: null,
        token_expires_at: token.refresh_token ? token.refresh_expires_at || null : token.expires_at || null,
      }, { onConflict: 'platform,external_id' }).select('id').single();
      if (error) throw error;
      const { error: tokenError } = await db.from('social_tokens').upsert({ account_id: saved.id, ...token, updated_at: new Date().toISOString() });
      if (tokenError) throw tokenError;
    }
    return back({ connected: row.provider, count: String(accounts.length) });
  } catch (error) {
    console.error('social-callback', row.provider, error);
    return back({ error: (error as Error).message.slice(0, 400), provider: row.provider });
  }
});

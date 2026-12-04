// POST { provider } from the admin (signed-in admin only) → { url } of the provider's sign-in page.
// A one-time state value is stored so social-callback can tell the round trip is ours.
import { PROVIDERS, type Provider, authorizeUrl } from '../_shared/providers.ts';
import { cors, json, randomToken, requireAdmin, serviceClient } from '../_shared/util.ts';

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'Method not allowed' }, 405);
  const db = serviceClient();
  if (!(await requireAdmin(req, db))) return json(req, { error: 'Admins only.' }, 401);

  const { provider } = await req.json().catch(() => ({}));
  if (!PROVIDERS.includes(provider)) return json(req, { error: 'Unknown provider.' }, 400);

  try {
    const state = randomToken();
    const url = authorizeUrl(provider as Provider, state);
    const { error } = await db.from('social_oauth_states').insert({ state, provider });
    if (error) throw error;
    return json(req, { url });
  } catch (error) {
    return json(req, { error: (error as Error).message }, 400);
  }
});

// Rebuilds the hub on Vercel after the admin saves a live item. Admins only.
//   POST { site: 'hub' } → { ok, status: 'started' | 'queued' | 'off' }
// The hub prerenders each page's HTML and its sitemap at build time, so a new or changed item reaches search engines
// only after a build. The build is started through a Vercel Deploy Hook kept in the secret HUB_DEPLOY_HOOK.
// At most one build a minute: a save during the cooldown waits for its end and starts one build for everything
// saved meanwhile. site_deploys keeps the times; claiming a build is a conditional update, so two calls never both start one.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { env, json, cors, requireAdmin, serviceClient } from '../_shared/util.ts';

const COOLDOWN_MS = 60_000;
const HOOKS: Record<string, string> = { hub: 'HUB_DEPLOY_HOOK', website: 'WEBSITE_DEPLOY_HOOK' };

type Row = { site: string; requested_at: string | null; triggered_at: string | null };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function read(db: SupabaseClient, site: string): Promise<Row> {
  const { data, error } = await db.from('site_deploys').select('site, requested_at, triggered_at').eq('site', site).maybeSingle();
  if (error) throw error;
  return (data as Row) ?? { site, requested_at: null, triggered_at: null };
}

/** Starts a build if nobody else has since `seen` was read. */
async function claimAndTrigger(db: SupabaseClient, site: string, hook: string, seen: string | null): Promise<boolean> {
  const now = new Date().toISOString();
  let claim = db.from('site_deploys').update({ triggered_at: now }).eq('site', site);
  claim = seen ? claim.eq('triggered_at', seen) : claim.is('triggered_at', null);
  const { data, error } = await claim.select('site');
  if (error) throw error;
  if (!data?.length) return false;
  let lastError: string | null = null;
  try {
    const res = await fetch(hook, { method: 'POST', signal: AbortSignal.timeout(15_000) });
    if (!res.ok) lastError = `Vercel answered ${res.status}: ${(await res.text()).slice(0, 300)}`;
  } catch (e) {
    lastError = `Vercel could not be reached: ${(e as Error).message}`;
  }
  await db.from('site_deploys').update({ last_error: lastError }).eq('site', site);
  if (lastError) throw new Error(lastError);
  return true;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { ok: false, error: 'Use POST.' }, 405);
  const db = serviceClient();
  if (!(await requireAdmin(req, db))) return json(req, { ok: false, error: 'Admins only.' }, 401);

  let site = 'hub';
  try { site = String((await req.json())?.site || 'hub'); } catch { /* default */ }
  if (!HOOKS[site]) return json(req, { ok: false, error: 'Unknown site.' }, 400);
  const hook = env(HOOKS[site]);
  if (!/^https:\/\/api\.vercel\.com\//.test(hook)) return json(req, { ok: true, status: 'off', note: `Set the secret ${HOOKS[site]} to the site's Vercel Deploy Hook URL.` });

  try {
    const requested = new Date().toISOString();
    await db.from('site_deploys').upsert({ site, requested_at: requested }, { onConflict: 'site' });
    const row = await read(db, site);
    const since = row.triggered_at ? Date.now() - Date.parse(row.triggered_at) : Infinity;

    if (since >= COOLDOWN_MS) {
      if (await claimAndTrigger(db, site, hook, row.triggered_at)) return json(req, { ok: true, status: 'started' });
      return json(req, { ok: true, status: 'started' }); // another call started it a moment ago: it includes this save
    }

    // In the cooldown: wait for its end, then start one build if nothing has started since.
    const wait = COOLDOWN_MS - since + 500;
    const later = (async () => {
      await sleep(wait);
      const now = await read(db, site);
      if (now.triggered_at !== row.triggered_at) return; // a newer build already covers this save
      await claimAndTrigger(db, site, hook, row.triggered_at);
    })().catch(e => console.error('site-deploy (queued):', (e as Error).message));
    // @ts-ignore EdgeRuntime exists on Supabase Edge Functions
    if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(later);
    return json(req, { ok: true, status: 'queued', starts_in: Math.ceil(wait / 1000) });
  } catch (e) {
    return json(req, { ok: false, error: (e as Error).message }, 502);
  }
});

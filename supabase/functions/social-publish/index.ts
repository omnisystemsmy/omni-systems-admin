// Publishes due posts. Called by pg_cron every minute (header x-cron-secret) and by the admin
// for "Post now" / "Retry" (admin JWT, body { post_id }). Body { task: 'refresh' } refreshes tokens.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { PUBLISHERS, REMOVERS, type Ctx } from '../_shared/publishers.ts';
import { type Token, refresh } from '../_shared/providers.ts';
import { PlatformError, cors, env, json, requireAdmin, serviceClient } from '../_shared/util.ts';

const RETRY_DELAYS = [60, 300, 900];  // seconds; after three temporary failures the target fails
const MAX_POLLS = 90;                  // about half an hour of waiting for a platform to process media
const REFRESHABLE = ['youtube', 'tiktok', 'threads', 'linkedin', 'linkedin_org'];
const PLATFORM_LABEL: Record<string, string> = {
  facebook: 'Facebook', instagram: 'Instagram', threads: 'Threads', linkedin: 'LinkedIn',
  linkedin_org: 'LinkedIn Page', youtube: 'YouTube', tiktok: 'TikTok',
};

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const later = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString();

function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const one = <T>(value: T | T[] | null | undefined): T | null => (Array.isArray(value) ? value[0] ?? null : value ?? null);

// Keep the account's expiry and token in step after a refresh.
async function saveToken(db: SupabaseClient, accountId: string, token: Token) {
  await db.from('social_tokens').update({ ...token, updated_at: new Date().toISOString() }).eq('account_id', accountId);
  await db.from('social_accounts').update({
    status: 'connected', status_detail: null,
    token_expires_at: token.refresh_token ? token.refresh_expires_at || null : token.expires_at || null,
  }).eq('id', accountId);
}

async function markExpired(db: SupabaseClient, accountId: string, detail: string) {
  await db.from('social_accounts').update({ status: 'expired', status_detail: detail.slice(0, 500) }).eq('id', accountId);
}

// ---------------------------------------------------------------------------
async function processTarget(db: SupabaseClient, target: any) {
  const finish = (fields: Record<string, unknown>) => db.from('social_post_targets').update({ locked_until: null, ...fields }).eq('id', target.id);
  const fail = (message: string) => finish({ status: 'failed', error: message.slice(0, 1000) });

  if (!target.account_id) return fail('The account was disconnected before this was posted.');
  const [{ data: post }, { data: account }] = await Promise.all([
    db.from('social_posts').select('body, media').eq('id', target.post_id).single(),
    db.from('social_accounts').select('*, social_tokens(*)').eq('id', target.account_id).single(),
  ]);
  const tokenRow = one<any>(account?.social_tokens);
  if (!post || !account || !tokenRow) return fail('The account is not connected. Connect it again under Social → Accounts.');

  const label = PLATFORM_LABEL[account.platform] || account.platform;
  let token: Token = tokenRow;
  try {
    // Refresh shortly before expiry (Google tokens last an hour, TikTok a day).
    if (REFRESHABLE.includes(account.platform) && token.expires_at && new Date(token.expires_at).getTime() < Date.now() + 5 * 60 * 1000) {
      const fresh = await refresh(account.platform, token);
      if (fresh) { token = fresh; await saveToken(db, account.id, fresh); }
    }
    if (token.expires_at && new Date(token.expires_at).getTime() < Date.now()) {
      throw new PlatformError(`The ${label} sign-in expired.`, { auth: true });
    }

    const state = { ...(target.state || {}) };
    const ctx: Ctx = {
      account: { external_id: account.external_id, name: account.name, handle: account.handle, profile_url: account.profile_url, meta: account.meta || {} },
      token: token.access_token,
      body: (target.body ?? post.body ?? '').trim(),
      media: Array.isArray(post.media) ? post.media : [],
      options: target.options || {},
      state,
      save: async () => { await db.from('social_post_targets').update({ state }).eq('id', target.id); },
    };
    const publish = PUBLISHERS[account.platform];
    if (!publish) return fail(`Posting to ${label} is not supported.`);

    const step = await publish(ctx);
    if (step.done) {
      return finish({
        status: 'published', state, error: null, external_id: step.external_id, external_url: step.external_url || null,
        published_at: new Date().toISOString(), next_attempt_at: null,
      });
    }
    state.polls = (state.polls || 0) + 1;
    if (state.polls > MAX_POLLS) return fail(`${label} took too long to process the media. Try again later.`);
    return finish({ status: 'pending', state, error: null, next_attempt_at: later(step.wait) });
  } catch (error) {
    const err = error as PlatformError;
    const message = err?.message || String(error);
    console.error('social-publish', account.platform, target.id, message);
    if (err.auth) {
      await markExpired(db, account.id, message);
      return fail(`${message} Reconnect ${label} under Social → Accounts, then retry.`);
    }
    if (err.retry && target.attempts < RETRY_DELAYS.length) {
      return finish({ status: 'pending', attempts: target.attempts + 1, error: message, next_attempt_at: later(RETRY_DELAYS[target.attempts]) });
    }
    return fail(message);
  }
}

// When is the next waiting target of a due post ready? (null = nothing waiting)
async function nextWaiting(db: SupabaseClient, onlyPost: string | null): Promise<number | null> {
  let query = db.from('social_post_targets')
    .select('next_attempt_at, social_posts!inner(status, scheduled_at)')
    .eq('status', 'pending')
    .eq('social_posts.status', 'scheduled')
    .lte('social_posts.scheduled_at', new Date().toISOString())
    .not('next_attempt_at', 'is', null)
    .order('next_attempt_at', { ascending: true })
    .limit(1);
  if (onlyPost) query = query.eq('post_id', onlyPost);
  const { data } = await query;
  return data?.[0] ? new Date(data[0].next_attempt_at).getTime() : null;
}

// ---------------------------------------------------------------------------
async function refreshAll(db: SupabaseClient) {
  const { data: accounts } = await db.from('social_accounts').select('id, platform, social_tokens(*)').in('platform', REFRESHABLE);
  const results: Record<string, string> = {};
  for (const account of accounts || []) {
    const token = one<any>(account.social_tokens);
    if (!token) continue;
    // Refresh anything that ends within 10 days (YouTube tokens: always, which also checks the grant still works).
    const soon = !token.expires_at || new Date(token.expires_at).getTime() < Date.now() + 10 * 86400 * 1000;
    if (!soon) continue;
    try {
      const fresh = await refresh(account.platform, token);
      if (fresh) { await saveToken(db, account.id, fresh); results[account.id] = 'refreshed'; }
    } catch (error) {
      const message = (error as Error).message;
      if ((error as PlatformError).auth || /invalid_grant|expired|revoked/i.test(message)) await markExpired(db, account.id, message);
      results[account.id] = message;
    }
  }
  return results;
}

// ---------------------------------------------------------------------------
// Delete a post's live copies where the platform allows it. The admin deletes the row afterwards.
async function removeLive(db: SupabaseClient, postId: string) {
  const { data: targets } = await db.from('social_post_targets')
    .select('id, platform, external_id, external_url, state, account:social_accounts(id, platform, social_tokens(*))')
    .eq('post_id', postId).eq('status', 'published');
  const removed: string[] = [];
  const failed: { id: string; platform: string; error: string }[] = [];
  const manual: { id: string; platform: string; url: string | null }[] = [];
  for (const target of targets || []) {
    const remove = REMOVERS[target.platform];
    const account = one<any>(target.account);
    let token: Token | null = one<any>(account?.social_tokens);
    if (!remove || !target.external_id) { manual.push({ id: target.id, platform: target.platform, url: target.external_url }); continue; }
    if (!token) { failed.push({ id: target.id, platform: target.platform, error: 'The account is not connected any more.' }); continue; }
    try {
      if (REFRESHABLE.includes(target.platform) && token.expires_at && new Date(token.expires_at).getTime() < Date.now() + 5 * 60 * 1000) {
        const fresh = await refresh(target.platform, token);
        if (fresh) { token = fresh; await saveToken(db, account.id, fresh); }
      }
      await remove({ token: token.access_token, external_id: target.external_id, state: target.state || {} });
      removed.push(target.id);
    } catch (error) {
      let message = (error as Error).message;
      if (target.platform === 'threads' && /permission|scope|OAuth/i.test(message)) message += ' Add threads_delete to the Threads use case in Meta, then reconnect Threads.';
      failed.push({ id: target.id, platform: target.platform, error: message.slice(0, 500) });
    }
  }
  return { removed, failed, manual };
}

// ---------------------------------------------------------------------------
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'Method not allowed' }, 405);
  const db = serviceClient();
  const fromCron = sameSecret(req.headers.get('x-cron-secret') || '', env('SOCIAL_CRON_SECRET'));
  if (!fromCron && !(await requireAdmin(req, db))) return json(req, { error: 'Not allowed.' }, 401);

  const body = await req.json().catch(() => ({}));
  if (body.task === 'refresh') return json(req, { refreshed: await refreshAll(db) });
  if (body.task === 'delete') {
    if (fromCron || typeof body.post_id !== 'string') return json(req, { error: 'Not allowed.' }, 400);
    return json(req, await removeLive(db, body.post_id));
  }

  const onlyPost = !fromCron && typeof body.post_id === 'string' ? body.post_id : null;
  // Stop taking new work well inside the free plan's 150 s limit (one upload can take a while).
  const stopAt = Date.now() + (fromCron ? 55_000 : 70_000);
  let handled = 0;
  while (Date.now() < stopAt) {
    const { data: claimed, error } = await db.rpc('social_claim_targets', { max_rows: 1, only_post: onlyPost });
    if (error) return json(req, { error: error.message }, 500);
    if (claimed?.length) {
      for (const target of claimed) { await processTarget(db, target); handled++; }
      continue;
    }
    const next = await nextWaiting(db, onlyPost);
    if (!next || next > stopAt) break;
    await sleep(Math.max(1000, next - Date.now()));
  }
  return json(req, { handled });
});

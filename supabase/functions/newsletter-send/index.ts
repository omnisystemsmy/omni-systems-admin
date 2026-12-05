// Sends a newsletter issue (newsletter_issues) to confirmed subscribers. Admins only (Blog → Newsletter in the admin).
//   POST { action: 'preview', issue_id }        → { html } of the email as a reader gets it
//   POST { action: 'test', issue_id }           → emails the issue to the signed-in admin's own address
//   POST { action: 'send', issue_id, retry? }   → sends the next chunk; the admin calls again while `remaining` > 0
// Each address gets its own unsubscribe link. Every send is recorded in newsletter_deliveries, so an address is never
// emailed the same issue twice, and an interrupted send carries on where it stopped. `retry` re-sends the failed ones.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { json, cors, requireAdmin, serviceClient } from '../_shared/util.ts';
import { EmailError, sendBatch, sendOne, type Lang } from '../_shared/email.ts';
import { loadItems, mailFor, type Issue, type Subscriber } from './render.ts';

const BATCH = 100; // Resend batch limit
const CHUNK = 500; // addresses per call, so one call stays well inside the function time limit
const PAUSE_MS = 600; // Resend allows about 2 requests a second

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function campaignOf(db: SupabaseClient, issue: Issue) {
  if (issue.post_id) {
    const { data } = await db.from('blog_posts').select('slug, lang').eq('id', issue.post_id).maybeSingle();
    if (data) return data.lang === 'ms' ? `ms/${data.slug}` : data.slug;
  }
  return `issue-${issue.id.slice(0, 8)}`;
}

async function audience(db: SupabaseClient, issue: Issue): Promise<Subscriber[]> {
  const all: Subscriber[] = [];
  for (let from = 0; ; from += 1000) {
    let query = db.from('newsletter_subscribers').select('id, email, lang, token').eq('status', 'subscribed').order('created_at').range(from, from + 999);
    if (issue.audience !== 'all') query = query.eq('lang', issue.audience);
    const { data, error } = await query;
    if (error) throw error;
    all.push(...(data as Subscriber[]));
    if (!data || data.length < 1000) return all;
  }
}

async function delivered(db: SupabaseClient, issueId: string) {
  const ids = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('newsletter_deliveries').select('subscriber_id').eq('issue_id', issueId).range(from, from + 999);
    if (error) throw error;
    for (const row of data ?? []) ids.add(row.subscriber_id);
    if (!data || data.length < 1000) return ids;
  }
}

async function counts(db: SupabaseClient, issueId: string) {
  const count = async (status: string) => (await db.from('newsletter_deliveries').select('subscriber_id', { count: 'exact', head: true }).eq('issue_id', issueId).eq('status', status)).count ?? 0;
  return { sent: await count('sent'), failed: await count('failed') };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { ok: false, error: 'Use POST.' }, 405);
  const db = serviceClient();
  const adminId = await requireAdmin(req, db);
  if (!adminId) return json(req, { ok: false, error: 'Admins only.' }, 401);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json(req, { ok: false, error: 'Invalid request.' }, 400); }
  const { data: issue } = await db.from('newsletter_issues').select('id, subject, preheader, body, audience, status, post_id').eq('id', String(body.issue_id || '')).maybeSingle();
  if (!issue) return json(req, { ok: false, error: 'This newsletter was not found.' }, 404);
  if (!issue.subject.trim() || !issue.body.trim()) return json(req, { ok: false, error: 'Add a subject and some text first.' }, 400);

  const items = await loadItems(db, issue.body);
  const campaign = await campaignOf(db, issue);
  const lang: Lang = issue.audience === 'ms' ? 'ms' : 'en';
  const action = String(body.action || '');

  try {
    if (action === 'preview') {
      const sample = { id: '', email: '', lang, token: '00000000-0000-4000-8000-000000000000' };
      return json(req, { ok: true, html: mailFor(issue, sample, items, campaign).html });
    }

    if (action === 'test') {
      const { data: user } = await db.auth.admin.getUserById(adminId);
      const email = user?.user?.email;
      if (!email) return json(req, { ok: false, error: 'Your account has no email address.' }, 400);
      // A test uses a placeholder token: its unsubscribe link does nothing.
      await sendOne(mailFor(issue, { id: '', email, lang, token: '00000000-0000-4000-8000-000000000000' }, items, campaign, '[Test] '));
      return json(req, { ok: true, to: email });
    }

    if (action !== 'send') return json(req, { ok: false, error: 'Unknown action.' }, 400);
    if (issue.status === 'sent' && !body.retry) return json(req, { ok: true, done: true, remaining: 0, ...(await counts(db, issue.id)) });
    if (body.retry) await db.from('newsletter_deliveries').delete().eq('issue_id', issue.id).eq('status', 'failed');

    const everyone = await audience(db, issue);
    const done = await delivered(db, issue.id);
    const todo = everyone.filter(sub => !done.has(sub.id));
    if (!everyone.length) return json(req, { ok: false, error: 'Nobody in this audience has confirmed yet.' }, 400);
    await db.from('newsletter_issues').update({ status: 'sending', recipients: everyone.length, last_error: null }).eq('id', issue.id);

    let stopped = '';
    const chunk = todo.slice(0, CHUNK);
    for (let i = 0; i < chunk.length; i += BATCH) {
      const group = chunk.slice(i, i + BATCH);
      let rows: { issue_id: string; subscriber_id: string; status: string; provider_id: string | null; error: string | null }[];
      try {
        const ids = await sendBatch(group.map(sub => mailFor(issue, sub, items, campaign)));
        rows = group.map((sub, n) => ({ issue_id: issue.id, subscriber_id: sub.id, status: 'sent', provider_id: ids[n], error: null as string | null }));
      } catch (error) {
        const message = (error as Error).message.slice(0, 500);
        // A bad key or sender stops everything; a rate limit or outage stops this round and can carry on later.
        if (error instanceof EmailError && (error.fatal || error.status === 429 || error.status >= 500)) { stopped = message; break; }
        rows = group.map(sub => ({ issue_id: issue.id, subscriber_id: sub.id, status: 'failed', provider_id: null as string | null, error: message as string | null }));
      }
      const { error } = await db.from('newsletter_deliveries').upsert(rows, { onConflict: 'issue_id,subscriber_id' });
      if (error) console.error(error);
      if (i + BATCH < chunk.length) await sleep(PAUSE_MS);
    }

    const totals = await counts(db, issue.id);
    const remaining = stopped ? todo.length : Math.max(0, todo.length - chunk.length);
    const finished = !stopped && remaining === 0;
    await db.from('newsletter_issues').update({
      sent_count: totals.sent, failed_count: totals.failed, last_error: stopped || null,
      ...(finished ? { status: 'sent', sent_at: new Date().toISOString() } : stopped ? { status: totals.sent ? 'sending' : 'draft' } : {}),
    }).eq('id', issue.id);
    if (stopped) return json(req, { ok: false, error: `Sending stopped: ${stopped}`, ...totals, remaining }, 502);
    return json(req, { ok: true, done: finished, remaining, recipients: everyone.length, ...totals });
  } catch (error) {
    console.error(error);
    const message = error instanceof EmailError ? error.message : 'Something went wrong. Check the function logs.';
    return json(req, { ok: false, error: message }, 502);
  }
});

// Newsletter sign-up with double opt-in. Called by the website's /api/newsletter (server to server; verify_jwt off).
//   POST { action: 'subscribe', email, lang, source }  → saves the address as pending and emails a confirmation link
//   POST { action: 'confirm', token }                   → pending → subscribed
//   POST { action: 'unsubscribe', token }               → unsubscribed
// The answer to subscribe is the same whether or not the address is already on the list, so nobody can test addresses.
// Secrets (Dashboard → Edge Functions → Secrets): RESEND_API_KEY, NEWSLETTER_FROM (e.g. "Omni Systems <newsletter@omnisystems.my>").
import { serviceClient } from '../_shared/util.ts';
import { EmailError, esc, layout, links, sendOne, type Lang } from '../_shared/email.ts';

const RESEND_COOLDOWN_MS = 5 * 60 * 1000; // one confirmation email per address per 5 minutes
const HOURLY_CAP = 100; // confirmation emails per hour, for the whole site
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const COPY = {
  en: {
    subject: 'Confirm your subscription',
    preview: 'One click and you will get new guides by email.',
    hello: 'Hi,',
    body: 'Thanks for signing up for new guides from Omni Systems: websites, apps and software for business, in plain words. Please confirm that this is your address.',
    button: 'Confirm subscription',
    ignore: 'If you did not sign up, ignore this email and you will not hear from us.',
  },
  ms: {
    subject: 'Sahkan langganan anda',
    preview: 'Satu klik dan anda akan terima panduan baharu melalui emel.',
    hello: 'Hai,',
    body: 'Terima kasih kerana melanggan panduan baharu daripada Omni Systems: laman web, aplikasi dan perisian untuk perniagaan, dalam bahasa yang mudah. Sila sahkan bahawa ini alamat emel anda.',
    button: 'Sahkan langganan',
    ignore: 'Jika anda tidak mendaftar, abaikan emel ini dan anda tidak akan menerima apa-apa daripada kami.',
  },
};

async function sendConfirmation(to: string, lang: Lang, token: string) {
  const t = COPY[lang];
  const { confirm, unsubscribe } = links(token, lang);
  const inner = `<tr><td style="padding:16px 32px 0;font-size:15px;line-height:1.65;color:#27272a"><p style="margin:0 0 12px">${esc(t.hello)}</p><p style="margin:0">${esc(t.body)}</p></td></tr>
<tr><td style="padding:24px 32px"><a href="${confirm}" style="display:inline-block;padding:13px 22px;border-radius:999px;background:#0a0a0a;color:#ffffff;font-weight:600;font-size:15px;text-decoration:none">${esc(t.button)}</a></td></tr>
<tr><td style="padding:0 32px 28px;font-size:13px;line-height:1.6;color:#71717a">${esc(t.ignore)}</td></tr>`;
  const html = layout({ lang, preview: t.preview, inner, unsubscribe, why: false });
  const text = `${t.hello}\n\n${t.body}\n\n${t.button}: ${confirm}\n\n${t.ignore}\n\n${unsubscribe}`;
  await sendOne({ to, subject: t.subject, html, text, unsubscribe });
}

Deno.serve(async req => {
  if (req.method !== 'POST') return reply({ ok: false, error: 'method' }, 405);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply({ ok: false, error: 'invalid' }, 400); }
  const db = serviceClient();
  const action = String(body.action || '');

  if (action === 'confirm' || action === 'unsubscribe') {
    const token = String(body.token || '');
    if (!UUID.test(token)) return reply({ ok: false, error: 'invalid' }, 400);
    const now = new Date().toISOString();
    const query = action === 'confirm'
      ? db.from('newsletter_subscribers').update({ status: 'subscribed', confirmed_at: now, unsubscribed_at: null }).eq('token', token).in('status', ['pending', 'subscribed'])
      : db.from('newsletter_subscribers').update({ status: 'unsubscribed', unsubscribed_at: now }).eq('token', token);
    const { data, error } = await query.select('status, lang').maybeSingle();
    if (error) { console.error(error); return reply({ ok: false, error: 'server' }, 500); }
    return data ? reply({ ok: true, status: data.status, lang: data.lang }) : reply({ ok: false, error: 'not_found' }, 404);
  }

  if (action !== 'subscribe') return reply({ ok: false, error: 'invalid' }, 400);
  const email = String(body.email || '').trim().toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) return reply({ ok: false, error: 'email' }, 400);
  const lang: Lang = body.lang === 'ms' ? 'ms' : 'en';
  const source = typeof body.source === 'string' ? body.source.slice(0, 300) : null;

  const since = new Date(Date.now() - 3600e3).toISOString();
  const { count } = await db.from('newsletter_subscribers').select('id', { count: 'exact', head: true }).gte('confirm_sent_at', since);
  if ((count ?? 0) >= HOURLY_CAP) return reply({ ok: false, error: 'busy' }, 429);

  const { data: existing, error: readError } = await db.from('newsletter_subscribers').select('id, status, token, lang, confirm_sent_at').eq('email', email).maybeSingle();
  if (readError) { console.error(readError); return reply({ ok: false, error: 'server' }, 500); }
  if (existing?.status === 'subscribed') return reply({ ok: true });
  if (existing?.confirm_sent_at && Date.now() - new Date(existing.confirm_sent_at).getTime() < RESEND_COOLDOWN_MS) return reply({ ok: true });

  const row = existing
    ? (await db.from('newsletter_subscribers').update({ status: 'pending', lang, source, unsubscribed_at: null }).eq('id', existing.id).select('id, token').single()).data
    : (await db.from('newsletter_subscribers').insert({ email, lang, source }).select('id, token').single()).data;
  if (!row) return reply({ ok: false, error: 'server' }, 500);

  try {
    await sendConfirmation(email, lang, row.token);
  } catch (error) {
    // A bad key or sender is a setup problem (shown in the logs); the reader just sees "try again later".
    console.error(error instanceof EmailError && error.fatal ? `Email setup problem: ${error.message}` : error);
    return reply({ ok: false, error: 'email_failed' }, 502);
  }
  await db.from('newsletter_subscribers').update({ confirm_sent_at: new Date().toISOString() }).eq('id', row.id);
  return reply({ ok: true });
});

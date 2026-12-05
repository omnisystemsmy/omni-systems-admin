// Email helpers shared by the newsletter functions: the site's email layout and Resend calls.
// Secrets (Dashboard → Edge Functions → Secrets): RESEND_API_KEY, NEWSLETTER_FROM (e.g. "Yusuf Aiman <hello@yusufaiman.me>").
import { env } from './util.ts';

export type Lang = 'en' | 'ms';
export const SITE = env('PORTFOLIO_URL', 'https://www.yusufaiman.me').replace(/\/+$/, '');
export const HUB = env('HUB_URL', 'https://hub.yusufaiman.me').replace(/\/+$/, '');

export const esc = (text: string) => text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** Links in every email for one subscriber token. */
export function links(token: string, lang: Lang) {
  const q = `token=${token}${lang === 'ms' ? '&lang=ms' : ''}`;
  return { confirm: `${SITE}/newsletter/confirm?${q}`, unsubscribe: `${SITE}/newsletter/unsubscribe?${q}` };
}

const FOOT = {
  en: { why: 'You get this because you subscribed to new guides on yusufaiman.me.', unsubscribe: 'Unsubscribe' },
  ms: { why: 'Anda terima emel ini kerana melanggan panduan baharu di yusufaiman.me.', unsubscribe: 'Berhenti langganan' },
};

/** The site's email frame: white card, black top bar, the content, then the footer with the unsubscribe link. */
export function layout({ lang, preview, inner, unsubscribe, why = true }: { lang: Lang; preview: string; inner: string; unsubscribe: string; why?: boolean }) {
  const f = FOOT[lang];
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;background:#f4f4f5;font-family:Inter,Arial,sans-serif;color:#0a0a0a">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preview)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#ffffff;border:1px solid #e4e4e7;border-radius:14px;overflow:hidden">
<tr><td style="height:6px;background:#0a0a0a"></td></tr>
<tr><td style="padding:28px 32px 4px;font:500 11px/1.2 'JetBrains Mono',Consolas,monospace;letter-spacing:.14em;text-transform:uppercase;color:#71717a">Yusuf Aiman · Newsletter</td></tr>
${inner}
<tr><td style="padding:16px 32px;border-top:1px solid #e4e4e7;font-size:12px;line-height:1.6;color:#a1a1aa">${why ? `${esc(f.why)}<br>` : ''}<a href="${SITE}/blog" style="color:#71717a">yusufaiman.me</a> · <a href="${unsubscribe}" style="color:#71717a">${esc(f.unsubscribe)}</a></td></tr>
</table></td></tr></table></body></html>`;
}

export type Mail = { to: string; subject: string; html: string; text: string; unsubscribe: string };

function credentials() {
  const key = env('RESEND_API_KEY');
  const from = env('NEWSLETTER_FROM');
  if (!key || !from) throw new EmailError('Missing Edge Function secret RESEND_API_KEY or NEWSLETTER_FROM.', true);
  return { key, from };
}

/** `fatal` means every following email would fail too (bad key, unverified sender): stop sending. */
export class EmailError extends Error {
  fatal: boolean;
  status: number;
  constructor(message: string, fatal = false, status = 0) { super(message); this.fatal = fatal; this.status = status; }
}

const payload = (from: string, mail: Mail) => ({
  from, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text,
  headers: { 'List-Unsubscribe': `<${mail.unsubscribe}>` },
});

async function resend(path: string, body: unknown): Promise<any> {
  const { key } = credentials();
  const res = await fetch(`https://api.resend.com${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    let message = text.slice(0, 300);
    try { message = JSON.parse(text).message || message; } catch { /* keep the raw text */ }
    throw new EmailError(`Resend ${res.status}: ${message}`, res.status === 401 || res.status === 403, res.status);
  }
  try { return JSON.parse(text); } catch { return null; }
}

export async function sendOne(mail: Mail): Promise<string | null> {
  const { from } = credentials();
  const data = await resend('/emails', payload(from, mail));
  return data?.id ?? null;
}

/** Up to 100 emails in one call. Returns the Resend ids in the same order. */
export async function sendBatch(mails: Mail[]): Promise<(string | null)[]> {
  const { from } = credentials();
  const data = await resend('/emails/batch', mails.map(mail => payload(from, mail)));
  const ids = Array.isArray(data?.data) ? data.data : [];
  return mails.map((_, i) => ids[i]?.id ?? null);
}

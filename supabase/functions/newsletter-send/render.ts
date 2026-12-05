// Turns a newsletter issue (Markdown) into the email a subscriber gets. Used by newsletter-send/index.ts.
import { Marked, type Tokens, type TokenizerAndRendererExtension } from 'npm:marked@15';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { HUB, SITE, esc, layout, links, type Lang, type Mail } from '../_shared/email.ts';
import { parseEmbed, youtubeThumb } from '../_shared/embeds.ts';

export type Issue = { id: string; subject: string; preheader: string; body: string; audience: 'en' | 'ms' | 'all'; status: string; post_id: string | null };
export type Subscriber = { id: string; email: string; lang: Lang; token: string };
export type Item = { title: string; kind: string; text: string; url: string; cta: string; image: string | null };

const DIVISION_SLUG: Record<string, string> = { web: 'website-development', 'web-applications': 'web-applications', desktop: 'desktop-software', mobile: 'mobile-applications' };
const TABLES: Record<string, string> = { resource: 'products', course: 'courses', app: 'apps', service: 'services' };
const CALLOUT: Record<Lang, Record<string, string>> = { en: { tip: 'Tip', note: 'Note', warning: 'Warning' }, ms: { tip: 'Tip', note: 'Nota', warning: 'Amaran' } };
const s = (v: unknown) => (typeof v === 'string' ? v : '');

function shape(type: string, row: Record<string, unknown>): Item {
  const slug = s(row.slug);
  if (type === 'course') return { title: s(row.title), kind: `${s(row.level)} course`.trim(), text: s(row.description), url: `${HUB}/courses/${slug}`, cta: 'View course', image: s(row.cover_url) || null };
  if (type === 'app') return { title: s(row.name), kind: s(row.category) || 'App', text: s(row.description), url: `${HUB}/apps/${slug}`, cta: 'See the app', image: s(row.logo_url) || null };
  if (type === 'service') return { title: s(row.name), kind: 'Service', text: s(row.short_description) || s(row.overview), url: `${HUB}/services/${DIVISION_SLUG[s(row.division)] || s(row.division) || 'website-development'}/${slug}`, cta: 'Get a quote', image: s(row.cover_url) || null };
  const free = !(Number(row.price) > 0) && Boolean(row.file_url);
  return { title: s(row.title), kind: s(row.type) || 'Resource', text: s(row.description), url: `${HUB}/resources/${slug}`, cta: free ? 'Download free' : 'Get it', image: s(row.cover_url) || null };
}

const parseAttrs = (raw = '') => Object.fromEntries([...raw.matchAll(/(\w+)="([^"]*)"/g)].map(m => [m[1], m[2]]));

/** Hub items used in the body, keyed "type:slug" (published only). */
export async function loadItems(db: SupabaseClient, body: string) {
  const wanted = [...body.matchAll(/:::product\s+\{([^}]*)\}/g)].map(m => parseAttrs(m[1])).filter(a => TABLES[a.type] && a.slug);
  const items = new Map<string, Item>();
  for (const type of new Set(wanted.map(a => a.type))) {
    const slugs = wanted.filter(a => a.type === type).map(a => a.slug);
    const { data } = await db.from(TABLES[type]).select('*').in('slug', slugs).eq('status', 'published');
    for (const row of data ?? []) items.set(`${type}:${row.slug}`, shape(type, row));
  }
  return items;
}

// Email clients ignore stylesheets, so every tag gets its style inline.
const STYLE: Record<string, string> = {
  p: 'margin:0 0 16px;font-size:16px;line-height:1.65;color:#27272a',
  h2: 'margin:28px 0 10px;font-size:21px;line-height:1.3;font-weight:700;color:#0a0a0a;letter-spacing:-.01em',
  h3: 'margin:22px 0 8px;font-size:17px;line-height:1.35;font-weight:700;color:#0a0a0a',
  h4: 'margin:18px 0 6px;font-size:15px;line-height:1.4;font-weight:700;color:#0a0a0a',
  ul: 'margin:0 0 16px;padding-left:22px;font-size:16px;line-height:1.65;color:#27272a',
  ol: 'margin:0 0 16px;padding-left:22px;font-size:16px;line-height:1.65;color:#27272a',
  li: 'margin:0 0 6px',
  blockquote: 'margin:0 0 16px;padding:4px 0 4px 16px;border-left:3px solid #0a0a0a;color:#3f3f46',
  a: 'color:#0a0a0a;text-decoration:underline',
  img: 'display:block;max-width:100%;height:auto;border-radius:10px;margin:0 0 16px',
  code: 'font-family:Consolas,monospace;font-size:14px;background:#f4f4f5;padding:2px 5px;border-radius:4px',
  pre: 'margin:0 0 16px;padding:14px;background:#f4f4f5;border-radius:8px;overflow:auto;font-size:13px;line-height:1.5',
  hr: 'border:0;border-top:1px solid #e4e4e7;margin:24px 0',
};
const inline = (html: string) => html.replace(/<(p|h2|h3|h4|ul|ol|li|blockquote|a|img|code|pre|hr)(\s[^>]*)?>/g, (m, tag: string, attrs = '') => (/\sstyle=/.test(attrs) ? m : `<${tag}${attrs} style="${STYLE[tag]}">`));

function render(issue: Issue, lang: Lang, items: Map<string, Item>, campaign: string) {
  const tag = (url: string) => {
    if (!/^https:\/\/(www\.)?(hub\.)?yusufaiman\.me/.test(url)) return url;
    const u = new URL(url);
    u.searchParams.set('utm_source', 'newsletter');
    u.searchParams.set('utm_medium', 'email');
    u.searchParams.set('utm_campaign', campaign);
    return u.toString();
  };
  const product: TokenizerAndRendererExtension = {
    name: 'product', level: 'block',
    start: src => src.match(/^ {0,3}:::product\b/m)?.index,
    tokenizer(src) {
      const match = /^ {0,3}:::product(?:\s+\{([^}]*)\})?\s*:::(?:\n|$)/.exec(src);
      if (match) return { type: 'product', raw: match[0], attrs: parseAttrs(match[1]) };
    },
    renderer(token) {
      const item = items.get(`${token.attrs.type}:${token.attrs.slug}`);
      if (!item) return '';
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;border:1px solid #e4e4e7;border-radius:12px"><tr><td style="padding:18px 20px">
<div style="font:500 11px/1.2 Consolas,monospace;letter-spacing:.12em;text-transform:uppercase;color:#71717a">${esc(item.kind)}</div>
<div style="margin:6px 0 4px;font-size:17px;font-weight:700;color:#0a0a0a">${esc(item.title)}</div>
${item.text ? `<div style="font-size:14px;line-height:1.55;color:#52525b">${esc(item.text.slice(0, 220))}</div>` : ''}
<a href="${esc(tag(item.url))}" style="display:inline-block;margin-top:12px;padding:9px 16px;border-radius:999px;background:#0a0a0a;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none">${esc(item.cta)} →</a>
</td></tr></table>`;
    },
  };
  const callout: TokenizerAndRendererExtension = {
    name: 'callout', level: 'block',
    start: src => src.match(/^ {0,3}:::callout\b/m)?.index,
    tokenizer(src) {
      const match = /^ {0,3}:::callout(?:\s+\{([^}]*)\})?[ \t]*\n([\s\S]*?)\n {0,3}:::[ \t]*(?:\n|$)/.exec(src);
      if (!match) return;
      const token = { type: 'callout', raw: match[0], attrs: parseAttrs(match[1]), tokens: [] as Tokens.Generic[] };
      this.lexer.blockTokens(match[2], token.tokens);
      return token;
    },
    renderer(token) {
      const type = CALLOUT[lang][token.attrs.type] ? token.attrs.type : 'note';
      return `<div style="margin:0 0 18px;padding:14px 18px 2px;background:#f4f4f5;border-radius:10px"><div style="margin:0 0 6px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:#52525b">${CALLOUT[lang][type]}</div>${this.parser.parse(token.tokens ?? [])}</div>`;
    },
  };
  // Email cannot play videos or show posts: a YouTube video becomes its thumbnail with a play button, a post a link card.
  const embed: TokenizerAndRendererExtension = {
    name: 'embed', level: 'block',
    start: src => src.match(/^ {0,3}:::embed\b/m)?.index,
    tokenizer(src) {
      const match = /^ {0,3}:::embed(?:\s+\{([^}]*)\})?\s*:::(?:\n|$)/.exec(src);
      if (match) return { type: 'embed', raw: match[0], attrs: parseAttrs(match[1]) };
    },
    renderer(token) {
      const e = parseEmbed(token.attrs.url || '');
      if (!e) return '';
      const caption = token.attrs.caption || '';
      const href = esc(tag(e.url));
      const watch = lang === 'ms' ? 'Tonton di YouTube' : 'Watch on YouTube';
      const view = e.platform === 'link' ? (lang === 'ms' ? 'Buka pautan' : 'Open link') : lang === 'ms' ? `Lihat di ${e.label}` : `View on ${e.label}`;
      if (e.platform === 'youtube' && e.id) {
        return `<a href="${href}" style="display:block;margin:4px 0 6px;text-decoration:none"><img src="${youtubeThumb(e.id)}" alt="${esc(caption || watch)}" width="516" style="display:block;width:100%;max-width:516px;height:auto;border-radius:10px"></a>
<p style="margin:0 0 20px;font-size:14px;line-height:1.5;color:#52525b">${caption ? `${esc(caption)} · ` : ''}<a href="${href}" style="color:#0a0a0a;font-weight:600;text-decoration:underline">▶ ${watch}</a></p>`;
      }
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;border:1px solid #e4e4e7;border-radius:12px"><tr><td style="padding:16px 20px">
<div style="font:500 11px/1.2 Consolas,monospace;letter-spacing:.12em;text-transform:uppercase;color:#71717a">${esc(e.platform === 'link' ? 'Link' : e.label)}</div>
${caption ? `<div style="margin:6px 0 0;font-size:16px;font-weight:600;color:#0a0a0a">${esc(caption)}</div>` : ''}
<a href="${href}" style="display:inline-block;margin-top:12px;padding:9px 16px;border-radius:999px;background:#0a0a0a;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none">${esc(view)} →</a>
</td></tr></table>`;
    },
  };
  const marked = new Marked({ gfm: true, breaks: false, extensions: [product, callout, embed] });
  marked.use({
    walkTokens(token) { if (token.type === 'link') (token as Tokens.Link).href = tag((token as Tokens.Link).href); },
    renderer: { html: ({ text }) => esc(text) }, // raw HTML in the body is shown as text, as on the blog
  });
  const body = inline(marked.parse(issue.body || '') as string);
  return `<tr><td style="padding:14px 32px 0"><h1 style="margin:0 0 18px;font-size:26px;line-height:1.25;font-weight:700;letter-spacing:-.02em;color:#0a0a0a">${esc(issue.subject)}</h1>${body}</td></tr><tr><td style="height:12px"></td></tr>`;
}

function toText(html: string) {
  return html.replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g, (_m, href: string, inner: string) => (inner.replace(/<[^>]+>/g, '').trim() ? `${inner} (${href})` : '')).replace(/<(br|\/p|\/h\d|\/li|\/div|\/tr)>/g, '\n').replace(/<li[^>]*>/g, '• ')
    .replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\n{3,}/g, '\n\n').trim();
}

export function mailFor(issue: Issue, sub: Subscriber, items: Map<string, Item>, campaign: string, subjectPrefix = ''): Mail {
  const { unsubscribe } = links(sub.token, sub.lang);
  const inner = render(issue, sub.lang, items, campaign);
  return {
    to: sub.email, subject: `${subjectPrefix}${issue.subject}`, unsubscribe,
    html: layout({ lang: sub.lang, preview: issue.preheader || issue.subject, inner, unsubscribe }),
    text: `${toText(inner)}\n\n—\n${SITE}/blog\n${unsubscribe}`,
  };
}


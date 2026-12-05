// On-page SEO for the website's items (services, categories, products, portfolio, About page, team), scored 0–100 like
// articles (blog/seo.js). The defaults mirror what omnisystems.my does when a field is empty (each route's generateMetadata).
import { plainText, countWords, outline, slugify } from './blog/seo';

export const ITEM_TITLE_RANGE = [30, 65];
export const ITEM_DESC_RANGE = [120, 160];
export const FAQ_MAX = 12;

const norm = text => String(text || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

const clip = (text, max = 160) => {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 80 ? cut.lastIndexOf(' ') : cut.length).replace(/[,.;:\s]+$/, '')}…`;
};

// omnisystems.my (the Omni Systems website). Every page there has a generated share image, so `image` is always set.
const OMNI = { site: 'Omni Systems', host: 'omnisystems.my', suffix: ' | Omni Systems', internal: ['omnisystems.my'], content: true, wordsGoal: 200, image: () => true };
const rmText = n => `RM${Number(n || 0).toLocaleString('en-MY')}`;

/** What each kind of item shows in Google when its SEO fields are empty, and where its page is. */
export const SEO_KINDS = {
  // The Omni Systems website (Website group). Defaults mirror the site's generateMetadata in each app/ route.
  'web-categories': {
    ...OMNI, path: f => `/services/${f.slug}`, intro: f => f.summary,
    title: f => `${f.name} Services in Malaysia`,
    description: f => `${f.summary || ''} Scoped and priced in writing. Omni Systems, Puchong, Selangor.`.trim(),
    keywordHint: 'e.g. web development malaysia',
  },
  'web-services': {
    ...OMNI, path: f => `/services/${f.division || 'web'}/${f.slug}`, intro: f => f.scope,
    title: f => (String(f.name || '').length <= 34 ? `${f.name} in Malaysia` : f.name),
    description: f => `${f.name} from ${rmText(f.price_from)}, quoted in writing. ${f.scope || ''}`.trim(),
    keywordHint: 'e.g. company website malaysia',
  },
  'web-products': {
    ...OMNI, path: f => `/products/${f.slug}`, intro: f => f.positioning,
    title: f => `${f.name}: ${f.kind}`,
    description: f => `${f.positioning || ''} Part of the Omni Systems product ecosystem.`.trim(),
    keywordHint: 'e.g. inventory system malaysia',
  },
  'web-projects': {
    ...OMNI, path: f => `/portfolio/${f.slug}`, intro: f => f.summary,
    title: f => (f.client ? `${f.name} for ${f.client}` : f.name),
    description: f => String(f.summary || '').slice(0, 160),
    keywordHint: 'e.g. booking system for clinics',
  },
  // Only the hero row of web_about carries the About page's SEO (AdminApp shows the cards for it alone).
  'web-about': {
    ...OMNI, path: () => '/about', intro: f => f.body,
    title: () => 'About Omni Systems Technology',
    description: () => 'A Selangor software studio built on structure, not short-term solutions. We design systems that help businesses operate with clarity, continuity and stability.',
    keywordHint: 'e.g. software company selangor',
  },
  'web-team': {
    ...OMNI, path: f => `/team/${f.slug}`, intro: f => f.bio,
    title: f => `${f.name}, ${f.role}`,
    description: f => `${f.name}, ${f.role} at Omni Systems Technology. ${f.bio || ''}`.trim(),
    keywordHint: 'e.g. backend developer malaysia',
  },
};

export const fullTitle = (kind, form) => {
  const t = (form.seo_title || '').trim() || kind.title(form) || '';
  return kind.suffix && !t.includes('|') ? `${t}${kind.suffix}` : t;
};
export const metaDescription = (kind, form) => clip((form.seo_description || '').trim() || kind.description(form));

export const cleanFaqs = list => (Array.isArray(list) ? list : [])
  .map(f => ({ q: String(f?.q || '').trim(), a: String(f?.a || '').trim() }))
  .filter(f => f.q && f.a)
  .slice(0, FAQ_MAX);

function firstParagraph(markdown) {
  for (const block of String(markdown || '').split(/\n\s*\n/)) {
    const t = block.trim();
    if (t && !/^(#|:::|```|!\[|>|[-*] |\d+\. )/.test(t)) return plainText(t);
  }
  return '';
}

/** { score, checks: [{ group, id, status: 'good'|'ok'|'bad', label, tip }], words } */
export function analyseItem(kindKey, form, ctx) {
  const kind = SEO_KINDS[kindKey];
  const checks = [];
  const add = (group, id, status, label, tip = '') => checks.push({ group, id, status, label, tip });
  const md = kind.content ? form.content || '' : '';
  const title = fullTitle(kind, form);
  const desc = metaDescription(kind, form);
  const keyword = norm(form.focus_keyword).trim();
  const words = countWords(md);
  const heads = outline(md);
  const intro = `${kind.intro ? kind.intro(form) || '' : form.description || form.short_description || ''} ${firstParagraph(md)}`;
  const faqs = cleanFaqs(form.faqs);
  const images = [...md.matchAll(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g)];
  const links = [...md.matchAll(/(?<!!)\[[^\]]*\]\(([^)\s]+)[^)]*\)/g)].map(m => m[1]);
  // A product, service or project card (:::product) is a link to another page of the site too.
  const cards = [...md.matchAll(/^ {0,3}:::product/gm)].length;
  const internal = [...links.filter(url => url.startsWith('/') || kind.internal.some(host => url.includes(host))), ...Array(cards).fill('card')];

  if (form.noindex) add('Search engines', 'noindex', 'bad', 'Hidden from search engines', 'Turn off “Hide from search engines” so Google can list this page.');

  // Keyword
  if (!keyword) add('Keyword', 'kw', 'bad', 'Set a focus keyword', `The phrase people type into Google that this page answers, ${kind.keywordHint}.`);
  else {
    const inTitle = norm(title).includes(keyword);
    add('Keyword', 'kw-title', inTitle ? 'good' : 'bad', inTitle ? 'Keyword is in the SEO title' : 'Put the keyword in the SEO title', 'Near the start works best.');
    const kwSlug = slugify(keyword);
    const inSlug = (form.slug || '').includes(kwSlug) || kwSlug.split('-').filter(w => w.length > 2).every(w => (form.slug || '').includes(w));
    if (kindKey !== 'web-about') add('Keyword', 'kw-slug', inSlug ? 'good' : 'ok', inSlug ? 'Keyword is in the URL' : 'Put the keyword in the URL (slug)', 'Change the slug before you share the link: an old link stops working.');
    const inDesc = norm(desc).includes(keyword);
    add('Keyword', 'kw-desc', inDesc ? 'good' : 'ok', inDesc ? 'Keyword is in the meta description' : 'Use the keyword in the meta description');
    const inIntro = norm(intro).includes(keyword);
    add('Keyword', 'kw-intro', inIntro ? 'good' : 'ok', inIntro ? 'Keyword is in the opening text' : 'Use the keyword in the description or first paragraph');
    if (kind.content) {
      const inHead = heads.some(h => norm(h.text).includes(keyword)) || faqs.some(f => norm(f.q).includes(keyword));
      add('Keyword', 'kw-head', inHead ? 'good' : 'ok', inHead ? 'Keyword is in a heading or question' : 'Use the keyword in a heading (H2) or an FAQ question');
    }
  }

  // Search result
  const tl = [...title].length;
  add('Search result', 'title', tl >= ITEM_TITLE_RANGE[0] && tl <= ITEM_TITLE_RANGE[1] ? 'good' : tl ? 'ok' : 'bad', `Title in Google: ${tl} characters`, `Aim for ${ITEM_TITLE_RANGE[0]}–${ITEM_TITLE_RANGE[1]} so Google shows it whole.`);
  const own = [...(form.seo_description || '').trim()].length;
  const dl = [...desc].length;
  add('Search result', 'desc', own && dl >= ITEM_DESC_RANGE[0] ? 'good' : dl >= ITEM_DESC_RANGE[0] ? 'ok' : 'bad',
    own ? `Meta description: ${dl} characters` : `Meta description made from the description (${dl} characters)`,
    own ? `Aim for ${ITEM_DESC_RANGE[0]}–${ITEM_DESC_RANGE[1]}.` : 'Write your own: a promise of what the reader gets, with the keyword.');

  // Content
  if (kind.content) {
    const goal = kind.wordsGoal || 300;
    add('Content', 'words', words >= goal ? 'good' : words >= goal * 0.4 ? 'ok' : 'bad', `About section: ${words.toLocaleString('en-MY')} words`,
      `Pages that rank explain who it is for, what is inside and why it helps. Aim for ${goal}+ words.`);
    add('Content', 'h2', heads.some(h => h.level === 2) ? 'good' : words ? 'ok' : 'bad', heads.some(h => h.level === 2) ? 'Has section headings' : 'Add section headings (H2)', 'e.g. “What you will learn”, “Who it is for”.');
  }
  add('Content', 'faq', faqs.length >= 3 ? 'good' : faqs.length ? 'ok' : 'bad', `${faqs.length} FAQ question${faqs.length === 1 ? '' : 's'}`, 'Answer 3–6 questions buyers ask. Google can show them under your result.');

  // Media and links
  const image = kind.image(form);
  add('Media & links', 'image', image ? 'good' : 'bad', image ? 'Has an image for search and shares' : 'Add an image', 'Used in Google Images and when the link is shared.');
  if (kind.content) {
    const noAlt = images.filter(m => !m[1].trim()).length;
    if (noAlt) add('Media & links', 'alts', 'bad', `${noAlt} image${noAlt === 1 ? '' : 's'} without alt text`, 'Click the image in the editor to describe it.');
    add('Media & links', 'internal', internal.length ? 'good' : 'ok', `${internal.length} link${internal.length === 1 ? '' : 's'} to your other pages`, 'Link a related service, product or project, or add a card: type “/” then “Product, service or project”.');
  }

  const value = { good: 1, ok: 0.5, bad: 0 };
  const score = Math.round((checks.reduce((sum, c) => sum + value[c.status], 0) / checks.length) * 100);
  return { score, checks, words };
}

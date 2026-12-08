// On-page SEO checks for an article, scored 0–100. Advice, not rules: a post can be published at any score.
export const TITLE_RANGE = [30, 60];
export const DESC_RANGE = [120, 160];

const norm = text => String(text || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
export const slugify = text => norm(text).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

/** Markdown → plain text (no code, blocks, links or markup). */
export function plainText(markdown) {
  return String(markdown || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^:::product[^\n]*$/gm, ' ')
    .replace(/^:::\w*.*$/gm, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~|]+/g, ' ')
    // List bullets and rules, not the hyphen inside a word ("offline-first" stays one word, as a keyword has it).
    .replace(/(^|\s)-+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const countWords = markdown => (plainText(markdown).match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
export const readingMinutes = words => Math.max(1, Math.round(words / 225));

export function outline(markdown) {
  const out = [];
  let inCode = false;
  for (const line of String(markdown || '').split('\n')) {
    if (line.startsWith('```')) inCode = !inCode;
    const m = !inCode && line.match(/^(#{2,3})\s+(.+?)\s*#*$/);
    if (m) out.push({ level: m[1].length, text: m[2].replace(/[*_`]/g, '') });
  }
  return out;
}

function firstParagraph(markdown) {
  for (const block of String(markdown || '').split(/\n\s*\n/)) {
    const t = block.trim();
    if (t && !/^(#|:::|```|!\[|>|[-*] |\d+\. )/.test(t)) return plainText(t);
  }
  return '';
}

const occurrences = (text, phrase) => {
  if (!phrase) return 0;
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return (norm(text).match(new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, 'gu')) || []).length;
};

/**
 * post: { title, seo_title, seo_description, excerpt, slug, focus_keyword, content, cover_url, cover_alt, products }
 * Returns { score, checks: [{ id, group, status: 'good'|'ok'|'bad', label, tip }] }.
 */
export function analyse(post, internalHosts = ['omnisystems.my']) {
  const checks = [];
  const add = (group, id, status, label, tip = '') => checks.push({ group, id, status, label, tip });
  const md = post.content || '';
  const title = (post.seo_title || post.title || '').trim();
  const desc = (post.seo_description || post.excerpt || '').trim();
  const keyword = norm(post.focus_keyword || '').trim();
  const words = countWords(md);
  const heads = outline(md);
  const h2 = heads.filter(h => h.level === 2);
  const intro = firstParagraph(md);
  const images = [...md.matchAll(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g)];
  const links = [...md.matchAll(/(?<!!)\[[^\]]*\]\(([^)\s]+)[^)]*\)/g)].map(m => m[1]);
  const internal = links.filter(url => url.startsWith('/') || internalHosts.some(host => url.includes(host)));
  const external = links.filter(url => /^https?:/.test(url) && !internal.includes(url));
  const productBlocks = (md.match(/^:::product\b/gm) || []).length + (post.products?.length || 0);

  // Keyword
  if (!keyword) add('Keyword', 'kw', 'bad', 'Set a focus keyword', 'The search phrase this article should rank for, e.g. “business website cost malaysia”.');
  else {
    const inTitle = norm(title).includes(keyword);
    add('Keyword', 'kw-title', inTitle ? 'good' : 'bad', inTitle ? 'Keyword is in the SEO title' : 'Put the keyword in the SEO title', 'Near the start works best.');
    const kwSlug = slugify(keyword);
    const inSlug = (post.slug || '').includes(kwSlug) || kwSlug.split('-').filter(w => w.length > 2).every(w => (post.slug || '').includes(w));
    add('Keyword', 'kw-slug', inSlug ? 'good' : 'ok', inSlug ? 'Keyword is in the URL' : 'Put the keyword in the URL (slug)');
    const inDesc = norm(desc).includes(keyword);
    add('Keyword', 'kw-desc', inDesc ? 'good' : 'ok', inDesc ? 'Keyword is in the meta description' : 'Use the keyword in the meta description');
    const inIntro = norm(intro).includes(keyword);
    add('Keyword', 'kw-intro', inIntro ? 'good' : 'ok', inIntro ? 'Keyword is in the first paragraph' : 'Use the keyword in the first paragraph');
    const inHead = heads.some(h => norm(h.text).includes(keyword));
    add('Keyword', 'kw-head', inHead ? 'good' : 'ok', inHead ? 'Keyword is in a subheading' : 'Use the keyword (or a variation) in an H2');
    const density = words ? (occurrences(plainText(md), keyword) * keyword.split(/\s+/).length * 100) / words : 0;
    add('Keyword', 'kw-density', density >= 0.4 && density <= 2.5 ? 'good' : density > 2.5 ? 'bad' : 'ok',
      `Keyword density ${density.toFixed(1)}%`, density > 2.5 ? 'Too often: it reads as keyword stuffing. Use synonyms.' : density < 0.4 ? 'Mention it a few more times, naturally.' : 'Natural use.');
  }

  // Search appearance
  const tl = [...title].length;
  add('Search result', 'title', tl >= TITLE_RANGE[0] && tl <= TITLE_RANGE[1] ? 'good' : tl ? 'ok' : 'bad', `SEO title: ${tl} characters`, `Aim for ${TITLE_RANGE[0]}–${TITLE_RANGE[1]} so Google shows it whole.`);
  const dl = [...desc].length;
  add('Search result', 'desc', dl >= DESC_RANGE[0] && dl <= DESC_RANGE[1] ? 'good' : dl ? 'ok' : 'bad', `Meta description: ${dl} characters`, `Aim for ${DESC_RANGE[0]}–${DESC_RANGE[1]}: a promise of what the reader gets.`);
  const sl = (post.slug || '').split('-').filter(Boolean).length;
  add('Search result', 'slug', post.slug && sl <= 6 ? 'good' : 'ok', post.slug ? `URL has ${sl} words` : 'Add a URL slug', 'Short, readable URLs (3–6 words) rank and share better.');

  // Content
  add('Content', 'words', words >= 1000 ? 'good' : words >= 500 ? 'ok' : 'bad', `${words.toLocaleString('en-MY')} words`, words >= 1000 ? 'Long enough to cover the topic in depth.' : 'Articles that rank usually have 1,000+ words that answer the question fully.');
  add('Content', 'h2', h2.length >= 2 ? 'good' : h2.length ? 'ok' : 'bad', `${h2.length} section heading${h2.length === 1 ? '' : 's'} (H2)`, 'Break the article into clear sections; Google uses them for jump links.');
  add('Content', 'intro', intro.length >= 80 ? 'good' : 'ok', intro ? 'Opens with an introduction' : 'Start with a short introduction', 'Say who it is for and what they will learn in the first 2–3 sentences.');
  const faq = heads.some(h => /faq|frequently asked|questions|soalan/i.test(h.text));
  add('Content', 'faq', faq ? 'good' : 'ok', faq ? 'Has an FAQ section' : 'Add an FAQ section', 'An H2 “FAQ” (or “Soalan Lazim”) with each question as an H3 becomes FAQ rich results.');

  // Media and links
  add('Media & links', 'cover', post.cover_url ? (post.cover_alt ? 'good' : 'ok') : 'bad', post.cover_url ? (post.cover_alt ? 'Cover image with alt text' : 'Add alt text to the cover') : 'Add a cover image', 'Shown in search, social shares and the blog list.');
  const noAlt = images.filter(m => !m[1].trim()).length;
  add('Media & links', 'alts', noAlt ? 'bad' : 'good', noAlt ? `${noAlt} image${noAlt === 1 ? '' : 's'} without alt text` : images.length ? 'All images have alt text' : 'No images in the body', images.length ? '' : 'An image or diagram every few sections keeps readers going.');
  add('Media & links', 'internal', internal.length >= 2 ? 'good' : internal.length ? 'ok' : 'bad', `${internal.length} internal link${internal.length === 1 ? '' : 's'}`, 'Link to your other articles, projects and hub pages.');
  add('Media & links', 'external', external.length ? 'good' : 'ok', `${external.length} external link${external.length === 1 ? '' : 's'}`, 'Cite a trusted source or two.');

  // Selling
  add('Sales', 'products', productBlocks ? 'good' : 'bad', productBlocks ? `${productBlocks} product card${productBlocks === 1 ? '' : 's'}` : 'No product in the article', 'Add a product card (type /product) where it helps the reader, and pick products under Sell.');

  const value = { good: 1, ok: 0.5, bad: 0 };
  const score = Math.round((checks.reduce((sum, c) => sum + value[c.status], 0) / checks.length) * 100);
  return { score, checks, words, outline: heads };
}

export const scoreLabel = score => (score >= 80 ? 'Great' : score >= 60 ? 'Good' : score >= 40 ? 'Fair' : 'Needs work');

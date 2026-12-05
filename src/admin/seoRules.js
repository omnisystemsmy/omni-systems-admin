// On-page SEO for hub items (resources, courses, apps, services) and portfolio projects, scored 0–100 like articles
// (blog/seo.js). The defaults mirror what the sites do when a field is empty: the hub (src/data/seo.js,
// scripts/prerender.mjs) and the portfolio (app/projects/[slug]/page.tsx).
import { plainText, countWords, outline, slugify } from './blog/seo';

export const ITEM_TITLE_RANGE = [30, 65];
export const ITEM_DESC_RANGE = [120, 160];
export const FAQ_MAX = 12;

const norm = text => String(text || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

// A short description is topped up with one line about what the item is (same as the hub's src/data/seo.js).
const topUp = (text, extra) => {
  const clean = String(text || '').trim();
  return clean.length < 110 ? `${clean.replace(/\.?$/, '.')} ${extra}`.trim() : clean;
};
const clip = (text, max = 160) => {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 80 ? cut.lastIndexOf(' ') : cut.length).replace(/[,.;:\s]+$/, '')}…`;
};

const HUB = { site: 'Yusuf Aiman Hub', host: 'hub.yusufaiman.me', suffix: ' | Yusuf Aiman Hub', internal: ['yusufaiman.me'] };
const PORTFOLIO = { site: 'Yusuf Aiman', host: 'yusufaiman.me', suffix: '', internal: ['yusufaiman.me'] };

/** What each kind of item shows in Google when its SEO fields are empty, and where its page is. */
export const SEO_KINDS = {
  resources: {
    ...HUB, content: true, image: f => f.cover_url, path: f => `/resources/${f.slug}`,
    title: f => f.title,
    description: f => topUp(f.description, `${f.type || 'Resource'} by Yusuf Aiman on ${f.category || 'technology'}, made easy to understand.`),
    keywordHint: 'e.g. cybersecurity cheat sheet',
  },
  courses: {
    ...HUB, content: true, image: f => f.cover_url, path: f => `/courses/${f.slug}`,
    title: f => f.title,
    description: f => topUp(f.description, `A ${String(f.level || 'practical').toLowerCase()} technology course by Yusuf Aiman.`),
    keywordHint: 'e.g. python course for beginners',
  },
  apps: {
    ...HUB, content: true, image: f => f.logo_url, path: f => `/apps/${f.slug}`,
    title: f => f.name,
    description: f => topUp(f.description, `${f.category ? `A ${f.category.toLowerCase()} app` : 'An app'} by Yusuf Aiman and Omni Systems Technology.`),
    keywordHint: 'e.g. invoice generator app',
  },
  services: {
    ...HUB, content: true, image: f => f.cover_url, path: (f, ctx) => `/services/${ctx?.divisions?.find(d => d.id === f.division)?.slug || f.division || 'web'}/${f.slug}`,
    title: f => `${f.name} in Malaysia`,
    description: f => (f.short_description && f.overview ? `${f.short_description} ${f.overview}` : f.short_description || f.overview || ''),
    keywordHint: 'e.g. website development malaysia',
  },
  projects: {
    ...PORTFOLIO, content: false, image: f => f.cover_url, path: f => `/projects/${f.slug}`,
    title: f => `${f.name} — Project by Yusuf Aiman`,
    description: f => f.description || f.summary || '',
    keywordHint: 'e.g. clinic booking system',
  },
  // app/experience/[slug] and app/achievements/[slug] in the portfolio (components/work/WorkEntry.tsx).
  experiences: {
    ...PORTFOLIO, content: true, wordsGoal: 200, image: f => f.logo_url, path: f => `/experience/${f.slug}`,
    title: f => `${f.title}${f.organisation ? ` at ${f.organisation}` : ''} | Yusuf Aiman`,
    description: f => portfolioTopUp(f.description, `Yusuf Aiman's role as ${f.title}${f.organisation ? ` at ${f.organisation}` : ''}${f.period ? `, ${f.period}` : ''}.`),
    keywordHint: 'e.g. software developer cyberjaya',
  },
  achievements: {
    ...PORTFOLIO, content: true, wordsGoal: 200, image: f => f.cover_url, path: f => `/achievements/${f.slug}`,
    title: f => `${f.title}${f.year ? ` (${f.year})` : ''} | Yusuf Aiman`,
    description: f => portfolioTopUp(f.description, `${f.category || 'An'} achievement by Yusuf Aiman${f.organisation ? `, ${f.organisation}` : ''}${f.year ? `, ${f.year}` : ''}.`),
    keywordHint: 'e.g. dean\'s list mmu',
  },
  // The portfolio's main pages (admin Page SEO screen, table page_seo). The text written here is extra: the page
  // already has its own, so a shorter text is enough. Every page has the site's share image.
  pages: {
    ...PORTFOLIO, content: true, wordsGoal: 150, image: () => true, path: f => f.path,
    title: f => PAGE_DEFAULTS[f.path]?.title || '',
    description: f => PAGE_DEFAULTS[f.path]?.description || '',
    keywordHint: 'e.g. full-stack developer malaysia',
  },
};

// Same as the portfolio's entryDescription (components/work/WorkEntry.tsx): add the line only if it still fits.
function portfolioTopUp(text, extra) {
  const clean = String(text || '').trim();
  const longer = `${clean.replace(/\.?$/, '.')} ${extra}`.trim();
  return clean.length < 120 && longer.length <= 160 ? longer : clean;
}

/** The portfolio's main pages and the title and description in its code (used when the admin leaves them empty). */
export const PAGE_DEFAULTS = {
  '/': { key: 'home', label: 'Home', title: 'Yusuf Aiman | Full-Stack Developer & Software Engineer', description: 'Yusuf Aiman is a full-stack developer and software engineer in Cyberjaya, Malaysia. Explore his web apps, mobile projects, business systems and experience.' },
  '/about': { key: 'about', label: 'About', title: 'About Yusuf Aiman | Developer, Founder & Entrepreneur', description: "Learn about Yusuf Aiman's journey through technology, entrepreneurship, education, leadership, and software development." },
  '/projects': { key: 'projects', label: 'Projects', title: 'Software Development Projects | Yusuf Aiman', description: 'Explore software projects by Yusuf Aiman, including full-stack web applications, mobile apps, business systems, and digital platforms.' },
  '/experience': { key: 'experience', label: 'Experience', title: 'Experience | Yusuf Aiman — Software Developer', description: "Explore Yusuf Aiman's professional experience in software development, digital marketing, entrepreneurship, and organisational leadership." },
  '/skills': { key: 'skills', label: 'Skills', title: 'Technical Skills & Technologies | Yusuf Aiman', description: "Discover Yusuf Aiman's technical skills in Next.js, React, TypeScript, Flutter, Supabase, Laravel, and modern software development." },
  '/achievements': { key: 'achievements', label: 'Achievements', title: 'Achievements & Leadership | Yusuf Aiman', description: "Explore Yusuf Aiman's academic achievements, entrepreneurial milestones, leadership experience, and community involvement." },
  '/resume': { key: 'resume', label: 'Resume', title: 'Resume | Yusuf Aiman — Full-Stack Developer', description: "View Yusuf Aiman's professional resume: experience, projects, education, skills and achievements." },
  '/contact': { key: 'contact', label: 'Contact', title: 'Contact Yusuf Aiman | Developer in Malaysia', description: 'Contact Yusuf Aiman for software development opportunities, technical collaborations, professional discussions, and digital projects.' },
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
  const intro = `${form.description || form.short_description || ''} ${firstParagraph(md)}`;
  const faqs = cleanFaqs(form.faqs);
  const images = [...md.matchAll(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g)];
  const links = [...md.matchAll(/(?<!!)\[[^\]]*\]\(([^)\s]+)[^)]*\)/g)].map(m => m[1]);
  const internal = links.filter(url => url.startsWith('/') || kind.internal.some(host => url.includes(host)));

  if (form.noindex) add('Search engines', 'noindex', 'bad', 'Hidden from search engines', 'Turn off “Hide from search engines” so Google can list this page.');

  // Keyword
  if (!keyword) add('Keyword', 'kw', 'bad', 'Set a focus keyword', `The phrase people type into Google that this page answers, ${kind.keywordHint}.`);
  else {
    const inTitle = norm(title).includes(keyword);
    add('Keyword', 'kw-title', inTitle ? 'good' : 'bad', inTitle ? 'Keyword is in the SEO title' : 'Put the keyword in the SEO title', 'Near the start works best.');
    const kwSlug = slugify(keyword);
    const inSlug = (form.slug || '').includes(kwSlug) || kwSlug.split('-').filter(w => w.length > 2).every(w => (form.slug || '').includes(w));
    if (kindKey !== 'pages') add('Keyword', 'kw-slug', inSlug ? 'good' : 'ok', inSlug ? 'Keyword is in the URL' : 'Put the keyword in the URL (slug)', 'Change the slug before you share the link: an old link stops working.');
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
    add('Content', 'words', words >= goal ? 'good' : words >= goal * 0.4 ? 'ok' : 'bad', `${kindKey === 'pages' ? 'Page text' : 'About section'}: ${words.toLocaleString('en-MY')} words`,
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
    add('Media & links', 'internal', internal.length ? 'good' : 'ok', `${internal.length} link${internal.length === 1 ? '' : 's'} to your other pages`, 'Link a related article, course or service, or add a product card (type /product).');
  }

  const value = { good: 1, ok: 0.5, bad: 0 };
  const score = Math.round((checks.reduce((sum, c) => sum + value[c.status], 0) / checks.length) * 100);
  return { score, checks, words };
}

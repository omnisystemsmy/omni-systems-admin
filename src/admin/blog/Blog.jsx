// Blog: articles for omnisystems.my/blog (English) and /ms/blog (Malay). /blog lists them, /blog/new and /blog/<id>
// open the editor. Writing happens in RichEditor (Markdown underneath); the side panel scores SEO, holds settings and
// the products and services the article points to. Stats.jsx shows how articles perform (views to enquiries, blog_stats).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { BLOG_URL } from '../../lib/sites';
import { Icon } from '../../ui/shared';
import { ConfirmDialog, Switch, TagInput, toast, friendlyError, uploadFile, fmtDate } from '../controls';
import WhenPicker, { toLocalInput } from '../social/WhenPicker';
import RichEditor from './RichEditor';
import ProductPicker from './ProductPicker';
import { loadCatalog, findItem, PRODUCT_TYPES } from './catalog';
import { analyse, scoreLabel, slugify, readingMinutes, TITLE_RANGE, DESC_RANGE } from './seo';
import { ScoreBadge, ScoreSummary, Counter, SerpPreview, SeoChecks } from '../SeoUi';
import { BlogPerformance, RowMetrics, StatsPanel, metricsOf, useBlogStats } from './Stats';
import { FilterChips, FilterMenu, SEO_BANDS, SortMenu, byDate, byNum, byText, seoBand, useListFilters, useSessionState, yesNo } from '../filters';
import './blog.css';

const MISSING = ['PGRST205', '42P01'];

// English articles live at /blog, Malay ones at /ms/blog. A Malay edition points at its English original with translation_of.
export const LANGS = {
  en: { label: 'English', short: 'EN', path: '/blog', other: 'ms', defaultCategory: 'Guides',
    categories: ['Guides', 'Web Development', 'Mobile Apps', 'Business', 'Tutorials', 'Case Studies', 'Productivity'] },
  ms: { label: 'Bahasa Melayu', short: 'BM', path: '/ms/blog', other: 'en', defaultCategory: 'Panduan',
    categories: ['Panduan', 'Pembangunan Web', 'Aplikasi Mudah Alih', 'Perniagaan', 'Tutorial', 'Kajian Kes', 'Produktiviti'] },
};
const langOf = post => (post?.lang === 'ms' ? 'ms' : 'en');
const postUrl = (slug, lang = 'en') => `${BLOG_URL}${LANGS[lang].path}/${slug}`;
const displayUrl = (slug, lang = 'en') => `${BLOG_URL.replace(/^https?:\/\/(www\.)?/, '')}${LANGS[lang].path.replace(/\//g, ' › ')} › ${slug || 'your-article'}`;
/** The same article in the other language, if there is one. */
export const findTranslation = (post, posts) => (post ? posts.find(p => p.lang !== post.lang && (p.translation_of === post.id || (post.translation_of && post.translation_of === p.id))) : null);

export function postState(post) {
  if (post.status !== 'published') return 'draft';
  return new Date(post.published_at) > new Date() ? 'scheduled' : 'published';
}
const STATE_LABEL = { draft: 'Draft', scheduled: 'Scheduled', published: 'Live' };
const fmtWhen = value => new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(value));

function usePosts() {
  const [data, setData] = useState({ loading: true, posts: [], missing: false, error: '' });
  const reload = useCallback(async () => {
    const { data: posts, error } = await supabase.from('blog_posts').select('*').order('updated_at', { ascending: false }).limit(1000);
    if (error) setData({ loading: false, posts: [], missing: MISSING.includes(error.code), error: friendlyError(error) });
    else setData({ loading: false, posts, missing: false, error: '' });
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return { ...data, reload };
}

export default function Blog({ view, Link, navigate, setLeaveGuard }) {
  const blog = usePosts();
  if (blog.loading) return <div className="adm-loading" aria-busy="true">Loading articles…</div>;
  if (blog.missing) return <div className="adm-empty"><h2>The blog is not set up yet.</h2><p>Push the migration <code>20261206000000_blog.sql</code>, then reload.</p></div>;
  if (blog.error) return <div className="adm-empty"><h2>Could not load articles.</h2><p>{blog.error}</p><button type="button" className="button button-secondary" onClick={blog.reload}>Try again</button></div>;
  if (view) {
    const post = view === 'new' ? null : blog.posts.find(p => p.id === view);
    if (view !== 'new' && !post) return <div className="adm-empty"><h2>This article was not found.</h2><Link to="/blog" className="button button-secondary">Back to articles</Link></div>;
    const newLang = new URLSearchParams(window.location.search).get('lang') === 'ms' ? 'ms' : 'en';
    return <Editor key={view} post={post} newLang={newLang} posts={blog.posts} reload={blog.reload} Link={Link} navigate={navigate} setLeaveGuard={setLeaveGuard} />;
  }
  return <List blog={blog} Link={Link} />;
}

/* ====================================================================== */
/* List                                                                    */
/* ====================================================================== */

const FILTERS = [['all', 'All'], ['published', 'Live'], ['scheduled', 'Scheduled'], ['draft', 'Drafts']];
const BLOG_SORTS = [
  { value: 'published-old', label: 'Publish date, earliest first', hint: 'default', icon: 'calendar', group: 'Date' },
  { value: 'published', label: 'Publish date, latest first', icon: 'calendar', group: 'Date' },
  { value: 'recent', label: 'Recently edited', icon: 'clock', group: 'Date' },
  { value: 'edited-old', label: 'Least recently edited', icon: 'clock', group: 'Date' },
  { value: 'created', label: 'Newest first', hint: 'created', icon: 'plus', group: 'Date' },
  { value: 'created-old', label: 'Oldest first', hint: 'created', icon: 'plus', group: 'Date' },
  { value: 'az', label: 'Title, A to Z', icon: 'arrow', group: 'Name' },
  { value: 'za', label: 'Title, Z to A', icon: 'arrow', group: 'Name' },
  { value: 'featured', label: 'Featured first', icon: 'star', group: 'Content' },
  { value: 'seo', label: 'SEO score, highest', icon: 'award', group: 'Content' },
  { value: 'seo-low', label: 'SEO score, lowest', icon: 'award', group: 'Content' },
  { value: 'words', label: 'Longest first', hint: 'words', icon: 'file', group: 'Content' },
  { value: 'words-low', label: 'Shortest first', hint: 'words', icon: 'file', group: 'Content' },
  { value: 'views', label: 'Most viewed', icon: 'eye', group: 'Performance' },
  { value: 'clicks', label: 'Most product clicks', icon: 'pointer', group: 'Performance' },
  { value: 'leads', label: 'Most leads', icon: 'mail', group: 'Performance' },
];
const pubAt = r => (r.state === 'draft' ? null : r.post.published_at);
const BLOG_SORT_BY = {
  recent: byDate(r => r.post.updated_at), 'edited-old': byDate(r => r.post.updated_at, 1),
  created: byDate(r => r.post.created_at), 'created-old': byDate(r => r.post.created_at, 1),
  // Drafts have no publish date yet: they go after every live and scheduled article.
  published: byDate(pubAt), 'published-old': byDate(pubAt, 1),
  az: byText(r => r.post.title), za: (a, b) => byText(r => r.post.title)(b, a),
  featured: (a, b) => Number(b.post.featured) - Number(a.post.featured) || byDate(r => r.post.updated_at)(a, b),
  seo: byNum(r => r.seo.score), 'seo-low': byNum(r => r.seo.score, 1),
  words: byNum(r => r.post.word_count), 'words-low': byNum(r => r.post.word_count, 1),
  views: byNum(r => r.m.views), clicks: byNum(r => r.m.clicks), leads: byNum(r => r.m.leads),
};

function List({ blog, Link }) {
  const asked = new URLSearchParams(window.location.search).get('lang');
  const [filter, setFilter] = useSessionState('blog:show', 'all');
  const [lang, setLang] = useSessionState('blog:lang', 'all', asked || undefined);
  const [query, setQuery] = useSessionState('blog:query', '');
  const [days, setDays] = useSessionState('blog:days', 30);
  const [view, setView] = useState(() => { try { return localStorage.getItem('adm-view:blog') === 'grid' ? 'grid' : 'list'; } catch { return 'list'; } });
  const chooseView = v => { setView(v); try { localStorage.setItem('adm-view:blog', v); } catch { /* storage blocked */ } };
  const perf = useBlogStats(days);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const defs = useMemo(() => {
    const cats = [...new Set(blog.posts.map(p => p.category).filter(Boolean))].sort();
    const tags = [...new Set(blog.posts.flatMap(p => p.tags || []))].sort((a, b) => a.localeCompare(b));
    return [
      { key: 'category', label: 'Category', icon: 'folder', type: 'options', get: r => r.post.category, options: cats.map(c => ({ value: c, label: c })) },
      { key: 'date', label: 'Date', icon: 'calendar', type: 'date', future: true, fields: [
        { value: 'updated', label: 'Edited', get: r => r.post.updated_at },
        { value: 'created', label: 'Created', get: r => r.post.created_at },
        { value: 'published', label: 'Publish date', get: r => (r.post.status === 'published' ? r.post.published_at : null) },
      ] },
      yesNo('featured', 'Featured', r => r.post.featured, ['Featured', 'Not featured'], 'star'),
      { key: 'seo', label: 'SEO score', icon: 'award', type: 'options', get: r => seoBand(r.seo.score), options: SEO_BANDS },
      { key: 'edition', label: 'Translation', icon: 'globe', type: 'options', get: r => (r.other ? 'has' : 'missing'), options: [{ value: 'has', label: 'Has the other language' }, { value: 'missing', label: 'Not translated yet' }] },
      yesNo('cover', 'Cover image', r => r.post.cover_url, ['Has a cover', 'No cover'], 'image'),
      yesNo('index', 'Google', r => !r.post.noindex, ['Shown to Google', 'Hidden (noindex)'], 'search'),
      yesNo('keyword', 'Focus keyword', r => r.post.focus_keyword, ['Set', 'Missing'], 'tag'),
      { key: 'words', label: 'Word count', icon: 'file', type: 'range', unit: 'words', step: 100, get: r => r.post.word_count },
      { key: 'tags', label: 'Tags', icon: 'tag', type: 'options', get: r => r.post.tags || [], options: tags.map(t => ({ value: t, label: t })) },
    ];
  }, [blog.posts]);
  const f = useListFilters(defs, { sortKey: 'adm-sort:blog-v2', sorts: BLOG_SORTS, defaultSort: 'published-old', persistKey: 'blog' });
  const sorts = BLOG_SORTS.map(s => (s.group === 'Performance' ? { ...s, hint: `${days} days` } : s));
  const inLang = useMemo(() => blog.posts.filter(p => lang === 'all' || langOf(p) === lang), [blog.posts, lang]);
  const base = useMemo(() => {
    const q = query.toLowerCase().trim();
    return inLang
      .map(post => ({ post, state: postState(post), seo: analyse(post), other: findTranslation(post, blog.posts), m: metricsOf(perf.stats, post.id) }))
      .filter(row => (filter === 'all' || row.state === filter) && (!q || `${row.post.title} ${row.post.category} ${row.post.tags.join(' ')} ${row.post.focus_keyword || ''}`.toLowerCase().includes(q)));
  }, [inLang, blog.posts, filter, query, perf.stats]);
  const rows = useMemo(() => [...f.apply(base)].sort(BLOG_SORT_BY[f.sort] || BLOG_SORT_BY['published-old']), [base, f.apply, f.sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const narrowed = f.count > 0 || filter !== 'all' || lang !== 'all' || query.trim();
  const resetAll = () => { f.clearAll(); setFilter('all'); setLang('all'); setQuery(''); };
  const counts = useMemo(() => Object.fromEntries(FILTERS.map(([key]) => [key, key === 'all' ? inLang.length : inLang.filter(p => postState(p) === key).length])), [inLang]);
  const langCounts = useMemo(() => ({ all: blog.posts.length, en: blog.posts.filter(p => langOf(p) === 'en').length, ms: blog.posts.filter(p => langOf(p) === 'ms').length }), [blog.posts]);

  async function remove() {
    setBusy(true);
    const { error } = await supabase.from('blog_posts').delete().eq('id', confirm.id);
    setBusy(false);
    if (error) { toast(friendlyError(error), 'error'); return; }
    toast('Article deleted.');
    setConfirm(null);
    blog.reload();
  }

  return <>
    <div className="adm-head">
      <div><p className="eyebrow">Blog</p><h1>Articles</h1></div>
      <div className="adm-head-actions">
        <a className="button button-secondary" href={`${BLOG_URL}${LANGS[lang === 'ms' ? 'ms' : 'en'].path}`} target="_blank" rel="noreferrer"><Icon name="external" /> View blog</a>
        <Link to={lang === 'ms' ? '/blog/new?lang=ms' : '/blog/new'} className="button button-primary"><Icon name="plus" /> New {lang === 'ms' ? 'Malay ' : ''}article</Link>
      </div>
    </div>
    {blog.posts.some(p => postState(p) === 'published') && <BlogPerformance state={perf} days={days} setDays={setDays} />}
    <div className="adm-toolbar bl-toolbar">
      <div className="adm-seg" role="radiogroup" aria-label="Language">
        {[['all', 'All'], ['en', 'English'], ['ms', 'Malay']].map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={lang === key} className={lang === key ? 'active' : ''} onClick={() => setLang(key)}>{label} <small>{langCounts[key]}</small></button>)}
      </div>
      <div className="adm-seg" role="radiogroup" aria-label="Show">
        {FILTERS.map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={filter === key} className={filter === key ? 'active' : ''} onClick={() => setFilter(key)}>{label} <small>{counts[key]}</small></button>)}
      </div>
      <label className="adm-search"><Icon name="search" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search articles" aria-label="Search articles" /></label>
      <div className="lf-tools">
        <FilterMenu f={f} rows={base} />
        <SortMenu f={{ ...f, sorts }} />
        <div className="adm-viewtoggle" role="group" aria-label="Layout">
          {[['list', 'list', 'List view'], ['grid', 'grid', 'Grid view']].map(([v, icon, label]) => <button key={v} type="button" aria-pressed={view === v} aria-label={label} title={label} onClick={() => chooseView(v)}><Icon name={icon} /></button>)}
        </div>
      </div>
    </div>
    <div className="adm-showing">
      <p aria-live="polite">Showing <b>{rows.length}</b> of {blog.posts.length} articles</p>
      <FilterChips f={f} />
    </div>
    {rows.length && view === 'grid' ? <ul className="adm-cards bl-cards">
      {rows.map(({ post, state, seo, other, m }) => <li className="adm-card-item" key={post.id}>
        <Link to={`/blog/${post.id}`} className={`adm-card-media bl-card-media${post.cover_url ? '' : ' is-empty'}`} tabIndex={-1} aria-hidden="true">
          {post.cover_url ? <img src={post.cover_url} alt="" loading="lazy" /> : <Icon name="file" />}
          <span className={`bl-lang is-${langOf(post)}`}>{LANGS[langOf(post)].short}</span>
        </Link>
        <div className="adm-card-body">
          <small className="adm-card-group">{post.category}{post.featured && <> · <Icon name="star" /> Featured</>}</small>
          <Link to={`/blog/${post.id}`} className="adm-card-title">{post.title || 'Untitled'}</Link>
          <small className="adm-card-meta">{state === 'draft' ? `Edited ${fmtDate(post.updated_at)}` : state === 'scheduled' ? `Goes live ${fmtWhen(post.published_at)}` : `Live since ${fmtDate(post.published_at)}`}</small>
          <small className="adm-card-meta">{post.word_count.toLocaleString('en-MY')} words{other ? ` · ${LANGS[langOf(other)].short} edition` : langOf(post) === 'en' ? ' · no Malay edition' : ''}{state === 'published' && perf.stats ? ` · ${m.views.toLocaleString('en-MY')} views` : ''}</small>
          <div className="adm-card-foot"><ScoreBadge score={seo.score} /><span className={`adm-pill bl-state is-${state}`}>{STATE_LABEL[state]}</span></div>
        </div>
        <div className="adm-row-actions">
          {state === 'published' && <a className="adm-icon-btn" href={postUrl(post.slug, langOf(post))} target="_blank" rel="noreferrer" title="Open on the site"><Icon name="external" /><span className="sr-only">Open on the site</span></a>}
          <button type="button" className="adm-icon-btn" title="Delete" onClick={() => setConfirm(post)}><Icon name="trash" /><span className="sr-only">Delete</span></button>
        </div>
      </li>)}
    </ul> : rows.length ? <div className="adm-list bl-list">
      {rows.map(({ post, state, seo, other, m }) => <div className="bl-row" key={post.id}>
        <Link to={`/blog/${post.id}`} className="adm-thumb bl-thumb" tabIndex={-1} aria-hidden="true">{post.cover_url ? <img src={post.cover_url} alt="" loading="lazy" /> : <Icon name="file" />}</Link>
        <div className="adm-row-title">
          <Link to={`/blog/${post.id}`}><span className={`bl-lang is-${langOf(post)}`} title={LANGS[langOf(post)].label}>{LANGS[langOf(post)].short}</span>{post.title || 'Untitled'}{post.featured && <span className="bl-featured" title="Featured"><Icon name="star" /></span>}</Link>
          <small>{post.category} · {post.word_count.toLocaleString('en-MY')} words · {state === 'draft' ? `edited ${fmtDate(post.updated_at)}` : state === 'scheduled' ? `goes live ${fmtWhen(post.published_at)}` : fmtDate(post.published_at)}
            {other ? <> · {LANGS[langOf(other)].short} edition {postState(other) === 'published' ? 'live' : postState(other)}</> : langOf(post) === 'en' ? <> · no Malay edition</> : null}</small>
        </div>
        {state === 'published' && perf.stats
          ? <Link to={`/blog/${post.id}?tab=stats`} className="bl-metrics-link" title="Open the article's stats"><RowMetrics m={m} live /></Link>
          : <RowMetrics live={false} />}
        <ScoreBadge score={seo.score} />
        <span className={`adm-pill bl-state is-${state}`}>{STATE_LABEL[state]}</span>
        <div className="adm-row-actions">
          {state === 'published' && <a className="adm-icon-btn" href={postUrl(post.slug, langOf(post))} target="_blank" rel="noreferrer" title="Open on the site"><Icon name="external" /><span className="sr-only">Open on the site</span></a>}
          <button type="button" className="adm-icon-btn" title="Delete" onClick={() => setConfirm(post)}><Icon name="trash" /><span className="sr-only">Delete</span></button>
        </div>
      </div>)}
    </div> : <div className="adm-empty">
      <h2>{blog.posts.length ? 'Nothing matches.' : 'No articles yet.'}</h2>
      {blog.posts.length && narrowed ? <><p>No article fits these filters. Try fewer filters or a different search.</p>
        <button type="button" className="button button-secondary" onClick={resetAll}>Clear all filters</button></>
        : <><p>Write guides that answer what your buyers search for, then point them to your ebooks, courses, apps and services.</p>
          <Link to="/blog/new" className="button button-primary"><Icon name="plus" /> Write the first article</Link></>}
    </div>}
    {confirm && <ConfirmDialog title="Delete this article?" text={`“${confirm.title}” will be removed from the blog. This cannot be undone.`} busy={busy} onConfirm={remove} onCancel={() => setConfirm(null)} />}
  </>;
}

/* ====================================================================== */
/* Editor                                                                  */
/* ====================================================================== */

const EMPTY = {
  lang: 'en', translation_of: null, title: '', slug: '', excerpt: '', content: '', cover_url: '', cover_alt: '', category: 'Guides', tags: [],
  seo_title: '', seo_description: '', focus_keyword: '', products: [], featured: false, noindex: false, status: 'draft', published_at: null,
};

function fromRow(row, lang = 'en') {
  if (!row) return { ...EMPTY, lang, category: LANGS[lang].defaultCategory };
  return Object.fromEntries(Object.keys(EMPTY).map(key => [key, row[key] ?? EMPTY[key]]));
}

// Fields copied into a new edition in the other language. The text is copied too, as the starting point to translate.
const COPY_TO_TRANSLATION = ['slug', 'title', 'excerpt', 'content', 'cover_url', 'cover_alt', 'tags', 'seo_title', 'seo_description', 'focus_keyword', 'products', 'reading_minutes', 'word_count'];

function Editor({ post, newLang = 'en', posts, reload, Link, navigate, setLeaveGuard }) {
  const [form, setForm] = useState(() => fromRow(post, newLang));
  const [slugTouched, setSlugTouched] = useState(Boolean(post?.slug));
  const [tab, setTab] = useState(() => {
    const asked = new URLSearchParams(window.location.search).get('tab');
    return ['seo', 'settings', 'sell', 'outline', 'stats'].includes(asked) ? asked : 'seo';
  });
  const [saving, setSaving] = useState('');
  const [dirty, setDirty] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [when, setWhen] = useState(() => toLocalInput(post?.published_at && new Date(post.published_at) > new Date() ? new Date(post.published_at) : new Date(Date.now() + 24 * 3600e3)));
  const [errors, setErrors] = useState({});
  const [confirmUnpublish, setConfirmUnpublish] = useState(false);
  const editorRef = useRef(null);
  const titleRef = useRef(null);
  const state = post ? postState(post) : 'draft';

  const set = (key, value) => { setForm(f => ({ ...f, [key]: value })); setDirty(true); };
  const setTitle = value => {
    setForm(f => ({ ...f, title: value, slug: slugTouched ? f.slug : slugify(value) }));
    setDirty(true);
  };

  const seo = useMemo(() => analyse(form), [form]);
  const minutes = readingMinutes(seo.words);

  // Unsaved changes: warn on reload/close and on in-app navigation.
  useEffect(() => {
    const onLeave = event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', onLeave);
    setLeaveGuard?.(dirty ? () => window.confirm('You have unsaved changes. Leave without saving?') : null);
    return () => { window.removeEventListener('beforeunload', onLeave); setLeaveGuard?.(null); };
  }, [dirty, setLeaveGuard]);

  useEffect(() => { if (!post) titleRef.current?.focus(); }, [post]);
  useEffect(() => { // auto-grow the title and excerpt
    document.querySelectorAll('.bl-canvas textarea').forEach(el => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; });
  }, [form.title, form.excerpt]);

  const validate = () => {
    const next = {};
    if (!form.title.trim()) next.title = 'Give the article a title.';
    if (!form.slug) next.slug = 'Add a URL slug.';
    else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(form.slug)) next.slug = 'Use lowercase letters, numbers and single dashes.';
    else if (posts.some(p => p.slug === form.slug && langOf(p) === form.lang && p.id !== post?.id)) next.slug = `Another ${LANGS[form.lang].label} article already uses this URL.`;
    setErrors(next);
    if (next.slug) setTab('settings');
    if (next.title) titleRef.current?.focus();
    return next;
  };

  // mode: 'draft' (save, stays/becomes draft), 'publish' (live now), 'schedule' (live at `when`), 'update' (keep status)
  const save = useCallback(async mode => {
    const invalid = validate();
    if (Object.keys(invalid).length) { toast(invalid.title || invalid.slug, 'error'); return; }
    let status = form.status;
    let publishedAt = form.published_at;
    if (mode === 'draft') status = 'draft';
    if (mode === 'publish') { status = 'published'; publishedAt = state === 'published' && publishedAt ? publishedAt : new Date().toISOString(); }
    if (mode === 'schedule') {
      const at = new Date(when);
      if (Number.isNaN(at.getTime()) || at <= new Date()) { toast('Pick a time in the future.', 'error'); return; }
      status = 'published'; publishedAt = at.toISOString();
    }
    const row = {
      ...form,
      lang: form.lang,
      title: form.title.trim(),
      excerpt: form.excerpt.trim(),
      seo_title: form.seo_title.trim() || null,
      seo_description: form.seo_description.trim() || null,
      focus_keyword: form.focus_keyword.trim() || null,
      cover_url: form.cover_url || null,
      cover_alt: form.cover_alt.trim() || null,
      category: form.category.trim() || LANGS[form.lang].defaultCategory,
      word_count: seo.words,
      reading_minutes: minutes,
      status,
      published_at: publishedAt,
    };
    setSaving(mode);
    const query = post ? supabase.from('blog_posts').update(row).eq('id', post.id).select().single() : supabase.from('blog_posts').insert(row).select().single();
    const { data, error } = await query;
    setSaving('');
    if (error) { toast(friendlyError(error), 'error'); return; }
    setDirty(false);
    setForm(fromRow(data));
    setScheduling(false);
    setLeaveGuard?.(null);
    toast(mode === 'publish' ? (state === 'published' ? 'Updated. The site refreshes within a minute.' : 'Published. It is live within a minute.')
      : mode === 'schedule' ? `Scheduled for ${fmtWhen(data.published_at)}.` : mode === 'draft' && state !== 'draft' ? 'Moved back to drafts.' : 'Saved.');
    await reload();
    if (!post) navigate(`/blog/${data.id}`, { replace: true });
  }, [form, when, post, state, seo.words, minutes]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const onKey = event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        saveRef.current(state === 'draft' ? 'draft' : 'update');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state]);

  const categories = useMemo(() => [...new Set([...LANGS[form.lang].categories, ...posts.filter(p => langOf(p) === form.lang).map(p => p.category)])].sort(), [posts, form.lang]);
  const tagSuggestions = useMemo(() => [...new Set(posts.flatMap(p => p.tags))].sort().map(t => [t, t]), [posts]);

  // Editions in other languages
  const other = findTranslation(post, posts);
  const [translating, setTranslating] = useState(false);
  async function createTranslation() {
    if (dirty) { toast('Save your changes first.', 'error'); return; }
    const lang = LANGS[form.lang].other;
    setTranslating(true);
    const copy = Object.fromEntries(COPY_TO_TRANSLATION.map(key => [key, post[key]]));
    const taken = posts.some(p => langOf(p) === lang && p.slug === copy.slug);
    const { data, error } = await supabase.from('blog_posts').insert({
      ...copy,
      slug: taken ? `${copy.slug}-${lang}`.slice(0, 120) : copy.slug,
      lang,
      // Always point at the original, so a pair is one link whichever edition came first.
      translation_of: post.id,
      category: LANGS[lang].defaultCategory,
      status: 'draft',
      published_at: null,
      featured: false,
      noindex: post.noindex,
    }).select().single();
    setTranslating(false);
    if (error) { toast(friendlyError(error), 'error'); return; }
    toast(`${LANGS[lang].label} draft created with the ${LANGS[form.lang].label} text. Translate it, then publish.`);
    await reload();
    navigate(`/blog/${data.id}`);
  }
  async function linkTranslation(otherId) {
    if (!post || !otherId) return;
    const target = posts.find(p => p.id === otherId);
    // The edition that is not English points at the English one.
    const [from, to] = langOf(post) === 'en' ? [target, post] : [post, target];
    const { error } = await supabase.from('blog_posts').update({ translation_of: to.id }).eq('id', from.id);
    if (error) { toast(friendlyError(error), 'error'); return; }
    if (from.id === post.id) setForm(f => ({ ...f, translation_of: to.id }));
    toast('Editions linked. Each page now links to the other.');
    reload();
  }
  async function unlinkTranslation() {
    if (!other) return;
    const from = post.translation_of === other.id ? post : other;
    const { error } = await supabase.from('blog_posts').update({ translation_of: null }).eq('id', from.id);
    if (error) { toast(friendlyError(error), 'error'); return; }
    if (from.id === post.id) setForm(f => ({ ...f, translation_of: null }));
    toast('Editions unlinked.');
    reload();
  }
  const linkable = useMemo(() => (post ? posts.filter(p => langOf(p) !== form.lang && !findTranslation(p, posts)) : []), [posts, post, form.lang]);

  return <div className="bl-editor-page">
    <div className="bl-topbar">
      <Link back to="/blog" className="bl-back"><Icon name="arrow" /> Articles</Link>
      <span className={`adm-pill bl-state is-${state}`}>{STATE_LABEL[state]}</span>
      <span className="bl-edition" role="group" aria-label="Edition">
        <b aria-current="true" title={LANGS[form.lang].label}>{LANGS[form.lang].short}</b>
        {other ? <Link to={`/blog/${other.id}`} title={`Open the ${LANGS[langOf(other)].label} edition`}>{LANGS[langOf(other)].short}</Link>
          : post && <button type="button" onClick={() => setTab('settings')} title={`No ${LANGS[LANGS[form.lang].other].label} edition yet`}>+ {LANGS[LANGS[form.lang].other].short}</button>}
      </span>
      {state === 'scheduled' && <span className="bl-muted">goes live {fmtWhen(post.published_at)}</span>}
      <span className="bl-saved">{dirty ? 'Unsaved changes' : post ? `Saved ${fmtWhen(post.updated_at)}` : 'New article'}</span>
      {post && state === 'published' && <a className="button button-secondary bl-small" href={postUrl(post.slug, form.lang)} target="_blank" rel="noreferrer"><Icon name="external" /> View live</a>}
    </div>

    <div className="bl-grid">
      <div className="bl-canvas">
        <Cover form={form} set={set} />
        <div className="bl-meta-line">
          <input className="bl-category-input" list="bl-categories" value={form.category} onChange={e => set('category', e.target.value)} aria-label="Category" />
          <datalist id="bl-categories">{categories.map(c => <option key={c} value={c} />)}</datalist>
          <span>·</span><span>{minutes} min read</span>
        </div>
        <textarea ref={titleRef} rows={1} className={`bl-title${errors.title ? ' has-error' : ''}`} value={form.title} onChange={e => setTitle(e.target.value)} placeholder="Article title"
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); document.querySelector('.bl-excerpt')?.focus(); } }} aria-label="Title" />
        <textarea rows={1} className="bl-excerpt" value={form.excerpt} onChange={e => set('excerpt', e.target.value.slice(0, 400))}
          placeholder="One or two sentences: who this is for and what they will get. Shown under the title, in the blog list and in search."
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); editorRef.current?.focus(); } }} aria-label="Summary" />
        <RichEditor ref={editorRef} value={form.content} onChange={md => set('content', md)} folder={form.slug || 'draft'} forms />
      </div>

      <aside className="bl-side" aria-label="Article settings">
        <div className="adm-seg bl-tabs" role="tablist">
          {[['seo', 'SEO', seo.score], ['settings', 'Settings'], ['sell', 'Sell', form.products.length || null], ['outline', 'Outline'], ['stats', 'Stats']].map(([key, label, badge]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
              {label}{badge != null && <small>{badge}</small>}
            </button>
          ))}
        </div>
        {tab === 'seo' && <SeoPanel form={form} set={set} seo={seo} post={post} live={state === 'published'} dirty={dirty} />}
        {tab === 'settings' && <SettingsPanel form={form} set={set} setSlug={v => { setSlugTouched(true); set('slug', v); }} errors={errors} tagSuggestions={tagSuggestions} post={post}
          translation={{ other, linkable, busy: translating, create: createTranslation, link: linkTranslation, unlink: unlinkTranslation, Link }} />}
        {tab === 'sell' && <SellPanel form={form} set={set} onInsert={item => editorRef.current?.insertProduct({ type: item.type, slug: item.slug })} />}
        {tab === 'stats' && <StatsPanel post={post} live={state === 'published'} />}
        {tab === 'outline' && <OutlinePanel seo={seo} minutes={minutes} onJump={i => editorRef.current?.scrollToHeading(i)} />}
      </aside>
    </div>

    <div className="soc-actionbar bl-actionbar">
      <div className="soc-actionbar-info">
        <ScoreBadge score={seo.score} />
        <span>{seo.words.toLocaleString('en-MY')} words · {minutes} min read</span>
      </div>
      <div className="soc-actionbar-btns">
        {scheduling && <div className="bl-schedule-pop" role="dialog" aria-label="Schedule">
          <WhenPicker value={when} onChange={setWhen} />
          <div className="bl-schedule-actions">
            <button type="button" className="button button-secondary" onClick={() => setScheduling(false)}>Cancel</button>
            <button type="button" className="button button-primary" disabled={!!saving} onClick={() => save('schedule')}>{saving === 'schedule' ? 'Scheduling…' : 'Schedule'}</button>
          </div>
        </div>}
        {state === 'draft' ? <>
          <button type="button" className="button button-secondary" disabled={!!saving} onClick={() => save('draft')}>{saving === 'draft' ? 'Saving…' : 'Save draft'}</button>
          <button type="button" className="button button-secondary" disabled={!!saving} onClick={() => setScheduling(s => !s)}><Icon name="calendar" /> Schedule</button>
          <button type="button" className="button button-primary" disabled={!!saving} onClick={() => save('publish')}>{saving === 'publish' ? 'Publishing…' : 'Publish'}</button>
        </> : <>
          <button type="button" className="button button-secondary" disabled={!!saving} onClick={() => setConfirmUnpublish(true)}>Unpublish</button>
          {state === 'scheduled' && <button type="button" className="button button-secondary" disabled={!!saving} onClick={() => setScheduling(s => !s)}><Icon name="calendar" /> Reschedule</button>}
          {state === 'scheduled' && <button type="button" className="button button-secondary" disabled={!!saving} onClick={() => save('publish')}>Publish now</button>}
          <button type="button" className="button button-primary" disabled={!!saving} onClick={() => save('update')}>{saving === 'update' ? 'Saving…' : 'Update'}</button>
        </>}
      </div>
    </div>
    {confirmUnpublish && <ConfirmDialog title="Unpublish this article?" text="It goes back to drafts and disappears from the blog, search and the sitemap until you publish it again." confirmLabel="Unpublish"
      onCancel={() => setConfirmUnpublish(false)} onConfirm={async () => { setConfirmUnpublish(false); await save('draft'); }} />}
  </div>;
}

/* ---------- Cover ---------- */

// The cover: drag an image file onto it (or paste one, or click) to add or replace it.
function Cover({ form, set }) {
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const fileRef = useRef(null);
  const upload = async file => {
    if (!file || busy) return;
    if (!file.type.startsWith('image/')) { toast('Drop an image file: PNG, JPG, WebP or AVIF.', 'error'); return; }
    setBusy(true);
    try { set('cover_url', await uploadFile('covers', file, `blog/${form.slug || 'draft'}`)); toast(form.cover_url ? 'Cover replaced.' : 'Cover added.'); }
    catch (error) { toast(friendlyError(error), 'error'); }
    finally { setBusy(false); }
  };
  const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
  const drop = {
    onDragEnter: e => { if (!hasFiles(e)) return; e.preventDefault(); depth.current += 1; setOver(true); },
    onDragOver: e => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; },
    onDragLeave: e => { if (!hasFiles(e)) return; depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); },
    onDrop: e => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); depth.current = 0; setOver(false); upload(e.dataTransfer.files?.[0]); },
    onPaste: e => { const file = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/')); if (file) { e.preventDefault(); upload(file); } },
  };
  const input = <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/avif" hidden onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} />;
  if (!form.cover_url) {
    return <div className={`bl-drop${over ? ' is-over' : ''}${busy ? ' is-busy' : ''}`} {...drop} role="button" tabIndex={0} aria-label="Add cover image: drop, paste or choose a file"
      onClick={() => !busy && fileRef.current?.click()} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileRef.current?.click(); } }}>
      <span className="bl-drop-icon"><Icon name={busy ? 'upload' : 'image'} /></span>
      <b>{busy ? 'Uploading…' : over ? 'Drop to add the cover' : 'Drag a cover image here'}</b>
      {!busy && !over && <span>or <u>choose a file</u>, or paste one with Ctrl+V</span>}
      <small>1200×630 works best for Google and social shares. PNG, JPG, WebP or AVIF, up to 5 MB.</small>
      {input}
    </div>;
  }
  return <div className={`bl-cover${over ? ' is-over' : ''}`} {...drop} tabIndex={-1}>
    <img src={form.cover_url} alt={form.cover_alt || ''} />
    {(over || busy) && <div className="bl-cover-drop" aria-live="polite"><Icon name="upload" /><b>{busy ? 'Uploading…' : 'Drop to replace the cover'}</b></div>}
    <div className="bl-cover-tools">
      <button type="button" className="button button-secondary bl-small" onClick={() => fileRef.current?.click()} disabled={busy}>{busy ? 'Uploading…' : 'Replace'}</button>
      <button type="button" className="button button-secondary bl-small" onClick={() => set('cover_url', '')}>Remove</button>
    </div>
    <input className="bl-cover-alt" value={form.cover_alt} onChange={e => set('cover_alt', e.target.value)} placeholder="Describe the cover (alt text for Google and screen readers)" aria-label="Cover alt text" />
    {input}
  </div>;
}

/* ---------- SEO ---------- */

// The website draws each article's share image from its title (/blog/<slug>/opengraph-image). Shown for live articles;
// v follows the last save so the preview refreshes after an update.
function ShareCard({ post, live, dirty }) {
  const [failed, setFailed] = useState(false);
  const src = post && live ? `${postUrl(post.slug, langOf(post))}/opengraph-image?v=${new Date(post.updated_at).getTime().toString(36)}` : null;
  useEffect(() => setFailed(false), [src]);
  return <div className="bl-share">
    <span className="bl-label-row">Share image <small>Facebook, LinkedIn, X, WhatsApp</small></span>
    {src && !failed ? <a href={src} target="_blank" rel="noreferrer" title="Open the share image"><img src={src} alt="Share image of this article" width="1200" height="630" loading="lazy" onError={() => setFailed(true)} /></a>
      : <div className="bl-share-empty">{failed ? 'The share image could not load. It appears a minute after publishing.' : 'Made automatically from the title, topic and cover (JPG or PNG) once the article is live.'}</div>}
    {src && dirty && <small>Shows the last saved version. Update to refresh it.</small>}
  </div>;
}

function SeoPanel({ form, set, seo, post, live, dirty }) {
  const title = form.seo_title || form.title || 'Article title';
  const desc = form.seo_description || form.excerpt || 'Add a meta description: one or two sentences that make people want to click.';
  return <div className="bl-panel">
    <ScoreSummary score={seo.score} text="Fix the crosses first. A score of 80+ gives the article a strong start in Google." />

    <label className="adm-field"><span>Focus keyword</span>
      <input value={form.focus_keyword} onChange={e => set('focus_keyword', e.target.value)} placeholder="e.g. website cost malaysia" />
      <small>The phrase people type into Google that this article answers.</small>
    </label>

    <SerpPreview site="Omni Systems" url={displayUrl(form.slug, form.lang)} title={title} description={desc} />

    <label className="adm-field"><span className="bl-label-row">SEO title <Counter value={form.seo_title || form.title} range={TITLE_RANGE} /></span>
      <input value={form.seo_title} onChange={e => set('seo_title', e.target.value.slice(0, 120))} placeholder={form.title || 'Defaults to the article title'} />
    </label>
    <label className="adm-field"><span className="bl-label-row">Meta description <Counter value={form.seo_description || form.excerpt} range={DESC_RANGE} /></span>
      <textarea rows={3} value={form.seo_description} onChange={e => set('seo_description', e.target.value.slice(0, 320))} placeholder={form.excerpt || 'Defaults to the summary'} />
    </label>

    <ShareCard post={post} live={live} dirty={dirty} />

    <SeoChecks checks={seo.checks} />
  </div>;
}

/* ---------- Settings ---------- */

function SettingsPanel({ form, set, setSlug, errors, tagSuggestions, post, translation }) {
  const { other, linkable, busy, create, link, unlink, Link } = translation;
  const otherLang = LANGS[form.lang].other;
  return <div className="bl-panel">
    <div className="adm-field"><span>Language</span>
      {post ? <div className="bl-langbox">
        <b>{LANGS[form.lang].label}</b>
        {other ? <>
          <p>{LANGS[langOf(other)].label} edition: <Link to={`/blog/${other.id}`}>{other.title || 'Untitled'}</Link> <span className={`adm-pill bl-state is-${postState(other)}`}>{STATE_LABEL[postState(other)]}</span></p>
          <small>Both pages link to each other, and Google shows each reader the right language.</small>
          <button type="button" className="bl-linklike" onClick={unlink}>Unlink editions</button>
        </> : <>
          <p>No {LANGS[otherLang].label} edition yet.</p>
          <button type="button" className="button button-secondary bl-small" disabled={busy} onClick={create}><Icon name="plus" /> {busy ? 'Creating…' : `Create ${LANGS[otherLang].label} edition`}</button>
          <small>Makes a draft at {LANGS[otherLang].path}/… with this text, cover and products, ready to translate.</small>
          {linkable.length > 0 && <select className="bl-link-select" value="" onChange={e => link(e.target.value)} aria-label={`Link an existing ${LANGS[otherLang].label} article`}>
            <option value="">…or link an existing {LANGS[otherLang].label} article</option>
            {linkable.map(p => <option key={p.id} value={p.id}>{p.title || 'Untitled'}</option>)}
          </select>}
        </>}
      </div> : <div className="adm-seg adm-seg-full" role="radiogroup" aria-label="Language">
        {Object.entries(LANGS).map(([key, l]) => <button key={key} type="button" role="radio" aria-checked={form.lang === key} className={form.lang === key ? 'active' : ''}
          onClick={() => { set('lang', key); if (form.category === LANGS[form.lang].defaultCategory) set('category', l.defaultCategory); }}>{l.label}</button>)}
      </div>}
    </div>
    <label className="adm-field"><span>URL</span>
      <div className={`bl-slug${errors.slug ? ' has-error' : ''}`}><span>{LANGS[form.lang].path}/</span><input value={form.slug} onChange={e => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/--+/g, '-'))} onBlur={e => setSlug(slugify(e.target.value))} placeholder="your-article" /></div>
      {errors.slug ? <em className="adm-field-error">{errors.slug}</em> : <small>Short and with the keyword. Changing it after publishing breaks old links.</small>}
    </label>
    <TagInput label="Tags" value={form.tags} onChange={v => set('tags', v)} suggestions={tagSuggestions} placeholder="Add a tag" normalize={t => t.toLowerCase()} />
    <Switch label="Featured" hint="Shown large at the top of the blog." checked={form.featured} onChange={v => set('featured', v)} />
    <Switch label="Hide from search engines" hint="noindex: the article is public but Google will not list it." checked={form.noindex} onChange={v => set('noindex', v)} />
    <div className="bl-facts">
      {post && <div><span>Created</span><b>{fmtDate(post.created_at)}</b></div>}
      {post?.published_at && <div><span>{new Date(post.published_at) > new Date() ? 'Goes live' : 'Published'}</span><b>{fmtWhen(post.published_at)}</b></div>}
    </div>
  </div>;
}

/* ---------- Sell ---------- */

function SellPanel({ form, set, onInsert }) {
  const [items, setItems] = useState(null);
  const [picker, setPicker] = useState(null); // 'end' | 'inline'
  useEffect(() => { loadCatalog().then(setItems); }, []);
  const chosen = form.products.map(p => ({ ...p, item: findItem(items, p.type, p.slug) }));
  const inline = [...form.content.matchAll(/^:::product\s+\{([^}]*)\}/gm)].map(m => {
    const attrs = Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]*)"/g)].map(a => [a[1], a[2]]));
    return findItem(items, attrs.type, attrs.slug) || { key: `${attrs.type}:${attrs.slug}`, title: attrs.slug, missing: true };
  });
  const move = (i, d) => { const next = [...form.products]; [next[i], next[i + d]] = [next[i + d], next[i]]; set('products', next); };

  return <div className="bl-panel">
    <p className="bl-panel-intro">Readers act when the product or service solves the problem the article describes. Put one card where it helps, and list the rest at the end.</p>

    <div className="bl-sell-block">
      <div className="bl-sell-head"><h3>In the article</h3><button type="button" className="button button-secondary bl-small" onClick={() => setPicker('inline')}><Icon name="plus" /> Insert card</button></div>
      {inline.length ? <ul className="bl-sell-list">{inline.map((item, i) => <li key={`${item.key}-${i}`}><ProductLine item={item} /></li>)}</ul>
        : <p className="bl-muted">None yet. Type <kbd>/product</kbd> in the text, or use Insert card.</p>}
    </div>

    <div className="bl-sell-block">
      <div className="bl-sell-head"><h3>“Get it” section at the end</h3><button type="button" className="button button-secondary bl-small" onClick={() => setPicker('end')}><Icon name="plus" /> Add</button></div>
      {chosen.length ? <ul className="bl-sell-list">{chosen.map((p, i) => <li key={`${p.type}:${p.slug}`}>
        <ProductLine item={p.item || { title: p.slug, missing: true }} />
        <span className="bl-sell-tools">
          <button type="button" className="adm-icon-btn" disabled={!i} onClick={() => move(i, -1)} aria-label="Move up"><Icon name="chevron" /></button>
          <button type="button" className="adm-icon-btn bl-down" disabled={i === chosen.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><Icon name="chevron" /></button>
          <button type="button" className="adm-icon-btn" onClick={() => set('products', form.products.filter((_, j) => j !== i))} aria-label="Remove"><Icon name="close" /></button>
        </span>
      </li>)}</ul> : <p className="bl-muted">Pick 1–3 products or services to show after the article.</p>}
    </div>

    {picker && <ProductPicker
      title={picker === 'end' ? 'Add to the “Get it” section' : 'Insert a product card'}
      exclude={picker === 'end' ? form.products.map(p => `${p.type}:${p.slug}`) : []}
      onClose={() => setPicker(null)}
      onPick={item => {
        if (picker === 'end') set('products', [...form.products, { type: item.type, slug: item.slug }]);
        else onInsert(item);
        setPicker(null);
      }} />}
  </div>;
}

function ProductLine({ item }) {
  return <span className={`bl-product-line${item.missing ? ' is-missing' : ''}`}>
    <span className="bl-picker-thumb">{item.image ? <img src={item.image} alt="" /> : (item.title || '?').slice(0, 1)}</span>
    <span><b>{item.title}</b><small>{item.missing ? 'Not found in Website → Products or Services' : `${PRODUCT_TYPES[item.type]?.label} · ${item.price}`}</small></span>
  </span>;
}

/* ---------- Outline ---------- */

function OutlinePanel({ seo, minutes, onJump }) {
  const h2 = seo.outline.filter(h => h.level === 2).length;
  return <div className="bl-panel">
    <div className="bl-stats">
      <div><b>{seo.words.toLocaleString('en-MY')}</b><span>words</span></div>
      <div><b>{minutes}</b><span>min read</span></div>
      <div><b>{h2}</b><span>sections</span></div>
    </div>
    {seo.outline.length ? <ol className="bl-outline">{seo.outline.map((h, i) => <li key={i} className={`is-h${h.level}`}><button type="button" onClick={() => onJump(i)}>{h.text}</button></li>)}</ol>
      : <p className="bl-muted">Headings you add (type <kbd>/heading</kbd>) show here. Readers use them as a table of contents.</p>}
  </div>;
}

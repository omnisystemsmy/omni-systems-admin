// Omni Systems admin: sign in, then manage the website (omnisystems.my: services, categories, products, portfolio,
// About page, team), the blog and social posts.
// Security lives in Supabase RLS: only users in admin_users can write. This UI only reflects it.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Icon, ThemeToggle } from '../ui/shared';
import { ENTITIES } from './entities';
import { SITES, SiteContext, SiteImg, siteLink } from '../lib/sites';
import { ConfirmDialog, Field, Segmented, Switch, Toasts, fmtDate, friendlyError, slugify, toast } from './controls';
import Dashboard from './Dashboard';
const SearchPage = React.lazy(() => import('./Search'));
const BusinessPage = React.lazy(() => import('./Business'));
const AudiencePage = React.lazy(() => import('./Audience'));
import Social from './social/Social';
const Blog = React.lazy(() => import('./blog/Blog')); // TipTap is heavy: load it only on /blog
const Subscribers = React.lazy(() => import('./blog/Subscribers')); // /blog/subscribers: the newsletter list
const Newsletter = React.lazy(() => import('./blog/Newsletter')); // /blog/newsletter: write and send newsletters
import { CommandPalette, NAV, Notifications } from './chrome';
import { SEO_BLANK, seoColumns, seoPayload, itemScore, SeoCard, ContentCard, FaqCard } from './ItemSeo.jsx';
import { ScoreBadge } from './SeoUi';
import { requestRebuild } from './deploy';
import { InstallButton } from './install.jsx';
import { FilterChips, FilterMenu, SEO_BANDS, SortMenu, byDate, byNum, byText, seoBand, useListFilters, useSessionState, yesNo } from './filters';
import './admin.css';

// ---------------------------------------------------------------------------
// Tiny router: / (dashboard), /<section>, /<section>/<id | new>, /social/... (see social/Social.jsx) and /blog/... (blog/Blog.jsx)
// ---------------------------------------------------------------------------
let leaveGuard = null; // set by the editor while it has unsaved changes
const setLeaveGuard = guard => { leaveGuard = guard; };

// Entities with `seo` (every website item) also carry the SEO fields, About section and FAQ (ItemSeo.jsx).
const SEO_HAS_CONTENT = entity => seoColumns(entity.seo).includes('content');
// An entity can limit its SEO cards to some rows (the About page: the hero row carries the page's SEO).
const seoOn = (entity, form) => Boolean(entity.seo) && (!entity.seoFor || entity.seoFor(form || {}));
const columnsOf = entity => (entity.seo ? [...entity.columns, ...seoColumns(entity.seo)] : entity.columns);
const blankOf = (entity, ctx) => (entity.seo ? { ...SEO_BLANK, ...entity.blank(ctx) } : entity.blank(ctx));
const payloadOf = (entity, form) => (entity.seo ? { ...entity.toPayload(form), ...seoPayload(entity.seo, form) } : entity.toPayload(form));
// The website is built from the database, so a change to a live item asks for a rebuild.
const REBUILT = new Set(['website']);
const affectsSite = (entity, ...rows) => REBUILT.has(entity.site) && rows.some(r => r?.status === 'published');

function useAdminPath() {
  const [path, setPath] = useState(() => window.location.pathname.replace(/\/$/, ''));
  useEffect(() => {
    const onChange = () => setPath(window.location.pathname.replace(/\/$/, ''));
    window.addEventListener('popstate', onChange);
    window.addEventListener('admin:navigate', onChange);
    return () => { window.removeEventListener('popstate', onChange); window.removeEventListener('admin:navigate', onChange); };
  }, []);
  return path;
}

// History: every entry remembers where the page was scrolled (state.scroll), how deep it is in the admin (state.idx)
// and the page it was opened from (state.from). Going back, by the topbar button, an in-page "← Articles" link or the
// browser, puts the page back exactly where it was, once its content has loaded.
const here = () => window.location.pathname.replace(/\/$/, '') + window.location.search;
const histState = () => window.history.state || {};
let saveTimer = 0;
function saveScroll() {
  clearTimeout(saveTimer);
  try { window.history.replaceState({ ...histState(), scroll: Math.round(window.scrollY) }, ''); } catch { /* history blocked */ }
}
let stopRestore = null;
function restoreScroll(y) {
  stopRestore?.();
  if (!y) { window.scrollTo({ top: 0, behavior: 'instant' }); return; }
  let done = false;
  let reachedAt = 0;
  const started = performance.now();
  const end = () => { done = true; ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(e => window.removeEventListener(e, end)); stopRestore = null; };
  ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(e => window.addEventListener(e, end, { passive: true }));
  stopRestore = end;
  // The page may still be loading (lists fetch their rows), so keep trying until it is tall enough and stays put.
  const tick = () => {
    if (done) return;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo({ top: Math.min(y, max), behavior: 'instant' });
    const now = performance.now();
    if (max >= y - 1) { reachedAt ||= now; if (now - reachedAt > 400) return end(); } else reachedAt = 0;
    if (now - started > 5000) return end();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
if (typeof window !== 'undefined') {
  if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
  if (histState().idx == null) window.history.replaceState({ ...histState(), idx: 0, scroll: 0 }, '');
  window.addEventListener('scroll', () => { if (stopRestore) return; clearTimeout(saveTimer); saveTimer = setTimeout(saveScroll, 150); }, { passive: true });
  window.addEventListener('popstate', () => { clearTimeout(saveTimer); leaveGuard = null; restoreScroll(histState().scroll || 0); });
}

function navigate(to, { replace = false } = {}) {
  if (leaveGuard && !leaveGuard()) return;
  leaveGuard = null;
  stopRestore?.();
  saveScroll();
  const cur = histState();
  const next = replace ? { ...cur, scroll: 0 } : { idx: (cur.idx || 0) + 1, from: here(), scroll: 0 };
  window.history[replace ? 'replaceState' : 'pushState'](next, '', to);
  window.dispatchEvent(new Event('admin:navigate'));
  window.scrollTo({ top: 0, behavior: 'instant' });
}

/** The page above this one: /blog/123 → /blog, /blog → /. */
const parentOf = path => path.replace(/\/[^/]+\/?$/, '') || '/';

/**
 * Back to the page this one was opened from, where it was scrolled. `fallback` is where to go when there is no such
 * page in this tab (opened from a link or bookmark), or when `fallback` names a page other than the one before.
 */
function goBack(fallback) {
  const { idx, from } = histState();
  const target = fallback ?? parentOf(window.location.pathname.replace(/\/$/, ''));
  const prev = (from || '').split('?')[0];
  if (idx > 0 && (fallback == null || prev === target || prev === (target === '/' ? '' : target))) {
    if (leaveGuard && !leaveGuard()) return;
    leaveGuard = null;
    saveScroll();
    window.history.back();
    return;
  }
  navigate(target);
}

/** A "← Articles" style link: goes back (keeping the scroll) when that page is the one before, else opens it. */
function BackLink({ to, className, children, ...rest }) {
  return <a href={to} className={className} onClick={event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault(); goBack(to);
  }} {...rest}>{children}</a>;
}

function Link({ to, className, children, back, ...rest }) {
  if (back) return <BackLink to={to} className={className} {...rest}>{children}</BackLink>;
  return <a href={to} className={className} onClick={event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault(); navigate(to);
  }} {...rest}>{children}</a>;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
function useAdminSession() {
  const [state, setState] = useState({ status: 'loading', session: null });
  useEffect(() => {
    if (!supabase) { setState({ status: 'unconfigured', session: null }); return undefined; }
    let active = true;
    const check = async session => {
      if (!session) { if (active) setState({ status: 'signed-out', session: null }); return; }
      const { data, error } = await supabase.from('admin_users').select('user_id').eq('user_id', session.user.id).maybeSingle();
      if (!active) return;
      if (error) setState({ status: 'error', session, error: friendlyError(error) });
      else setState({ status: data ? 'admin' : 'not-admin', session });
    };
    supabase.auth.getSession().then(({ data }) => check(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') check(session);
    });
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, []);
  return state;
}

function Brand() { return <><img src="/logo.png?v=omni" alt="" /><span>Omni Systems <b>/ admin</b></span></>; }

function LoginView() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async event => {
    event.preventDefault();
    if (!email.trim() || !password) { setError('Enter your email and password.'); return; }
    setBusy(true); setError('');
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (signInError) setError(/invalid/i.test(signInError.message) ? 'Wrong email or password.' : friendlyError(signInError));
  };
  return <div className="adm-auth">
    <form className="adm-auth-card" onSubmit={submit} noValidate>
      <div className="adm-auth-brand"><Brand /></div>
      <h1>Sign in</h1>
      <p>Manage the Omni Systems website.</p>
      <label className="adm-field"><span>Email</span><input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="username" autoFocus disabled={busy} /></label>
      <label className="adm-field"><span>Password</span>
        <div className="adm-input-wrap"><input type={show ? 'text' : 'password'} value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password" disabled={busy} />
          <button type="button" className="adm-input-btn" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}><Icon name="eye" /></button></div>
      </label>
      {error && <p className="adm-error" role="alert">{error}</p>}
      <button className="button button-primary adm-block" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  </div>;
}

function Notice({ title, text, children }) {
  return <div className="adm-auth"><div className="adm-auth-card"><div className="adm-auth-brand"><Brand /></div><h1>{title}</h1><p>{text}</p>{children}</div></div>;
}

// ---------------------------------------------------------------------------
// Shell
// ---------------------------------------------------------------------------
const signOut = () => { if (!leaveGuard || leaveGuard()) { leaveGuard = null; supabase.auth.signOut(); } };

// The signed-in account: an initial that opens a small menu with the email and Sign out.
function AccountMenu({ email }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = event => { if (!ref.current?.contains(event.target)) setOpen(false); };
    const onKey = event => { if (event.key === 'Escape') { setOpen(false); ref.current?.querySelector('button')?.focus(); } };
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  return <div className="adm-account" ref={ref}>
    <button type="button" className="adm-avatar" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} title={email}>
      {(email || '?').slice(0, 1).toUpperCase()}<span className="sr-only">Account</span>
    </button>
    {open && <div className="adm-account-menu" role="menu">
      <p><span className="dash-label">Signed in as</span><strong>{email}</strong></p>
      <button type="button" role="menuitem" onClick={signOut}><Icon name="logout" /> Sign out</button>
    </div>}
  </div>;
}

// Sidebar (Overview, Blog, Social, Website) + a top bar with the sidebar toggle, global search and notifications.
// Desktop: the sidebar collapses to icons (remembered in this browser). Under 1024px it slides in as a drawer.
const SIDE_KEY = 'ya-admin-side';
const isWide = () => window.matchMedia('(min-width: 1024px)').matches;

function AdminShell({ session, entityKey, children }) {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(SIDE_KEY) === 'collapsed');
  const [searching, setSearching] = useState(false);
  const [hint, setHint] = useState(null);
  const sideRef = useRef(null);
  const toggleRef = useRef(null);
  const email = session.user.email;

  useEffect(() => { setOpen(false); }, [entityKey]);
  useEffect(() => { localStorage.setItem(SIDE_KEY, collapsed ? 'collapsed' : 'open'); }, [collapsed]);
  useEffect(() => {
    if (!open) return undefined;
    document.body.style.overflow = 'hidden';
    sideRef.current?.querySelector('[aria-current], a')?.focus();
    const onKey = event => { if (event.key === 'Escape') { setOpen(false); toggleRef.current?.focus(); } };
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = ''; document.removeEventListener('keydown', onKey); };
  }, [open]);
  // Ctrl/⌘ K opens search from anywhere.
  useEffect(() => {
    const onKey = event => { if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setSearching(true); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const toggleSide = () => (isWide() ? setCollapsed(c => !c) : setOpen(true));
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  const tip = label => (collapsed ? label : undefined);
  // Collapsed sidebar: show the label of the hovered or focused icon beside the rail.
  const showHint = event => {
    const el = collapsed && isWide() ? event.target.closest?.('[data-tip]') : null;
    if (!el) { setHint(null); return; }
    const box = el.getBoundingClientRect();
    setHint({ text: el.dataset.tip, top: box.top + box.height / 2 });
  };

  return <div className={`adm adm-shell${open ? ' is-nav-open' : ''}${collapsed ? ' is-collapsed' : ''}`}>
    <aside className="adm-side" id="adm-side" ref={sideRef} aria-label="Admin"
      onMouseOver={showHint} onFocus={showHint} onMouseLeave={() => setHint(null)} onBlur={() => setHint(null)} onScroll={() => setHint(null)}>
      <div className="adm-side-head">
        <Link to="/" className="adm-brand" data-tip={tip('Dashboard')} aria-label={tip('Dashboard')}><Brand /></Link>
        <button type="button" className="adm-icon-btn adm-side-close" onClick={() => { setOpen(false); toggleRef.current?.focus(); }} aria-label="Close menu"><Icon name="close" /></button>
      </div>
      <nav className="adm-side-nav">
        {NAV.map(section => <div className="adm-side-section" key={section.label}>
          <p className="adm-side-label" aria-hidden="true">{section.label}</p>
          <ul aria-label={section.label}>
            {section.items.map(([key, to, label, icon]) => <li key={key}>
              <Link to={to} className={entityKey === key ? 'active' : ''} aria-current={entityKey === key ? 'page' : undefined} data-tip={tip(label)} aria-label={tip(label)}><Icon name={icon} /><span>{label}</span></Link>
            </li>)}
          </ul>
        </div>)}
      </nav>
      <div className="adm-side-foot">
        <ul aria-label="Live sites">
          {Object.entries(SITES).filter(([, site]) => site.url).map(([key, site]) => <li key={key}>
            <a href={site.url} target="_blank" rel="noopener noreferrer" data-tip={tip(`Open ${site.label}`)} aria-label={tip(`Open ${site.label}`)}><Icon name="globe" /><span>{site.label}</span><Icon name="external" /></a>
          </li>)}
          <InstallButton tip={tip} />
        </ul>
        <div className="adm-side-user">
          <AccountMenu email={email} />
          <span className="adm-side-email" title={email}>{email}</span>
          <ThemeToggle />
        </div>
      </div>
    </aside>
    {hint && <div className="adm-side-hint" role="tooltip" style={{ top: hint.top }}>{hint.text}</div>}
    <div className="adm-scrim" onClick={() => setOpen(false)} aria-hidden="true" />

    <div className="adm-body">
      <header className="adm-topbar">
        <button ref={toggleRef} type="button" className="adm-icon-btn adm-side-toggle" onClick={toggleSide}
          aria-label={isWide() ? (collapsed ? 'Expand sidebar' : 'Collapse sidebar') : 'Open menu'} aria-expanded={isWide() ? !collapsed : open} aria-controls="adm-side"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}><Icon name="panel" /></button>
        <Link to="/" className="adm-brand adm-topbar-brand"><Brand /></Link>
        {entityKey !== 'dashboard' && <button type="button" className="adm-icon-btn adm-topbar-back" onClick={() => goBack()} aria-label="Back" title="Back (Alt+←)"><Icon name="arrow" /></button>}
        <button type="button" className="adm-search-trigger" onClick={() => setSearching(true)} aria-label="Search">
          <Icon name="search" /><span>Search pages, content, posts…</span><kbd>{mac ? '⌘' : 'Ctrl'} K</kbd>
        </button>
        <div className="adm-topbar-actions">
          <Notifications Link={Link} />
          <span className="adm-topbar-theme"><ThemeToggle /></span>
        </div>
      </header>
      <main className="adm-container adm-main">{children}</main>
    </div>
    <CommandPalette open={searching} onClose={() => setSearching(false)} navigate={navigate} />
    <Toasts />
  </div>;
}

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------
function useRows(entity) {
  const [state, setState] = useState({ rows: [], loading: true, error: '' });
  const load = useCallback(async () => {
    setState(s => ({ ...s, loading: true, error: '' }));
    const { data, error } = await supabase.from(entity.table).select('*').order('sort_order').order('created_at');
    setState({ rows: data || [], loading: false, error: error ? friendlyError(error) : '' });
  }, [entity.table]);
  useEffect(() => { load(); }, [load]);
  return [state, load];
}

function Thumb({ thumb }) {
  return <span className={`adm-thumb ${thumb.contain ? 'is-contain' : ''} ${thumb.mono ? 'is-mono' : ''}`}>{thumb.img ? <SiteImg src={thumb.img} alt="" loading="lazy" /> : <span>{thumb.mono ? thumb.text : thumb.text.slice(0, 3)}</span>}</span>;
}

const remembered = (key, allowed, fallback) => { try { const v = localStorage.getItem(key); return allowed.includes(v) ? v : fallback; } catch { return fallback; } };
const remember = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage blocked */ } };

const LIST_SORTS = [
  { value: 'order', label: 'Site order', hint: 'as on the website', icon: 'list', group: 'Order' },
  { value: 'updated', label: 'Recently updated', icon: 'clock', group: 'Date' },
  { value: 'updated-old', label: 'Least recently updated', icon: 'clock', group: 'Date' },
  { value: 'created', label: 'Newest first', hint: 'created', icon: 'plus', group: 'Date' },
  { value: 'created-old', label: 'Oldest first', hint: 'created', icon: 'plus', group: 'Date' },
  { value: 'name', label: 'Name, A to Z', icon: 'arrow', group: 'Name' },
  { value: 'name-desc', label: 'Name, Z to A', icon: 'arrow', group: 'Name' },
  { value: 'featured', label: 'Featured first', icon: 'star', group: 'More' },
  { value: 'price', label: 'Price, low to high', icon: 'tag', group: 'More' },
  { value: 'price-desc', label: 'Price, high to low', icon: 'tag', group: 'More' },
  { value: 'seo', label: 'SEO score, highest', icon: 'award', group: 'More' },
  { value: 'seo-low', label: 'SEO score, lowest', icon: 'award', group: 'More' },
];

function ListView({ entity }) {
  const [{ rows, loading, error }, reload] = useRows(entity);
  const [query, setQuery] = useSessionState(`${entity.key}:query`, '');
  const [group, setGroup] = useSessionState(`${entity.key}:group`, 'all');
  const [view, setView] = useState(() => remembered(`adm-view:${entity.key}`, ['list', 'grid'], 'list'));
  const [pendingDelete, setPendingDelete] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ctx, setCtx] = useState({});
  useEffect(() => { let active = true; entity.loadContext?.().then(next => { if (active) setCtx(next); }); return () => { active = false; }; }, [entity]);
  const title = row => row[entity.titleKey];
  const groupOf = useCallback(row => String((entity.row.tab || entity.row.group)(row, ctx) || 'Other'), [entity, ctx]);

  // Tabs by group (category, product line…), in the order the rows come; only when they actually split the list.
  const groups = useMemo(() => {
    const seen = new Map();
    rows.forEach(r => { const g = groupOf(r); seen.set(g, (seen.get(g) || 0) + 1); });
    return seen.size >= 2 && seen.size < rows.length ? [...seen.entries()] : [];
  }, [rows, groupOf]);
  useEffect(() => { if (!loading && group !== 'all' && !groups.some(([g]) => g === group)) setGroup('all'); }, [groups, group, loading]); // eslint-disable-line react-hooks/exhaustive-deps
  const hasPrice = rows.some(r => typeof r.price_from === 'number');
  const hasFeatured = rows.some(r => 'featured' in r);
  const scoreOf = useCallback(row => (seoOn(entity, row) ? itemScore(entity.seo, row, ctx) : null), [entity, ctx]);

  // Advanced filters: status, featured, image, SEO score, price and dates.
  const defs = useMemo(() => [
    { key: 'status', label: 'Status', icon: 'eye', type: 'options', get: row => row.status, options: [{ value: 'published', label: 'Published' }, { value: 'draft', label: 'Draft' }] },
    ...(hasFeatured ? [yesNo('featured', 'Featured', row => row.featured, ['Featured', 'Not featured'], 'star')] : []),
    { key: 'date', label: 'Date', icon: 'calendar', type: 'date', fields: [{ value: 'updated', label: 'Updated', get: row => row.updated_at }, { value: 'created', label: 'Created', get: row => row.created_at }] },
    ...(entity.seo ? [{ key: 'seo', label: 'SEO score', icon: 'award', type: 'options', get: row => { const s = scoreOf(row); return s == null ? 'off' : seoBand(s); }, options: SEO_BANDS }] : []),
    yesNo('image', 'Image', row => entity.row.thumb(row).img, ['Has an image', 'No image'], 'image'),
    { key: 'price', label: 'Price', icon: 'tag', type: 'range', prefix: 'RM ', step: 50, get: row => (typeof row.price_from === 'number' ? row.price_from : null) },
  ], [entity, hasFeatured, scoreOf]);
  const initial = useMemo(() => {
    const value = new URLSearchParams(window.location.search).get('status');
    return value === 'featured' ? { featured: ['yes'] } : ['published', 'draft'].includes(value) ? { status: [value] } : {};
  }, []);
  const f = useListFilters(defs, { initial, sortKey: `adm-sort:${entity.key}`, sorts: LIST_SORTS, defaultSort: 'order', persistKey: entity.key });
  const sorts = LIST_SORTS.filter(s => (!s.value.startsWith('price') || hasPrice) && (!s.value.startsWith('seo') || entity.seo) && (s.value !== 'featured' || hasFeatured));

  const base = useMemo(() => {
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter(row => (group === 'all' || groupOf(row) === group) && tokens.every(token => entity.search(row, ctx).toLowerCase().includes(token)));
  }, [rows, query, group, entity, ctx, groupOf]);
  const filtered = useMemo(() => {
    const list = f.apply(base);
    const by = {
      updated: byDate(r => r.updated_at), 'updated-old': byDate(r => r.updated_at, 1),
      created: byDate(r => r.created_at), 'created-old': byDate(r => r.created_at, 1),
      name: byText(title), 'name-desc': (a, b) => byText(title)(b, a),
      featured: (a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)),
      price: byNum(r => r.price_from, 1), 'price-desc': byNum(r => r.price_from),
      seo: byNum(scoreOf), 'seo-low': byNum(scoreOf, 1),
    }[f.sort];
    return by ? [...list].sort(by) : list;
  }, [base, f.apply, f.sort, scoreOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const chooseView = v => { setView(v); remember(`adm-view:${entity.key}`, v); };
  const filtersOn = f.count > 0 || group !== 'all' || query.trim();
  const reset = () => { f.clearAll(); setGroup('all'); setQuery(''); };

  const duplicate = async row => {
    let copy = Object.fromEntries(columnsOf(entity).map(column => [column, row[column]]));
    const taken = new Set(rows.map(r => r.slug));
    let slug = `${row.slug}-copy`; let n = 2;
    while (taken.has(slug)) slug = `${row.slug}-copy-${n++}`;
    copy = { ...copy, slug, [entity.titleKey]: `${title(row)} (copy)`, status: 'draft', featured: false };
    if (entity.duplicate) copy = entity.duplicate(copy, { ...ctx, codes: rows.map(r => r.code) });
    const { data, error: insertError } = await supabase.from(entity.table).insert(copy).select().single();
    if (insertError) { toast(friendlyError(insertError), 'error'); return; }
    toast('Duplicated as a draft.');
    navigate(`/${entity.key}/${data.id}`);
  };

  const remove = async () => {
    setBusy(true);
    const { error: deleteError } = await supabase.from(entity.table).delete().eq('id', pendingDelete.id);
    setBusy(false);
    if (deleteError) { toast(friendlyError(deleteError), 'error'); return; }
    toast(`Deleted “${title(pendingDelete)}”.`);
    if (affectsSite(entity, pendingDelete)) requestRebuild(entity.site);
    setPendingDelete(null);
    reload();
  };

  const actions = row => <div className="adm-row-actions">
    <button className="adm-icon-btn" type="button" onClick={() => duplicate(row)} title="Duplicate"><Icon name="copy" /><span className="sr-only">Duplicate {title(row)}</span></button>
    <button className="adm-icon-btn" type="button" onClick={() => setPendingDelete(row)} title="Delete"><Icon name="trash" /><span className="sr-only">Delete {title(row)}</span></button>
  </div>;
  const meta = row => <>{seoOn(entity, row) && <><ScoreBadge score={itemScore(entity.seo, row, ctx)} /> · </>}{row.featured && <><Icon name="star" /> Featured · </>}{entity.row.sub(row)}</>;
  const pill = row => <span className={`adm-pill is-${row.status}`}>{row.status === 'published' ? 'Published' : 'Draft'}</span>;

  return <>
    <div className="adm-head">
      <div><span className="eyebrow">{SITES[entity.site].label}</span><h1>{entity.label}</h1></div>
      <Link to={`/${entity.key}/new`} className="button button-primary"><Icon name="plus" /> New {entity.singular}</Link>
    </div>

    <div className="adm-catbar">
      {groups.length > 0 && <ul className="adm-tabs" aria-label={`Filter ${entity.label.toLowerCase()} by ${entity.groupHeader?.toLowerCase() || 'group'}`}>
        {[['all', rows.length], ...groups].map(([g, n]) => <li key={g}><button type="button" className="adm-tab" aria-pressed={group === g} onClick={() => setGroup(g)}>{g === 'all' ? 'All' : g}<small>{n}</small></button></li>)}
      </ul>}
      <div className="adm-catbar-tools">
        <label className="adm-search"><Icon name="search" /><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={`Search ${entity.label.toLowerCase()}…`} aria-label={`Search ${entity.label.toLowerCase()}`} /></label>
        <FilterMenu f={f} rows={base} />
        <SortMenu f={{ ...f, sorts }} />
        <div className="adm-viewtoggle" role="group" aria-label="Layout">
          {[['list', 'list', 'List view'], ['grid', 'grid', 'Grid view']].map(([v, icon, label]) => <button key={v} type="button" aria-pressed={view === v} aria-label={label} title={label} onClick={() => chooseView(v)}><Icon name={icon} /></button>)}
        </div>
      </div>
    </div>

    <div className="adm-showing">
      <p aria-live="polite">Showing <b>{filtered.length}</b> of {rows.length} {entity.label.toLowerCase()}</p>
      <FilterChips f={f} extra={group !== 'all' ? [{ key: 'group', label: group, clear: () => setGroup('all') }] : []} />
    </div>

    {error && <div className="adm-banner is-error"><span>{error}</span><button className="button button-secondary" type="button" onClick={reload}>Try again</button></div>}
    {loading ? <div className="adm-list">{Array.from({ length: 6 }, (_, i) => <div className="adm-row adm-skeleton" key={i}><span /><span /><span /></div>)}</div>
      : !filtered.length ? <div className="adm-empty"><h2>{rows.length ? 'Nothing matches.' : `No ${entity.label.toLowerCase()} yet.`}</h2><p>{rows.length ? 'Try a different search, tab or filter.' : `Add your first ${entity.singular} to see it here.`}</p>
        {rows.length ? filtersOn && <button className="button button-secondary" type="button" onClick={reset}>Show all</button> : <Link to={`/${entity.key}/new`} className="button button-primary"><Icon name="plus" /> New {entity.singular}</Link>}</div>
      : view === 'grid' ? <ul className="adm-cards" key={`${group}-${f.count}-${f.sort}`}>
        {filtered.map(row => {
          const price = entity.row.price(row, ctx);
          const thumb = entity.row.thumb(row);
          return <li className="adm-card-item" key={row.id}>
            <Link to={`/${entity.key}/${row.id}`} className={`adm-card-media${thumb.contain ? ' is-contain' : ''}${thumb.img ? '' : ' is-empty'}`} tabIndex={-1} aria-hidden="true">
              {thumb.img ? <SiteImg src={thumb.img} alt="" loading="lazy" /> : <span className={thumb.mono ? '' : 'is-name'}>{thumb.text}</span>}
            </Link>
            <div className="adm-card-body">
              <small className="adm-card-group">{entity.row.group(row, ctx)}</small>
              <Link to={`/${entity.key}/${row.id}`} className="adm-card-title">{title(row)}</Link>
              <small className="adm-card-meta">{meta(row)}</small>
              <div className="adm-card-foot"><span className={`adm-price is-${price.kind}`}>{price.label}</span>{pill(row)}</div>
            </div>
            {actions(row)}
          </li>;
        })}
      </ul>
      : <div className="adm-list" role="list" key={`${group}-${f.count}-${f.sort}`}>
        <div className="adm-row adm-row-head" aria-hidden="true"><span /><span>Name</span><span>{entity.groupHeader}</span><span>{entity.priceHeader}</span><span>Status</span><span>Updated</span><span /></div>
        {filtered.map(row => {
          const price = entity.row.price(row, ctx);
          return <div className="adm-row" role="listitem" key={row.id}>
            <Link to={`/${entity.key}/${row.id}`} className="adm-thumb-link" tabIndex={-1} aria-hidden="true"><Thumb thumb={entity.row.thumb(row)} /></Link>
            <div className="adm-row-title"><Link to={`/${entity.key}/${row.id}`}>{title(row)}</Link><small>{meta(row)}</small></div>
            <span className="adm-cell-muted">{entity.row.group(row, ctx)}</span>
            <span className={`adm-price is-${price.kind}`}>{price.label}</span>
            <span>{pill(row)}</span>
            <span className="adm-cell-muted adm-hide-sm">{fmtDate(row.updated_at)}</span>
            {actions(row)}
          </div>;
        })}
      </div>}

    {pendingDelete && <ConfirmDialog title={`Delete “${title(pendingDelete)}”?`} text={`It will be removed from the ${SITES[entity.site].label.toLowerCase()} straight away. This cannot be undone.`} onConfirm={remove} onCancel={() => setPendingDelete(null)} busy={busy} />}
  </>;
}

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------
function toForm(entity, row, ctx) {
  const base = blankOf(entity, ctx);
  const form = { ...base };
  for (const column of columnsOf(entity)) {
    const value = row?.[column];
    form[column] = value === null || value === undefined ? base[column] : value;
  }
  return { ...form, ...(entity.fromRow ? entity.fromRow(row) : {}) };
}

function EditView({ entity, id }) {
  const isNew = id === 'new';
  const titleKey = entity.titleKey;
  const [row, setRow] = useState(null);
  const [form, setForm] = useState(null);
  const [ctx, setCtx] = useState({});
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [loadError, setLoadError] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const initialRef = useRef('');

  useEffect(() => {
    let active = true;
    (async () => {
      const [context, result] = await Promise.all([
        entity.loadContext ? entity.loadContext() : {},
        isNew ? { data: null, error: null } : supabase.from(entity.table).select('*').eq('id', id).maybeSingle(),
      ]);
      if (!active) return;
      setCtx(context);
      if (!isNew && (result.error || !result.data)) { setLoadError(result.error ? friendlyError(result.error) : `This ${entity.singular} no longer exists.`); return; }
      const next = isNew ? blankOf(entity, context) : toForm(entity, result.data, context);
      setRow(result.data); setForm(next);
      initialRef.current = JSON.stringify(next);
    })();
    return () => { active = false; };
  }, [entity, id, isNew]);

  const dirty = form !== null && JSON.stringify(form) !== initialRef.current;
  useEffect(() => {
    leaveGuard = dirty ? () => window.confirm('You have unsaved changes. Leave without saving?') : null;
    const onBeforeUnload = event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => { leaveGuard = null; window.removeEventListener('beforeunload', onBeforeUnload); };
  }, [dirty]);

  const set = (key, value) => { setForm(f => ({ ...f, [key]: value })); setErrors(e => ({ ...e, [key]: undefined })); };
  const setTitle = value => { setForm(f => ({ ...f, [titleKey]: value, slug: slugTouched ? f.slug : slugify(value) })); setErrors(e => ({ ...e, [titleKey]: undefined, slug: undefined })); };
  const setSlug = value => { setSlugTouched(true); set('slug', value); };

  const save = async event => {
    event?.preventDefault();
    if (!form || saving) return;
    const nextErrors = entity.validate(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) { toast('Check the highlighted fields.', 'error'); return; }
    setSaving(true);
    const payload = payloadOf(entity, form);
    const query = isNew ? supabase.from(entity.table).insert(payload) : supabase.from(entity.table).update(payload).eq('id', id);
    const { data, error } = await query.select().single();
    setSaving(false);
    if (error) {
      if (error.code === '23505') setErrors(e => ({ ...e, [/_code_key/.test(error.message) ? 'code' : 'slug']: friendlyError(error) }));
      toast(friendlyError(error), 'error'); return;
    }
    const next = toForm(entity, data, ctx);
    setRow(data); setForm(next); setSlugTouched(true);
    initialRef.current = JSON.stringify(next);
    leaveGuard = null;
    toast(data.status === 'published' ? `Saved and live on the ${SITES[entity.site].label.toLowerCase()}.` : 'Saved as draft.');
    if (affectsSite(entity, row, data)) requestRebuild(entity.site);
    if (isNew) navigate(`/${entity.key}/${data.id}`, { replace: true });
  };

  // Ctrl/Cmd + S saves.
  const saveRef = useRef(save); saveRef.current = save;
  useEffect(() => {
    const onKey = event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); saveRef.current(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const remove = async () => {
    setDeleting(true);
    const { error } = await supabase.from(entity.table).delete().eq('id', id);
    setDeleting(false);
    if (error) { toast(friendlyError(error), 'error'); return; }
    leaveGuard = null;
    toast(`Deleted “${row[titleKey]}”.`);
    if (affectsSite(entity, row)) requestRebuild(entity.site);
    navigate(`/${entity.key}`, { replace: true });
  };

  if (loadError) return <div className="adm-empty"><h2>{loadError}</h2><Link to={`/${entity.key}`} className="button button-secondary">Back to {entity.label.toLowerCase()}</Link></div>;
  if (!form) return <div className="adm-loading" aria-busy="true">Loading…</div>;

  const { Form, Preview } = entity;
  return <form className="adm-editor" onSubmit={save} noValidate>
    <div className="adm-head">
      <div><Link back to={`/${entity.key}`} className="adm-back">← {entity.label}</Link><h1>{isNew ? `New ${entity.singular}` : form[titleKey] || 'Untitled'}</h1></div>
      <div className="adm-head-actions">
        {!isNew && row?.status === 'published' && siteLink(entity.site, entity.publicPath(row, ctx)) && <a className="button button-secondary" href={siteLink(entity.site, entity.publicPath(row, ctx))} target="_blank" rel="noopener noreferrer"><Icon name="external" /> View on {SITES[entity.site].label.toLowerCase()}</a>}
      </div>
    </div>

    <div className="adm-form-grid">
      <div className="adm-form-main">
        <Form {...{ form, set, setForm, errors, ctx, setCtx, isNew, setTitle, setSlug }} />
        {seoOn(entity, form) && SEO_HAS_CONTENT(entity) && <ContentCard form={form} set={set} folder={`${entity.key}/${form.slug || 'draft'}`} />}
        {seoOn(entity, form) && <FaqCard form={form} set={set} />}
      </div>
      <aside className="adm-form-side">
        <section className="adm-card">
          <h2>Publishing</h2>
          <Segmented label="Status" value={form.status} onChange={value => set('status', value)} options={[['draft', 'Draft'], ['published', 'Published']]} />
          <Switch label="Featured" hint={entity.featuredHint || 'Shown first where featured items are highlighted.'} checked={form.featured} onChange={value => set('featured', value)} />
          <Field label="Position" hint="Lower numbers show first."><input type="number" value={form.sort_order} onChange={event => set('sort_order', event.target.value)} /></Field>
          {!isNew && row && <dl className="adm-meta"><div><dt>Created</dt><dd>{fmtDate(row.created_at)}</dd></div><div><dt>Updated</dt><dd>{fmtDate(row.updated_at)}</dd></div></dl>}
        </section>
        {seoOn(entity, form) && <SeoCard kindKey={entity.seo} form={form} set={set} ctx={ctx} />}
        <section className="adm-card adm-preview"><h2>Preview</h2><Preview form={form} ctx={ctx} /></section>
        {!isNew && <button className="adm-delete-link" type="button" onClick={() => setConfirmDelete(true)}><Icon name="trash" /> Delete {entity.singular}</button>}
      </aside>
    </div>

    <div className={`adm-savebar ${dirty || isNew ? 'is-visible' : ''}`}>
      <div className="adm-container adm-savebar-inner">
        <span>{isNew ? `New ${entity.singular}` : 'Unsaved changes'}</span>
        <div>
          <button className="button button-secondary" type="button" onClick={() => navigate(`/${entity.key}`)} disabled={saving}>Cancel</button>
          <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : form.status === 'published' ? 'Save & publish' : 'Save draft'}</button>
        </div>
      </div>
    </div>

    {confirmDelete && <ConfirmDialog title={`Delete “${row[titleKey]}”?`} text={`It will be removed from the ${SITES[entity.site].label.toLowerCase()} straight away. This cannot be undone.`} onConfirm={remove} onCancel={() => setConfirmDelete(false)} busy={deleting} />}
  </form>;
}

// ---------------------------------------------------------------------------
// Root
// ---------------------------------------------------------------------------
export default function AdminApp() {
  const path = useAdminPath();
  const auth = useAdminSession();

  useEffect(() => {
    document.title = 'Admin | Omni Systems';
    let robots = document.querySelector('meta[name="robots"]');
    if (!robots) { robots = document.createElement('meta'); robots.name = 'robots'; document.head.appendChild(robots); }
    robots.content = 'noindex, nofollow';
  }, []);

  const [section = 'dashboard', id, sub] = path.split('/').filter(Boolean);
  const isDashboard = section === 'dashboard';
  const isSearch = section === 'search';
  const isBusiness = section === 'business';
  const isAudience = section === 'audience';
  const isSocial = section === 'social';
  const isBlog = section === 'blog';
  const entity = ENTITIES[section];
  useEffect(() => { if (!entity && !isDashboard && !isSearch && !isBusiness && !isAudience && !isSocial && !isBlog && auth.status === 'admin') navigate('/', { replace: true }); }, [entity, isDashboard, isSearch, isBusiness, isAudience, isSocial, isBlog, auth.status]);

  if (auth.status === 'unconfigured') return <Notice title="Supabase is not connected." text="Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to the environment, then reload." />;
  if (auth.status === 'loading') return <div className="adm-auth"><div className="adm-loading" aria-busy="true">Loading…</div></div>;
  if (auth.status === 'signed-out') return <LoginView />;
  if (auth.status === 'error') return <Notice title="Something went wrong." text={auth.error}><button className="button button-primary adm-block" type="button" onClick={() => window.location.reload()}>Reload</button></Notice>;
  if (auth.status === 'not-admin') return <Notice title="No admin access." text={`${auth.session.user.email} is signed in but is not an admin.`}><button className="button button-primary adm-block" type="button" onClick={() => supabase.auth.signOut()}>Sign out</button></Notice>;
  if (isDashboard) return <AdminShell session={auth.session} entityKey="dashboard"><Dashboard Link={Link} /></AdminShell>;
  if (isSearch) return <AdminShell session={auth.session} entityKey="search"><React.Suspense fallback={<div className="adm-loading" aria-busy="true">Loading…</div>}><SearchPage /></React.Suspense></AdminShell>;
  if (isBusiness) return <AdminShell session={auth.session} entityKey="business"><React.Suspense fallback={<div className="adm-loading" aria-busy="true">Loading…</div>}><BusinessPage /></React.Suspense></AdminShell>;
  if (isAudience) return <AdminShell session={auth.session} entityKey="audience"><React.Suspense fallback={<div className="adm-loading" aria-busy="true">Loading…</div>}><AudiencePage /></React.Suspense></AdminShell>;
  if (isSocial) {
    const socialKey = id === 'calendar' || id === 'accounts' ? `social-${id}` : 'social-posts';
    return <AdminShell session={auth.session} entityKey={socialKey}><Social view={id} Link={Link} navigate={navigate} /></AdminShell>;
  }
  if (isBlog && id === 'newsletter') return <AdminShell session={auth.session} entityKey="blog-newsletter"><React.Suspense fallback={<div className="adm-loading" aria-busy="true">Loading…</div>}><Newsletter view={sub} Link={Link} navigate={navigate} setLeaveGuard={setLeaveGuard} /></React.Suspense></AdminShell>;
  if (isBlog && id === 'subscribers') return <AdminShell session={auth.session} entityKey="blog-subscribers"><React.Suspense fallback={<div className="adm-loading" aria-busy="true">Loading…</div>}><Subscribers Link={Link} /></React.Suspense></AdminShell>;
  if (isBlog) return <AdminShell session={auth.session} entityKey="blog"><React.Suspense fallback={<div className="adm-loading" aria-busy="true">Loading…</div>}><Blog view={id} Link={Link} navigate={navigate} setLeaveGuard={setLeaveGuard} /></React.Suspense></AdminShell>;
  if (!entity) return null;

  return <AdminShell session={auth.session} entityKey={entity.key}>
    <SiteContext.Provider value={entity.site}>
      {id ? <EditView key={`${entity.key}-${id}`} entity={entity} id={id} /> : <ListView key={entity.key} entity={entity} />}
    </SiteContext.Provider>
  </AdminShell>;
}

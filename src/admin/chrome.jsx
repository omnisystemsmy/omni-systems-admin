// Admin chrome: the navigation list, the global search (Ctrl/⌘ K) and the notification bell.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Icon } from '../ui/shared';
import { ENTITIES, GROUPS } from './entities';
import { PLATFORMS } from './social/platforms';

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------
export const NAV_ICONS = {
  'website-services': 'layers', 'website-categories': 'tag', 'website-products': 'star', 'website-portfolio': 'folder', 'website-about': 'globe', 'website-team': 'users',
  resources: 'book', courses: 'play', apps: 'phone', services: 'layers',
  projects: 'folder', experiences: 'briefcase', skills: 'code', achievements: 'award', about: 'user', resumes: 'file', updates: 'message',
};
export const NAV = [
  { label: 'Overview', items: [['dashboard', '/', 'Dashboard', 'grid']] },
  { label: 'Blog', items: [['blog', '/blog', 'Articles', 'file'], ['blog-newsletter', '/blog/newsletter', 'Newsletter', 'mail'], ['blog-subscribers', '/blog/subscribers', 'Subscribers', 'users']] },
  { label: 'Social', items: [['social-posts', '/social', 'Posts', 'send'], ['social-calendar', '/social/calendar', 'Calendar', 'calendar'], ['social-accounts', '/social/accounts', 'Accounts', 'users']] },
  ...GROUPS.map(group => ({
    label: group.label,
    items: [
      ...group.entities.map(key => [key, `/${key}`, ENTITIES[key].label, NAV_ICONS[key] || 'file']),
      ...(group.key === 'portfolio' ? [['pages', '/pages', 'Page SEO', 'search']] : []),
    ],
  })),
];

function ago(value) {
  const diff = Date.now() - new Date(value).getTime();
  const future = diff < 0;
  const m = Math.round(Math.abs(diff) / 60000);
  const text = m < 1 ? 'now' : m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
  return text === 'now' ? 'just now' : future ? `in ${text}` : `${text} ago`;
}

const norm = text => String(text || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

// ---------------------------------------------------------------------------
// Global search: pages, "new" actions, every content row and social post.
// ---------------------------------------------------------------------------
async function loadIndex() {
  const content = await Promise.all(Object.values(ENTITIES).map(async entity => {
    const { data, error } = await supabase.from(entity.table).select(`id, ${entity.titleKey}, slug, status`).limit(1000);
    if (error) return [];
    return data.map(row => ({
      id: `${entity.key}-${row.id}`, group: entity.label, icon: NAV_ICONS[entity.key] || 'file',
      title: row[entity.titleKey] || 'Untitled', sub: `${entity.singular} · ${row.status}`, to: `/${entity.key}/${row.id}`,
      text: norm(`${row[entity.titleKey]} ${row.slug}`),
    }));
  }));
  const { data: posts } = await supabase.from('social_posts').select('id, body, status, scheduled_at').limit(500);
  const social = (posts || []).map(post => ({
    id: `post-${post.id}`, group: 'Social posts', icon: 'send',
    title: (post.body || 'No text').replace(/\s+/g, ' ').slice(0, 90), sub: post.status === 'draft' ? 'Draft' : `Scheduled ${new Date(post.scheduled_at).toLocaleDateString('en-MY', { day: 'numeric', month: 'short' })}`,
    to: `/social/${post.id}`, text: norm(post.body),
  }));
  const { data: articles } = await supabase.from('blog_posts').select('id, lang, title, slug, status, focus_keyword').limit(1000);
  const blog = (articles || []).map(article => ({
    id: `article-${article.id}`, group: 'Articles', icon: 'file',
    title: article.title || 'Untitled', sub: `Article · ${article.lang === 'ms' ? 'Malay' : 'English'} · ${article.status}`, to: `/blog/${article.id}`,
    text: norm(`${article.title} ${article.slug} ${article.focus_keyword || ''}`),
  }));
  return [...content.flat(), ...blog, ...social];
}

const PAGES = NAV.flatMap(section => section.items.map(([key, to, label, icon]) => ({ id: `page-${key}`, group: 'Go to', icon, title: label, sub: section.label, to, text: norm(`${label} ${section.label}`) })));
const ACTIONS = [
  { id: 'new-article', group: 'Create', icon: 'plus', title: 'New article', sub: 'Blog', to: '/blog/new', text: 'new blog article post write create english' },
  { id: 'new-article-ms', group: 'Create', icon: 'plus', title: 'New Malay article', sub: 'Blog', to: '/blog/new?lang=ms', text: 'new blog article post write create malay melayu bm' },
  { id: 'new-post', group: 'Create', icon: 'plus', title: 'New social post', sub: 'Social', to: '/social/new', text: 'new social post create' },
  ...Object.values(ENTITIES).map(entity => ({ id: `new-${entity.key}`, group: 'Create', icon: 'plus', title: `New ${entity.singular}`, sub: entity.label, to: `/${entity.key}/new`, text: norm(`new ${entity.singular} ${entity.label} create`) })),
];

export function CommandPalette({ open, onClose, navigate }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(null);
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    setQuery(''); setActive(0);
    setTimeout(() => inputRef.current?.focus(), 0);
    loadIndex().then(setIndex, () => setIndex([]));
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  const results = useMemo(() => {
    const q = norm(query.trim());
    if (!q) return [...PAGES, ...ACTIONS.slice(0, 3)];
    const words = q.split(/\s+/);
    const match = item => words.every(word => item.text.includes(word));
    const score = item => (norm(item.title).startsWith(q) ? 0 : 1);
    const groups = {};
    for (const item of [...PAGES, ...ACTIONS, ...(index || [])]) {
      if (!match(item)) continue;
      (groups[item.group] ||= []).push(item);
    }
    return Object.values(groups).flatMap(list => list.sort((a, b) => score(a) - score(b)).slice(0, 6));
  }, [query, index]);

  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active]);

  if (!open) return null;
  const go = item => { onClose(); navigate(item.to); };
  const onKey = event => {
    if (event.key === 'ArrowDown') { event.preventDefault(); setActive(i => Math.min(results.length - 1, i + 1)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(i => Math.max(0, i - 1)); }
    else if (event.key === 'Enter' && results[active]) { event.preventDefault(); go(results[active]); }
    else if (event.key === 'Escape') { event.preventDefault(); onClose(); }
  };

  let lastGroup = '';
  return <div className="adm-cmd-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="adm-cmd" role="dialog" aria-modal="true" aria-label="Search">
      <div className="adm-cmd-input">
        <Icon name="search" />
        <input ref={inputRef} value={query} onChange={event => setQuery(event.target.value)} onKeyDown={onKey} placeholder="Search pages, content and posts…"
          role="combobox" aria-expanded="true" aria-controls="adm-cmd-list" aria-activedescendant={results[active] ? `cmd-${results[active].id}` : undefined} aria-autocomplete="list" />
        <kbd>Esc</kbd>
      </div>
      <ul className="adm-cmd-list" id="adm-cmd-list" role="listbox" ref={listRef}>
        {results.map((item, i) => {
          const head = item.group !== lastGroup ? item.group : null;
          lastGroup = item.group;
          return <React.Fragment key={item.id}>
            {head && <li className="adm-cmd-group" role="presentation">{head}</li>}
            <li id={`cmd-${item.id}`} role="option" aria-selected={i === active} className={i === active ? 'active' : ''}
              onMouseMove={() => setActive(i)} onClick={() => go(item)}>
              <span className="adm-cmd-icon"><Icon name={item.icon} /></span>
              <span className="adm-cmd-text"><b>{item.title}</b><small>{item.sub}</small></span>
              {i === active && <Icon name="arrow" />}
            </li>
          </React.Fragment>;
        })}
        {!results.length && <li className="adm-cmd-empty" role="presentation">{index ? `Nothing matches “${query}”.` : 'Loading…'}</li>}
      </ul>
      <div className="adm-cmd-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div>
    </div>
  </div>;
}

// ---------------------------------------------------------------------------
// Notifications: visitor actions on both sites, social results, and accounts that need a reconnect.
// "Seen" is remembered in this browser; the badge counts what came in since the panel was last opened.
// ---------------------------------------------------------------------------
const SEEN_KEY = 'ya-admin-notif-seen';
const EVENT_TEXT = {
  download: ['download', 'Downloaded'], buy_click: ['tag', 'Buy button clicked'], app_open: ['phone', 'App opened'],
  enquiry_click: ['message', 'WhatsApp enquiry'], resume_download: ['file', 'Resume downloaded'], contact_submit: ['mail', 'Contact form sent'],
  newsletter_signup: ['mail', 'Newsletter sign-up'],
};

async function loadNotifications() {
  const [events, targets, accounts] = await Promise.all([
    supabase.from('site_events').select('site, event, item_title, item_slug, created_at').in('event', Object.keys(EVENT_TEXT)).order('created_at', { ascending: false }).limit(25),
    supabase.from('social_post_targets').select('id, post_id, platform, status, error, updated_at, post:social_posts(body)').in('status', ['published', 'failed']).order('updated_at', { ascending: false }).limit(20),
    supabase.from('social_accounts').select('id, platform, name, status, token_expires_at'),
  ]);
  const activity = [
    ...(events.data || []).map((e, i) => ({
      id: `e-${e.created_at}-${i}`, at: e.created_at, icon: EVENT_TEXT[e.event][0], to: '/',
      title: EVENT_TEXT[e.event][1], text: [e.item_title || e.item_slug, e.site === 'hub' ? 'Hub' : 'Portfolio'].filter(Boolean).join(' · '),
    })),
    ...(targets.data || []).map(t => ({
      id: `t-${t.id}`, at: t.updated_at, icon: t.status === 'failed' ? 'alert' : 'send', to: `/social/${t.post_id}`, bad: t.status === 'failed',
      title: t.status === 'failed' ? `Failed on ${PLATFORMS[t.platform]?.label || t.platform}` : `Posted to ${PLATFORMS[t.platform]?.label || t.platform}`,
      text: t.status === 'failed' ? t.error || '' : (t.post?.body || '').replace(/\s+/g, ' ').slice(0, 80),
    })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 30);
  const soon = Date.now() + 10 * 86400000;
  const attention = (accounts.data || []).filter(a => a.status !== 'connected' || (a.token_expires_at && new Date(a.token_expires_at).getTime() < soon)).map(a => ({
    id: `a-${a.id}`, icon: 'clock', to: '/social/accounts', bad: true,
    title: `Reconnect ${a.name}`,
    text: `${PLATFORMS[a.platform]?.label || a.platform} · ${a.status !== 'connected' || new Date(a.token_expires_at) < Date.now() ? 'sign-in expired' : `sign-in ends ${ago(a.token_expires_at)}`}`,
  }));
  return { activity, attention };
}

export function Notifications({ Link }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ activity: [], attention: [] });
  const [seen, setSeen] = useState(() => Number(localStorage.getItem(SEEN_KEY) || 0));
  const [seenBefore, setSeenBefore] = useState(seen);
  const ref = useRef(null);

  const refresh = useCallback(() => { loadNotifications().then(setData, () => {}); }, []);
  useEffect(() => {
    refresh();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 60000);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = event => { if (!ref.current?.contains(event.target)) setOpen(false); };
    const onKey = event => { if (event.key === 'Escape') { setOpen(false); ref.current?.querySelector('button')?.focus(); } };
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const unread = data.activity.filter(item => new Date(item.at).getTime() > seen).length + data.attention.length;
  const toggle = () => {
    if (!open) {
      refresh();
      setSeenBefore(seen);
      const now = Date.now();
      localStorage.setItem(SEEN_KEY, String(now));
      setSeen(now);
    }
    setOpen(!open);
  };
  const item = entry => <li key={entry.id} onClick={() => setOpen(false)} className={`${entry.bad ? 'is-bad' : ''}${entry.at && new Date(entry.at).getTime() > seenBefore ? ' is-new' : ''}`}>
    <Link to={entry.to}>
      <span className="adm-notif-icon"><Icon name={entry.icon} /></span>
      <span className="adm-notif-text"><b>{entry.title}</b>{entry.text && <small>{entry.text}</small>}</span>
      {entry.at && <time dateTime={entry.at}>{ago(entry.at)}</time>}
    </Link>
  </li>;

  return <div className="adm-notif" ref={ref}>
    <button type="button" className="adm-icon-btn adm-notif-btn" onClick={toggle} aria-haspopup="dialog" aria-expanded={open} aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'} title="Notifications">
      <Icon name="bell" />{unread > 0 && <span className="adm-notif-badge" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
    </button>
    {open && <div className="adm-notif-panel" role="dialog" aria-label="Notifications">
      <div className="adm-notif-head"><b>Notifications</b><button type="button" className="adm-link-btn" onClick={refresh}>Refresh</button></div>
      <div className="adm-notif-body">
        {data.attention.length > 0 && <><p className="adm-notif-label">Needs attention</p><ul>{data.attention.map(item)}</ul></>}
        <p className="adm-notif-label">Activity</p>
        {data.activity.length ? <ul>{data.activity.map(item)}</ul> : <p className="adm-notif-empty">Nothing yet. Downloads, enquiries, contact forms and social posts show up here.</p>}
      </div>
    </div>}
  </div>;
}

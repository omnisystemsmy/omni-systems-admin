// Social section: /social (posts), /social/new and /social/<id> (composer), /social/calendar, /social/accounts.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Icon } from '../../ui/shared';
import { ConfirmDialog, friendlyError, toast } from '../controls';
import { FilterChips, FilterMenu, SortMenu, byDate, byNum, byText, useListFilters, useSessionState, yesNo } from '../filters';
import Composer, { Avatar } from './Composer';
import DeleteDialog from './DeleteDialog';
import { PLATFORMS, PROVIDERS, PlatformIcon } from './platforms';
import { STATE_LABEL, functionError, isEditable, postState, publishNow, retryFailed, useSocial } from './data';
import './social.css';

const fmtWhen = value => new Intl.DateTimeFormat('en-MY', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
const fmtTime = value => new Intl.DateTimeFormat('en-MY', { hour: 'numeric', minute: '2-digit' }).format(new Date(value));
const excerpt = (text, n = 140) => { const chars = [...(text || '').replace(/\s+/g, ' ').trim()]; return chars.length > n ? `${chars.slice(0, n).join('')}…` : chars.join(''); };
const dayKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

function StatePill({ state }) {
  return <span className={`adm-pill soc-state is-${state}`}>{STATE_LABEL[state]}</span>;
}

function TargetIcons({ post }) {
  return <span className="soc-targets">{(post.targets || []).map(t => <span key={t.id} className={`soc-target is-${t.status}`} title={`${PLATFORMS[t.platform]?.label}: ${t.status}${t.error ? ` — ${t.error}` : ''}`}>
    <PlatformIcon platform={t.platform} />
    {t.status === 'failed' && <i aria-hidden="true">!</i>}
    {t.status === 'published' && <i aria-hidden="true"><Icon name="check" /></i>}
    <span className="sr-only">{PLATFORMS[t.platform]?.label} {t.status}</span>
  </span>)}</span>;
}

function SectionHead({ title, Link }) {
  return <>
    <div className="adm-head">
      <div><p className="eyebrow">Social</p><h1>{title}</h1></div>
      <div className="adm-head-actions"><Link to="/social/new" className="button button-primary"><Icon name="plus" /> New post</Link></div>
    </div>
  </>;
}

// Filters shared by Posts and Calendar: search, platform, label (labels need migration 800), media, thread and dates.
const mediaKinds = post => { const kinds = [...new Set((post.media || []).map(m => (m.type === 'video' ? 'video' : 'image')))]; return kinds.length ? kinds : ['none']; };
const SOCIAL_SORTS = [
  { value: 'auto', label: 'Smart order', hint: 'soonest first when upcoming', icon: 'spark', group: 'Order' },
  { value: 'when', label: 'Post time, soonest', icon: 'calendar', group: 'Post time' },
  { value: 'when-late', label: 'Post time, latest', icon: 'calendar', group: 'Post time' },
  { value: 'created', label: 'Newest first', hint: 'created', icon: 'plus', group: 'Created' },
  { value: 'created-old', label: 'Oldest first', hint: 'created', icon: 'plus', group: 'Created' },
  { value: 'updated', label: 'Recently edited', icon: 'clock', group: 'Created' },
  { value: 'az', label: 'Text, A to Z', icon: 'arrow', group: 'Text' },
  { value: 'za', label: 'Text, Z to A', icon: 'arrow', group: 'Text' },
  { value: 'platforms', label: 'Most platforms', icon: 'share', group: 'Text' },
];
const SOCIAL_SORT_BY = {
  when: byDate(r => r.post.scheduled_at, 1), 'when-late': byDate(r => r.post.scheduled_at),
  created: byDate(r => r.post.created_at), 'created-old': byDate(r => r.post.created_at, 1), updated: byDate(r => r.post.updated_at),
  az: byText(r => r.post.body), za: (a, b) => byText(r => r.post.body)(b, a),
  platforms: byNum(r => new Set((r.post.targets || []).map(t => t.platform)).size),
};

function useFilters(posts, { dates = true } = {}) {
  const [query, setQuery] = useSessionState(dates ? 'social:query' : 'calendar:query', '');
  const defs = useMemo(() => {
    const labels = [...new Set(posts.flatMap(p => p.labels || []))].sort();
    return [
      { key: 'platform', label: 'Platform', icon: 'share', type: 'options', get: post => (post.targets || []).map(t => t.platform), options: Object.keys(PLATFORMS).map(p => ({ value: p, label: PLATFORMS[p].label })) },
      { key: 'label', label: 'Label', icon: 'tag', type: 'options', get: post => post.labels || [], options: labels.map(l => ({ value: l, label: l })) },
      ...(dates ? [{ key: 'date', label: 'Date', icon: 'calendar', type: 'date', future: true, fields: [
        { value: 'when', label: 'Post time', get: post => post.scheduled_at },
        { value: 'created', label: 'Created', get: post => post.created_at },
        { value: 'updated', label: 'Edited', get: post => post.updated_at },
      ] }] : []),
      { key: 'media', label: 'Media', icon: 'image', type: 'options', get: mediaKinds, options: [{ value: 'image', label: 'Images' }, { value: 'video', label: 'Video' }, { value: 'none', label: 'Text only' }] },
      yesNo('thread', 'Thread', post => (post.targets || []).some(t => t.options?.thread?.length), ['Thread', 'Single post'], 'list'),
      { key: 'length', label: 'Length', icon: 'message', type: 'range', unit: 'characters', step: 50, get: post => [...(post.body || '')].length },
    ];
  }, [posts, dates]);
  const f = useListFilters(defs, { sortKey: 'adm-sort:social', sorts: SOCIAL_SORTS, defaultSort: 'auto', persistKey: dates ? 'social' : 'calendar' });
  const q = query.trim().toLowerCase();
  const searched = useMemo(() => (q ? posts.filter(post => `${post.body} ${(post.labels || []).join(' ')}`.toLowerCase().includes(q)) : posts), [posts, q]);
  const kept = useMemo(() => new Set(f.apply(searched).map(post => post.id)), [f.apply, searched]); // eslint-disable-line react-hooks/exhaustive-deps
  const keep = useCallback(post => kept.has(post.id), [kept]);
  const reset = () => { f.clearAll(); setQuery(''); };
  const bar = ({ search, sort } = {}) => <div className="soc-filters">
    {search && <label className="soc-picker-search"><Icon name="search" /><input type="search" placeholder="Search posts" value={query} onChange={event => setQuery(event.target.value)} aria-label="Search posts" /></label>}
    <FilterMenu f={f} rows={searched} />
    {sort && <SortMenu f={f} />}
  </div>;
  const chips = n => (f.count ? <div className="adm-showing"><p aria-live="polite">{n == null ? <>Showing <b>{kept.size}</b> of {posts.length} posts</> : <>Showing <b>{n}</b> posts</>}</p><FilterChips f={f} /></div> : null);
  return { keep, bar, chips, f, reset, on: f.count > 0 || Boolean(q) };
}

function Labels({ post }) {
  return post.labels?.length ? <span className="soc-labels">{post.labels.map(l => <span key={l} className="soc-label">{l}</span>)}</span> : null;
}

// ---------------------------------------------------------------------------
// Posts
// ---------------------------------------------------------------------------
const FILTERS = [['upcoming', 'Upcoming'], ['published', 'Published'], ['draft', 'Drafts'], ['failed', 'Failed'], ['all', 'All']];
const inFilter = (filter, state) => filter === 'all'
  || (filter === 'upcoming' && (state === 'scheduled' || state === 'publishing'))
  || (filter === 'published' && (state === 'published' || state === 'partial'))
  || (filter === 'draft' && state === 'draft')
  || (filter === 'failed' && (state === 'failed' || state === 'partial'));

function Posts({ social, Link }) {
  const [filter, setFilter] = useSessionState('social:show', 'upcoming', new URLSearchParams(window.location.search).get('show') || undefined);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState('');
  const filters = useFilters(social.posts);
  const rows = useMemo(() => {
    const list = social.posts.filter(filters.keep).map(post => ({ post, state: postState(post) })).filter(row => inFilter(filter, row.state));
    // Smart order: upcoming soonest first, everything else newest first (as loaded).
    const by = filters.f.sort === 'auto' ? (filter === 'upcoming' ? SOCIAL_SORT_BY.when : null) : SOCIAL_SORT_BY[filters.f.sort];
    return by ? list.sort(by) : list;
  }, [social.posts, filter, filters.keep, filters.f.sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => Object.fromEntries(FILTERS.map(([key]) => [key, social.posts.filter(post => inFilter(key, postState(post))).length])), [social.posts]);

  async function act(kind, post) {
    setBusy(`${kind}-${post.id}`);
    try {
      if (kind === 'retry') { await retryFailed(post); publishNow(post.id).then(social.reload, e => toast(e.message, 'error')); toast('Trying again…'); }
      if (kind === 'now') {
        const { error } = await supabase.from('social_posts').update({ status: 'scheduled', scheduled_at: new Date().toISOString() }).eq('id', post.id);
        if (error) throw error;
        publishNow(post.id).then(social.reload, e => toast(e.message, 'error'));
        toast('Posting now…');
      }
      await social.reload();
    } catch (error) {
      toast(friendlyError(error), 'error');
    } finally {
      setBusy('');
    }
  }

  return <>
    <SectionHead title="Posts" Link={Link} />
    <div className="adm-toolbar">
      <div className="adm-seg soc-filter" role="radiogroup" aria-label="Show">
        {FILTERS.map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={filter === key} className={filter === key ? 'active' : ''} onClick={() => setFilter(key)}>{label} <small>{counts[key]}</small></button>)}
      </div>
      {filters.bar({ search: true, sort: true })}
    </div>
    {filters.chips(rows.length)}
    {rows.length ? <div className="adm-list soc-list">
      {rows.map(({ post, state }) => {
        const first = post.media?.[0];
        const canPostNow = (state === 'draft' || state === 'scheduled') && (post.targets || []).length > 0;
        return <div className="soc-row" key={post.id}>
          <Link to={`/social/${post.id}`} className="adm-thumb soc-thumb" tabIndex={-1} aria-hidden="true">
            {first ? (first.type === 'video' && !first.cover_url ? <video src={`${first.url}#t=0.5`} muted preload="metadata" /> : <img src={first.cover_url || first.url} alt="" loading="lazy" />) : <Icon name="message" />}
            {post.media?.length > 1 && <span>{post.media.length}</span>}
          </Link>
          <div className="adm-row-title">
            <Link to={`/social/${post.id}`}>{excerpt(post.body) || <em className="soc-muted">No text</em>}</Link>
            <small>{state === 'draft' ? `Draft${post.scheduled_at ? ` · for ${fmtWhen(post.scheduled_at)}` : ''}`
              : state === 'published' || state === 'partial' || state === 'failed' ? fmtWhen(post.scheduled_at)
              : state === 'publishing' ? 'Posting now…' : `Goes out ${fmtWhen(post.scheduled_at)}`}
              {(post.targets || []).some(t => t.options?.thread?.length) && <> · thread</>}</small>
            <Labels post={post} />
          </div>
          <TargetIcons post={post} />
          <StatePill state={state} />
          <div className="adm-row-actions">
            {canPostNow && <button type="button" className="adm-icon-btn" title="Post now" disabled={!!busy} onClick={() => act('now', post)}><Icon name="arrow" /><span className="sr-only">Post now</span></button>}
            {(state === 'failed' || state === 'partial') && <button type="button" className="adm-icon-btn" title="Retry failed" disabled={!!busy} onClick={() => act('retry', post)}><Icon name="activity" /><span className="sr-only">Retry failed</span></button>}
            <Link to={`/social/new?copy=${post.id}`} className="adm-icon-btn" title="Duplicate"><Icon name="copy" /><span className="sr-only">Duplicate</span></Link>
            {state !== 'publishing' && <button type="button" className="adm-icon-btn" title="Delete" onClick={() => setConfirm(post)}><Icon name="trash" /><span className="sr-only">Delete</span></button>}
          </div>
        </div>;
      })}
    </div> : <div className="adm-empty">
      <h2>{social.posts.length ? 'Nothing here.' : 'No posts yet.'}</h2>
      {social.posts.length && filters.on ? <><p>No post fits these filters.</p><button type="button" className="button button-secondary" onClick={filters.reset}>Clear all filters</button></> : <>
      <p>{social.accounts.length ? 'Write a post once and send it to every account you pick.' : 'Connect your accounts first, then write your first post.'}</p>
      <Link to={social.accounts.length ? '/social/new' : '/social/accounts'} className="button button-primary"><Icon name="plus" /> {social.accounts.length ? 'New post' : 'Connect accounts'}</Link></>}
    </div>}
    {confirm && <DeleteDialog post={confirm} onClose={() => setConfirm(null)} onDeleted={() => { setConfirm(null); social.reload(); }} />}
  </>;
}

// ---------------------------------------------------------------------------
// Calendar: month grid (agenda list on phones). Drag a post to another day to move it; the time stays.
// ---------------------------------------------------------------------------
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function Calendar({ social, Link, navigate }) {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [dragId, setDragId] = useState(null);
  const [overDay, setOverDay] = useState(null);
  const today = dayKey(new Date());
  const filters = useFilters(social.posts, { dates: false });

  const byDay = useMemo(() => {
    const map = {};
    for (const post of social.posts) {
      if (!post.scheduled_at || !filters.keep(post)) continue;
      const key = dayKey(new Date(post.scheduled_at));
      (map[key] ||= []).push({ post, state: postState(post) });
    }
    Object.values(map).forEach(list => list.sort((a, b) => new Date(a.post.scheduled_at) - new Date(b.post.scheduled_at)));
    return map;
  }, [social.posts, filters.keep]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = new Date(month);
  start.setDate(1 - ((month.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  const label = new Intl.DateTimeFormat('en-MY', { month: 'long', year: 'numeric' }).format(month);
  const shift = n => setMonth(m => new Date(m.getFullYear(), m.getMonth() + n, 1));
  const agenda = days.filter(d => d.getMonth() === month.getMonth() && byDay[dayKey(d)]);

  async function moveTo(postId, date) {
    setDragId(null); setOverDay(null);
    const post = social.posts.find(p => p.id === postId);
    if (!post || !isEditable(post)) { toast('Posts that already went out cannot be moved.', 'error'); return; }
    const from = new Date(post.scheduled_at);
    const to = new Date(date.getFullYear(), date.getMonth(), date.getDate(), from.getHours(), from.getMinutes());
    if (dayKey(to) === dayKey(from)) return;
    if (to < Date.now()) { toast('That time has passed. Open the post to pick a new time.', 'error'); return; }
    const { error } = await supabase.from('social_posts').update({ scheduled_at: to.toISOString() }).eq('id', postId);
    if (error) { toast(friendlyError(error), 'error'); return; }
    toast(`Moved to ${fmtWhen(to)}.`);
    social.reload();
  }

  const chip = ({ post, state }) => <Link key={post.id} to={`/social/${post.id}`} className={`soc-cal-chip is-${state}`} draggable={isEditable(post)}
    onDragStart={event => { setDragId(post.id); event.dataTransfer.setData('text/plain', post.id); event.dataTransfer.effectAllowed = 'move'; }}
    onDragEnd={() => { setDragId(null); setOverDay(null); }}
    title={`${fmtWhen(post.scheduled_at)} · ${STATE_LABEL[state]}${post.labels?.length ? ` · ${post.labels.join(', ')}` : ''}`}>
    {post.media?.[0] && <span className="soc-cal-thumb">{post.media[0].type === 'video' ? (post.media[0].cover_url ? <img src={post.media[0].cover_url} alt="" loading="lazy" /> : <video src={`${post.media[0].url}#t=0.5`} muted preload="metadata" />) : <img src={post.media[0].url} alt="" loading="lazy" />}</span>}
    <b>{fmtTime(post.scheduled_at)}</b>
    <span className="soc-cal-icons">{[...new Set((post.targets || []).map(t => t.platform))].map(p => <PlatformIcon key={p} platform={p} />)}</span>
    <span className="soc-cal-text">{excerpt(post.body, 40) || 'No text'}</span>
    <span className="sr-only">{STATE_LABEL[state]}</span>
  </Link>;

  return <>
    <SectionHead title="Calendar" Link={Link} />
    <div className="soc-cal-bar">
      <div className="soc-cal-nav">
        <button type="button" className="adm-icon-btn" onClick={() => shift(-1)} aria-label="Previous month"><span aria-hidden="true">‹</span></button>
        <h2>{label}</h2>
        <button type="button" className="adm-icon-btn" onClick={() => shift(1)} aria-label="Next month"><span aria-hidden="true">›</span></button>
      </div>
      {filters.bar()}
      <button type="button" className="button button-secondary" onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }}>Today</button>
    </div>
    {filters.chips()}
    <div className="soc-cal-legend" aria-hidden="true">{['draft', 'scheduled', 'published', 'failed'].map(k => <span key={k} className={`is-${k}`}><i />{STATE_LABEL[k]}</span>)}</div>
    <p className="soc-muted soc-cal-hint">Drag a post to another day to move it (the time stays). To change the time, open the post.</p>

    <div className="soc-cal" role="grid" aria-label={label}>
      <div className="soc-cal-row soc-cal-week" role="row">{WEEKDAYS.map(d => <span key={d} role="columnheader">{d}</span>)}</div>
      {Array.from({ length: 6 }, (_, w) => <div className="soc-cal-row" role="row" key={w}>
        {days.slice(w * 7, w * 7 + 7).map(date => {
          const key = dayKey(date);
          const list = byDay[key] || [];
          const outside = date.getMonth() !== month.getMonth();
          const past = key < today;
          return <div key={key} role="gridcell" className={`soc-cal-day${outside ? ' is-outside' : ''}${key === today ? ' is-today' : ''}${overDay === key ? ' is-over' : ''}`}
            onDragOver={event => { if (dragId && !past) { event.preventDefault(); setOverDay(key); } }}
            onDragLeave={() => setOverDay(d => (d === key ? null : d))}
            onDrop={event => { event.preventDefault(); moveTo(event.dataTransfer.getData('text/plain') || dragId, date); }}>
            <div className="soc-cal-date"><span>{date.getDate()}</span>
              {!past && <button type="button" className="soc-cal-add" onClick={() => navigate(`/social/new?date=${key}`)} aria-label={`New post on ${key}`}><Icon name="plus" /></button>}
            </div>
            {list.slice(0, 3).map(chip)}
            {list.length > 3 && <Link to={`/social?show=all`} className="soc-cal-more">+{list.length - 3} more</Link>}
          </div>;
        })}
      </div>)}
    </div>

    <div className="soc-agenda">
      {agenda.length ? agenda.map(date => <section key={dayKey(date)}>
        <h3>{new Intl.DateTimeFormat('en-MY', { weekday: 'long', day: 'numeric', month: 'short' }).format(date)}</h3>
        {byDay[dayKey(date)].map(chip)}
      </section>) : <p className="soc-muted">Nothing scheduled in {label}.</p>}
    </div>
  </>;
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------
function expiryText(account) {
  if (account.status === 'expired') return { text: 'Sign-in expired. Reconnect.', warn: true };
  if (account.status === 'error') return { text: account.status_detail || 'Error. Reconnect.', warn: true };
  if (!account.token_expires_at) return { text: 'Connected', warn: false };
  const days = Math.floor((new Date(account.token_expires_at) - Date.now()) / 86400000);
  if (days < 0) return { text: 'Sign-in expired. Reconnect.', warn: true };
  return { text: days <= 10 ? `Reconnect within ${days} ${days === 1 ? 'day' : 'days'}` : `Connected · renews by ${new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short' }).format(new Date(account.token_expires_at))}`, warn: days <= 10 };
}

function Accounts({ social, Link }) {
  const [busy, setBusy] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [banner, setBanner] = useState(null);
  const callback = 'https://admin.yusufaiman.me/oauth/callback';

  // Coming back from a provider: ?connected=meta&count=2 or ?error=…
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('error')) setBanner({ kind: 'error', text: params.get('error') });
    else if (params.get('connected')) {
      const provider = PROVIDERS.find(p => p.key === params.get('connected'));
      const count = Number(params.get('count') || 0);
      setBanner({ kind: 'ok', text: `${provider?.title || 'Account'} connected${count > 1 ? ` (${count} accounts)` : ''}.` });
    }
    if (params.toString()) window.history.replaceState({}, '', '/social/accounts');
  }, []);

  async function connect(provider) {
    setBusy(provider);
    const { data, error } = await supabase.functions.invoke('social-connect', { body: { provider } });
    if (error || !data?.url) {
      setBusy('');
      setBanner({ kind: 'error', text: error ? await functionError(error) : 'No sign-in address came back.' });
      return;
    }
    window.location.href = data.url;
  }

  async function disconnect(account) {
    setBusy(`remove-${account.id}`);
    const { error } = await supabase.from('social_accounts').delete().eq('id', account.id);
    setBusy('');
    if (error) { toast(friendlyError(error), 'error'); return; }
    setConfirm(null);
    toast(`${account.name} disconnected.`);
    social.reload();
  }

  return <>
    <SectionHead title="Accounts" Link={Link} />
    {banner && <div className={`adm-banner soc-banner is-${banner.kind}`} role={banner.kind === 'error' ? 'alert' : 'status'}>
      <span>{banner.text}</span><button type="button" className="adm-icon-btn" onClick={() => setBanner(null)} aria-label="Dismiss"><Icon name="close" /></button>
    </div>}
    <div className="soc-providers">
      {PROVIDERS.map(provider => {
        const list = social.accounts.filter(a => provider.platforms.includes(a.platform));
        return <section className="adm-card soc-provider" key={provider.key}>
          <div className="soc-provider-head">
            <span className="soc-provider-icons">{provider.platforms.map(p => <PlatformIcon key={p} platform={p} />)}</span>
            <div><h3>{provider.title}</h3><p>{provider.note}</p></div>
          </div>
          {list.length > 0 && <ul className="soc-accounts">{list.map(account => {
            const status = expiryText(account);
            return <li key={account.id}>
              <Avatar account={account} size={34} />
              <span><b>{account.name}</b><small>{[PLATFORMS[account.platform].label, account.handle].filter(Boolean).join(' · ')}</small>
                <small className={status.warn ? 'soc-warn' : ''}>{status.warn && <Icon name="clock" />} {status.text}</small></span>
              {account.profile_url && <a className="adm-icon-btn" href={account.profile_url} target="_blank" rel="noopener noreferrer" title="Open profile"><Icon name="external" /><span className="sr-only">Open profile</span></a>}
              <button type="button" className="adm-icon-btn" title="Disconnect" onClick={() => setConfirm(account)}><Icon name="trash" /><span className="sr-only">Disconnect {account.name}</span></button>
            </li>;
          })}</ul>}
          <button type="button" className={`button ${list.length ? 'button-secondary' : 'button-primary'}`} disabled={!!busy} onClick={() => connect(provider.key)}>
            <Icon name="link" /> {busy === provider.key ? 'Opening…' : list.length ? 'Reconnect or add' : 'Connect'}
          </button>
        </section>;
      })}
    </div>
    <details className="adm-card soc-setup">
      <summary>Setting up the apps</summary>
      <p>Each platform needs a free developer app before Connect works. Steps: <code>docs/social-setup.md</code> in the admin repo.</p>
      <p>Redirect URI for every app:</p>
      <div className="adm-input-wrap"><input readOnly value={callback} aria-label="Redirect URI" onFocus={event => event.target.select()} />
        <button type="button" className="adm-input-btn" onClick={() => navigator.clipboard?.writeText(callback).then(() => toast('Copied.'))} aria-label="Copy redirect URI"><Icon name="copy" /></button></div>
    </details>
    {confirm && <ConfirmDialog title={`Disconnect ${confirm.name}?`} text="Its saved sign-in is deleted. Scheduled posts for it will fail until you connect it again. Posts already on the platform stay." confirmLabel="Disconnect"
      busy={busy === `remove-${confirm.id}`} onCancel={() => setConfirm(null)} onConfirm={() => disconnect(confirm)} />}
  </>;
}

// ---------------------------------------------------------------------------
export default function Social({ view, Link, navigate }) {
  const social = useSocial();
  if (social.loading) return <div className="adm-loading" aria-busy="true">Loading…</div>;
  if (social.missing) return <div className="adm-empty"><h2>Social is not set up yet.</h2><p>Push the migration <code>20261205000700_social.sql</code>, then reload.</p></div>;
  if (social.error) return <div className="adm-empty"><h2>Could not load social posts.</h2><p>{social.error}</p><button type="button" className="button button-secondary" onClick={social.reload}>Try again</button></div>;
  if (view === 'accounts') return <Accounts social={social} Link={Link} />;
  if (view === 'calendar') return <Calendar social={social} Link={Link} navigate={navigate} />;
  if (view) return <Composer key={`${view}${window.location.search}`} id={view} accounts={social.accounts} posts={social.posts} reload={social.reload} Link={Link} navigate={navigate} />;
  return <Posts social={social} Link={Link} />;
}

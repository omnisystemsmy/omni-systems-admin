// Dashboard: real visitor analytics for the Omni Systems website plus the state of the content.
// Numbers come from Supabase: dashboard_stats(days) counts site_events (recorded by the website's app/api/track, see
// lib/track.ts there) in the database; content counts come from the content tables. Nothing here is sample data.
// The traffic chart stacks one series per site that had views (website = ink, then the logo cyan and blue), so it
// stays correct in light and dark mode. Hub and portfolio only show up if they still send events.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Icon } from '../ui/shared';
import { ENTITIES, GROUPS, projectPageGaps } from './entities';
import { SITES } from '../lib/sites';
import { friendlyError } from './controls';

const RANGES = [[7, '7 days'], [30, '30 days'], [90, '90 days']];
const EVENT_LABEL = {
  page_view: 'Viewed', download: 'Downloaded', buy_click: 'Clicked buy', app_open: 'Opened app', enquiry_click: 'WhatsApp enquiry',
  resume_download: 'Downloaded resume', contact_submit: 'Sent contact form', outbound_click: 'Opened link',
  article_read: 'Read to the end', newsletter_signup: 'Signed up for the newsletter',
};
const EVENT_ICON = {
  page_view: 'eye', download: 'download', buy_click: 'tag', app_open: 'external', enquiry_click: 'message',
  resume_download: 'file', contact_submit: 'mail', outbound_click: 'link',
  article_read: 'check', newsletter_signup: 'mail',
};
const SITE_LABEL = { website: 'Website', hub: 'Hub', portfolio: 'Portfolio' };
// Chart order, bottom of the stack first.
const SERIES = ['website', 'portfolio', 'hub'];
const seriesIn = daily => { const live = SERIES.filter(key => daily.some(d => Number(d[key] || 0) > 0)); return live.length ? live : ['website']; };
const dayTotal = (d, keys) => keys.reduce((sum, key) => sum + Number(d[key] || 0), 0);

export const nf = new Intl.NumberFormat('en-MY');
export const compact = n => (n >= 10000 ? new Intl.NumberFormat('en-MY', { notation: 'compact', maximumFractionDigits: 1 }).format(n) : nf.format(n));
const shortDate = value => new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short' }).format(new Date(value));
const longDate = value => new Intl.DateTimeFormat('en-MY', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value));
const timeOf = value => new Intl.DateTimeFormat('en-MY', { hour: 'numeric', minute: '2-digit' }).format(new Date(value));
const plural = (n, word, many = `${word}s`) => `${nf.format(n)} ${n === 1 ? word : many}`;
const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);

function ago(value) {
  const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  let n = seconds / 60;
  for (const [size, unit] of [[60, ' min'], [24, 'h'], [7, 'd'], [4.35, 'w'], [12, 'mo']]) { if (n < size) return `${Math.floor(n)}${unit} ago`; n /= size; }
  return `${Math.floor(n)}y ago`;
}
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------
async function loadContent() {
  const keys = Object.keys(ENTITIES);
  const results = await Promise.all(keys.map(key => supabase.from(ENTITIES[key].table).select('*')));
  const failed = results.find(result => result.error);
  if (failed) throw failed.error;
  return Object.fromEntries(keys.map((key, i) => [key, results[i].data || []]));
}

function useContent() {
  const [state, setState] = useState({ loading: true, content: null, error: '' });
  const load = () => loadContent().then(content => setState({ loading: false, content, error: '' }), error => setState({ loading: false, content: null, error: friendlyError(error) }));
  useEffect(() => { load(); }, []);
  return [state, load];
}

function useStats(days) {
  const [state, setState] = useState({ loading: true, stats: null, missing: false, error: '' });
  useEffect(() => {
    let active = true;
    setState(s => ({ ...s, loading: true }));
    supabase.rpc('dashboard_stats', { days }).then(({ data, error }) => {
      if (!active) return;
      if (error) setState({ loading: false, stats: null, missing: ['PGRST202', '42883', 'PGRST205', '42P01'].includes(error.code), error: friendlyError(error) });
      else setState({ loading: false, stats: data, missing: false, error: '' });
    });
    return () => { active = false; };
  }, [days]);
  return state;
}

// Sums of "<site>:<event>" counters, for the current and the previous period.
function counters(stats) {
  const sum = (bucket, keys) => keys.reduce((total, key) => total + Number(stats?.totals?.[bucket]?.[key] || 0), 0);
  const pair = keys => ({ now: sum('current', keys), before: sum('previous', keys) });
  return {
    visitors: { now: Number(stats?.totals?.visitors_all || 0), before: Number(stats?.totals?.visitors_all_previous || 0) },
    views: pair(SERIES.map(site => `${site}:page_view`)),
    siteViews: Object.fromEntries(SERIES.map(site => [site, pair([`${site}:page_view`])])),
    downloads: pair(['hub:download', 'portfolio:resume_download']),
    whatsapp: pair(['website:enquiry_click']),
    forms: pair(['website:contact_submit']),
    leads: pair(['website:enquiry_click', 'website:contact_submit', 'hub:enquiry_click', 'portfolio:contact_submit']),
    clicks: pair(['website:outbound_click', 'hub:buy_click', 'hub:app_open', 'portfolio:outbound_click']),
  };
}

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------
export function Delta({ now, before, days }) {
  if (!before && !now) return <span className="dash-delta">No data yet</span>;
  if (!before) return <span className="dash-delta">New in {days} days</span>;
  const change = Math.round(((now - before) / before) * 100);
  if (!change) return <span className="dash-delta">Same as previous {days} days</span>;
  return <span className={`dash-delta ${change > 0 ? 'is-up' : 'is-down'}`} title={`${nf.format(before)} in the previous ${days} days`}>
    <Icon name="arrow" /><b>{Math.abs(change)}%</b><span className="dash-delta-vs"> vs previous {days} days</span>
  </span>;
}

function Kpi({ icon, label, value, pair, days, dark, note }) {
  return <li className={`dash-kpi ${dark ? 'is-dark' : ''}`}>
    <span className="dash-kpi-icon"><Icon name={icon} /></span>
    <strong>{compact(value)}</strong>
    <span className="dash-kpi-label">{label}</span>
    {note ? <span className="dash-delta">{note}</span> : <Delta now={pair.now} before={pair.before} days={days} />}
  </li>;
}

function Card({ title, aside, className = '', children, id }) {
  return <section className={`dash-card ${className}`} aria-labelledby={id}>
    <header className="dash-card-head"><h2 id={id}>{title}</h2>{aside}</header>
    {children}
  </section>;
}

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function axis(max) {
  if (max <= 4) return { top: 4, step: 1 };
  const raw = max / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map(m => m * power).find(s => s >= raw);
  return { top: Math.ceil(max / step) * step, step };
}

// Column with a 4px rounded top (when it is the top of the stack) and a square base.
function columnPath(x, y, w, h, round) {
  const r = round ? Math.min(4, w / 2, h) : 0;
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

// Page views per day, stacked by site in SERIES order (first = ink at the base), a 2px surface gap between.
function TrafficChart({ daily, keys }) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState(null);
  const height = 270; const left = 34; const right = 4; const top = 12; const bottom = 26;
  const plotW = Math.max(0, width - left - right); const plotH = height - top - bottom;
  const max = Math.max(0, ...daily.map(d => dayTotal(d, keys)));
  const { top: yTop, step } = axis(max);
  const slot = daily.length ? plotW / daily.length : 0;
  const barW = Math.max(2, Math.min(24, slot - 3));
  const y = value => top + plotH - (value / yTop) * plotH;
  const ticks = []; for (let v = 0; v <= yTop; v += step) ticks.push(v);
  const every = Math.max(1, Math.ceil(daily.length / Math.max(2, Math.floor(plotW / 64))));
  const current = active === null ? null : daily[active];

  const onKey = event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const last = daily.length - 1;
    setActive(i => (event.key === 'Home' ? 0 : event.key === 'End' ? last : i === null ? last : Math.max(0, Math.min(last, i + (event.key === 'ArrowLeft' ? -1 : 1)))));
  };

  return <div className="dash-chart" ref={ref}>
    {width > 0 && <svg width={width} height={height} role="img" tabIndex={0} onKeyDown={onKey} onBlur={() => setActive(null)} onMouseLeave={() => setActive(null)}
      aria-label={`Page views per day, ${keys.map(k => SITE_LABEL[k].toLowerCase()).join(' and ')}. Highest ${nf.format(max)} in a day. Use the arrow keys to read each day.`}>
      {ticks.map(v => <g key={v}>
        <line x1={left} x2={width - right} y1={y(v)} y2={y(v)} className={v === 0 ? 'dash-baseline' : 'dash-grid'} />
        <text x={left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="dash-tick">{compact(v)}</text>
      </g>)}
      {daily.map((d, i) => {
        const x = left + i * slot + (slot - barW) / 2;
        const dim = active !== null && active !== i ? 'is-dim' : '';
        const present = keys.filter(k => Number(d[k] || 0) > 0);
        let below = 0;
        const bars = present.map((k, n) => {
          const value = Number(d[k]); const bottomY = y(below) - (n > 0 ? 2 : 0); const topY = y(below + value);
          below += value;
          return <path key={k} d={columnPath(x, topY, barW, Math.max(1, bottomY - topY), n === present.length - 1)} className={`dash-bar is-s${keys.indexOf(k)} ${dim}`} />;
        });
        return <g key={d.day}>
          {active === i && <rect x={left + i * slot} y={top} width={slot} height={plotH} className="dash-hover" />}
          {bars}
          {i % every === 0 && <text x={left + i * slot + slot / 2} y={height - 6} textAnchor="middle" className="dash-tick">{shortDate(d.day)}</text>}
          <rect x={left + i * slot} y={top} width={slot} height={plotH} fill="transparent" onMouseEnter={() => setActive(i)} />
        </g>;
      })}
    </svg>}
    {current && <div className="dash-tip" role="status" style={{ left: Math.min(Math.max(left + active * slot + slot / 2, 90), width - 90) }}>
      <span className="dash-tip-date">{longDate(current.day)}</span>
      {keys.map((k, n) => <span key={k}><i className={`is-s${n}`} />{keys.length > 1 ? SITE_LABEL[k] : 'Page views'}<b>{nf.format(current[k] || 0)}</b></span>)}
      <span className="dash-tip-foot">{plural(current.visitors, 'visitor')}</span>
    </div>}
  </div>;
}

export function RankBars({ rows }) {
  const max = Math.max(1, ...rows.map(r => r.value));
  return <ol className="dash-rank">{rows.map(row => <li key={row.label}>
    <div className="dash-rank-name"><span>{row.label}</span><b>{nf.format(row.value)}</b></div>
    <div className="dash-rank-track"><span style={{ width: `${(row.value / max) * 100}%` }} /></div>
  </li>)}</ol>;
}

function Empty({ children }) { return <p className="dash-empty">{children}</p>; }

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------
function Traffic({ stats, c, days }) {
  const [table, setTable] = useState(false);
  const any = c.views.now > 0;
  const keys = seriesIn(stats.daily);
  return <Card id="dash-traffic" title="Traffic" className="dash-span-2" aside={<span className="dash-chip">Page views · {days} days</span>}>
    <div className="dash-legend">
      {keys.map((k, n) => <div key={k}><span className={`dash-swatch is-s${n}`} /><strong>{compact(c.siteViews[k].now)}</strong><span>{keys.length > 1 ? `${SITE_LABEL[k]} views` : 'Page views'}</span></div>)}
    </div>
    {any ? <TrafficChart daily={stats.daily} keys={keys} /> : <Empty>No page views in the last {days} days yet. They appear here as soon as someone opens omnisystems.my.</Empty>}
    {any && <div className="dash-table-toggle">
      <button type="button" className="dash-link-btn" onClick={() => setTable(!table)} aria-expanded={table}>{table ? 'Hide table' : 'Show as table'}</button>
      {table && <div className="dash-table-wrap is-scroll"><table className="dash-table"><thead><tr><th scope="col">Day</th>{keys.map(k => <th key={k} scope="col" className="dash-num">{keys.length > 1 ? SITE_LABEL[k] : 'Page views'}</th>)}<th scope="col" className="dash-num">Visitors</th></tr></thead>
        <tbody>{[...stats.daily].reverse().map(d => <tr key={d.day}><td>{longDate(d.day)}</td>{keys.map(k => <td key={k}>{nf.format(d[k] || 0)}</td>)}<td>{nf.format(d.visitors)}</td></tr>)}</tbody></table></div>}
    </div>}
  </Card>;
}

function Audience({ stats, days }) {
  const sources = stats.sources.map(s => ({ label: s.source, value: Number(s.visits) }));
  const devices = ['mobile', 'tablet', 'desktop'].map(key => ({ key, value: Number(stats.devices?.[key] || 0) }));
  const totalDevices = devices.reduce((sum, d) => sum + d.value, 0);
  return <Card id="dash-audience" title="Where visitors come from" aside={<span className="dash-chip">{days} days</span>}>
    {sources.length ? <RankBars rows={sources} /> : <Empty>No visits recorded yet.</Empty>}
    <div className="dash-devices">
      <span className="dash-label">Devices</span>
      {totalDevices > 0 ? <>
        <div className="dash-split is-three" role="img" aria-label={devices.map(d => `${d.key} ${pct(d.value, totalDevices)}%`).join(', ')}>
          {devices.filter(d => d.value).map(d => <span key={d.key} className={`is-${d.key}`} style={{ flexGrow: d.value }} />)}
        </div>
        <ul className="dash-device-list">{devices.map(d => <li key={d.key}><span className={`dash-swatch is-${d.key}`} /><Icon name={d.key === 'desktop' ? 'monitor' : 'phone'} />{d.key[0].toUpperCase() + d.key.slice(1)}<b>{pct(d.value, totalDevices)}%</b></li>)}</ul>
      </> : <Empty>No visits recorded yet.</Empty>}
    </div>
  </Card>;
}

function TopPages({ stats }) {
  const total = stats.pages.reduce((sum, p) => sum + Number(p.views), 0);
  return <Card id="dash-pages" title="Top pages" className="dash-span-2" aside={<span className="dash-chip">By views</span>}>
    {stats.pages.length ? <div className="dash-table-wrap"><table className="dash-table is-rows">
      <thead><tr><th scope="col">#</th><th scope="col">Page</th><th scope="col" className="dash-num">Views</th><th scope="col" className="dash-num">Visitors</th><th scope="col" className="dash-hide-sm">Share</th></tr></thead>
      <tbody>{stats.pages.map((p, i) => <tr key={`${p.site}${p.path}`}>
        <td className="dash-num">{String(i + 1).padStart(2, '0')}</td>
        <td><div className="dash-page"><span className={`dash-site is-${p.site}`}>{SITE_LABEL[p.site]}</span>
          <a href={`${SITES[p.site]?.url || ''}${p.path}`} target="_blank" rel="noopener noreferrer" title={p.path}>{p.path}</a></div></td>
        <td className="dash-num"><b>{nf.format(p.views)}</b></td>
        <td className="dash-num">{nf.format(p.visitors)}</td>
        <td className="dash-hide-sm"><div className="dash-share"><span className="dash-share-track"><span style={{ width: `${pct(p.views, total)}%` }} /></span><small>{pct(p.views, total)}%</small></div></td>
      </tr>)}</tbody>
    </table></div> : <Empty>No page views recorded yet.</Empty>}
  </Card>;
}

function TopActions({ stats }) {
  return <Card id="dash-actions" title="Top actions" aside={<span className="dash-chip">Downloads, clicks, leads</span>}>
    {stats.items.length ? <ul className="dash-actions">{stats.items.slice(0, 7).map((item, i) => <li key={i}>
      <span className="dash-action-icon"><Icon name={EVENT_ICON[item.event] || 'spark'} /></span>
      <div><strong title={item.title}>{item.title || 'Unknown'}</strong><small>{EVENT_LABEL[item.event]} · {SITE_LABEL[item.site]}</small></div>
      <b>{nf.format(item.count)}</b>
    </li>)}</ul> : <Empty>No downloads, clicks or enquiries yet.</Empty>}
  </Card>;
}

function LiveActivity({ stats }) {
  return <Card id="dash-live" title="Latest activity" className="dash-span-2" aside={<span className="dash-chip">omnisystems.my</span>}>
    {stats.recent.length ? <div className="dash-table-wrap"><table className="dash-table is-rows">
      <thead><tr><th scope="col">When</th><th scope="col">Site</th><th scope="col">Activity</th><th scope="col" className="dash-hide-sm">Device</th><th scope="col" className="dash-hide-sm">Source</th></tr></thead>
      <tbody>{stats.recent.map((row, i) => <tr key={i}>
        <td><span className="dash-when" title={longDate(row.created_at)}>{ago(row.created_at)}<small>{timeOf(row.created_at)}</small></span></td>
        <td><span className={`dash-site is-${row.site}`}>{SITE_LABEL[row.site]}</span></td>
        <td><div className="dash-activity"><Icon name={EVENT_ICON[row.event] || 'spark'} /><span><b>{EVENT_LABEL[row.event] || row.event}</b> {row.event === 'page_view' ? row.path : row.title || row.path}</span></div></td>
        <td className="dash-hide-sm dash-muted">{row.device ? row.device[0].toUpperCase() + row.device.slice(1) : '—'}</td>
        <td className="dash-hide-sm dash-muted">{row.referrer || '—'}</td>
      </tr>)}</tbody>
    </table></div> : <Empty>Nothing recorded yet. Open omnisystems.my and it shows up here.</Empty>}
  </Card>;
}

function Attention({ content, Link }) {
  const items = [];
  const add = (count, text, to) => { if (count > 0) items.push({ count, text, to }); };
  const noCover = key => (content[key] || []).filter(row => row.status === 'published' && !row.cover_url).length;
  add((content.projects || []).filter(row => projectPageGaps(row).length).length, 'Projects with an incomplete page', '/projects');
  add((content.resources || []).filter(row => !(Number(row.price) > 0) && !row.file_url).length, 'Resources with no file or price', '/resources');
  add(noCover('projects'), 'Live projects without a cover', '/projects');
  add(noCover('resources'), 'Live resources without a cover', '/resources');
  add(noCover('courses'), 'Live courses without a cover', '/courses');
  add(noCover('services'), 'Live services without a cover', '/services');
  for (const group of GROUPS) for (const key of group.entities) {
    const drafts = (content[key] || []).filter(row => row.status !== 'published').length;
    add(drafts, `${drafts === 1 ? 'Draft' : 'Drafts'} in ${ENTITIES[key].label}`, `/${key}?status=draft`);
  }
  return <Card id="dash-attention" title="Needs attention" aside={<span className="dash-chip">{items.length ? plural(items.length, 'item') : 'All clear'}</span>}>
    {items.length ? <ul className="dash-todo">{items.slice(0, 7).map(item => <li key={item.text}><Link to={item.to}>
      <strong>{nf.format(item.count)}</strong><span>{item.text}</span><Icon name="arrow" />
    </Link></li>)}</ul> : <Empty>Nothing to fix. Every page is complete and live.</Empty>}
  </Card>;
}

function ContentTable({ content, Link }) {
  const rows = GROUPS.flatMap(group => group.entities.map(key => {
    const list = content[key] || [];
    const live = list.filter(row => row.status === 'published').length;
    const updated = list.reduce((latest, row) => (row.updated_at && row.updated_at > latest ? row.updated_at : latest), '');
    return { key, site: group.key, label: ENTITIES[key].label, total: list.length, live, drafts: list.length - live, updated };
  }));
  const all = rows.reduce((sum, r) => sum + r.total, 0);
  const live = rows.reduce((sum, r) => sum + r.live, 0);
  return <Card id="dash-content" title="Content" className="dash-span-2" aside={<span className="dash-chip">{plural(all, 'item')} · {pct(live, all)}% live</span>}>
    <div className="dash-table-wrap"><table className="dash-table is-rows">
      <thead><tr><th scope="col">Section</th><th scope="col" className="dash-num">Items</th><th scope="col" className="dash-num">Live</th><th scope="col" className="dash-num">Drafts</th><th scope="col" className="dash-hide-sm">Published</th><th scope="col" className="dash-hide-sm">Last edit</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.key}>
        <td><Link to={`/${r.key}`} className="dash-section-link"><span className={`dash-site is-${r.site}`}>{SITE_LABEL[r.site]}</span>{r.label}</Link></td>
        <td className="dash-num"><b>{nf.format(r.total)}</b></td>
        <td className="dash-num">{nf.format(r.live)}</td>
        <td className="dash-num">{r.drafts ? <Link to={`/${r.key}?status=draft`} className="dash-draft-link">{nf.format(r.drafts)}</Link> : <span className="dash-muted">0</span>}</td>
        <td className="dash-hide-sm"><div className="dash-share"><span className="dash-share-track"><span style={{ width: `${pct(r.live, r.total)}%` }} /></span><small>{r.total ? `${pct(r.live, r.total)}%` : '—'}</small></div></td>
        <td className="dash-hide-sm dash-muted">{r.updated ? ago(r.updated) : '—'}</td>
      </tr>)}</tbody>
    </table></div>
  </Card>;
}

function RecentEdits({ content, Link }) {
  const rows = Object.entries(content).flatMap(([key, list]) => list.map(row => ({ key, row })))
    .filter(({ row }) => row.updated_at)
    .sort((a, b) => new Date(b.row.updated_at) - new Date(a.row.updated_at)).slice(0, 7);
  return <Card id="dash-edits" title="Recent edits" aside={<span className="dash-chip">Admin</span>}>
    {rows.length ? <ul className="dash-feed">{rows.map(({ key, row }) => {
      const entity = ENTITIES[key];
      const created = Math.abs(new Date(row.updated_at) - new Date(row.created_at)) < 60000;
      return <li key={`${key}-${row.id}`}>
        <span className="dash-feed-dot" aria-hidden="true" />
        <div><Link to={`/${key}/${row.id}`}>{row[entity.titleKey] || 'Untitled'}</Link>
          <small>{created ? 'Created' : 'Updated'} · {entity.label}{row.status !== 'published' ? ' · draft' : ''}</small></div>
        <time dateTime={row.updated_at} title={longDate(row.updated_at)}>{ago(row.updated_at)}</time>
      </li>;
    })}</ul> : <Empty>No edits yet.</Empty>}
  </Card>;
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export default function Dashboard({ Link }) {
  const [days, setDays] = useState(30);
  const [{ loading: contentLoading, content, error: contentError }, reloadContent] = useContent();
  const { loading: statsLoading, stats, missing, error: statsError } = useStats(days);
  const c = useMemo(() => counters(stats), [stats]);
  const ready = stats && !missing;

  return <div className="dash">
    <div className="dash-top">
      <div>
        <span className="eyebrow">{longDate(Date.now())}</span>
        <h1>Good <em>{greeting().slice(5)}.</em></h1>
        <p className="dash-sub">Here is how omnisystems.my is doing{ready && stats.live > 0 ? '' : '.'}{ready && stats.live > 0 && <> · <span className="dash-live"><i />{plural(stats.live, 'person', 'people')} on the site now</span></>}</p>
      </div>
      <div className="dash-top-actions">
        <div className="adm-seg" role="radiogroup" aria-label="Period">
          {RANGES.map(([value, label]) => <button key={value} type="button" role="radio" aria-checked={days === value} className={days === value ? 'active' : ''} onClick={() => setDays(value)}>{label}</button>)}
        </div>
        <Link to="/website-portfolio/new" className="button button-primary"><Icon name="plus" /> New project</Link>
      </div>
    </div>

    {missing && <div className="adm-banner"><span>Visitor analytics is not set up yet. Run the <code>site_events</code> migrations in this Supabase project; page views and enquiries from omnisystems.my then appear here.</span></div>}
    {!missing && statsError && <div className="adm-banner is-error"><span>Visitor analytics could not load: {statsError}</span></div>}
    {contentError && <div className="adm-banner is-error"><span>{contentError}</span><button className="button button-secondary" type="button" onClick={reloadContent}>Try again</button></div>}

    {ready ? <div className={statsLoading ? 'dash-stale' : ''}>
      <ul className="dash-kpis" aria-label={`Last ${days} days`}>
        <Kpi dark icon="users" label="Visitors" value={c.visitors.now} pair={c.visitors} days={days} />
        <Kpi icon="eye" label="Page views" value={c.views.now} pair={c.views} days={days} />
        <Kpi icon="message" label="WhatsApp, calls, email" value={c.whatsapp.now} pair={c.whatsapp} days={days} />
        <Kpi icon="mail" label="Contact forms" value={c.forms.now} pair={c.forms} days={days} />
        <Kpi icon="pointer" label="Clicks out" value={c.clicks.now} pair={c.clicks} days={days} />
      </ul>
      <div className="dash-grid">
        <Traffic stats={stats} c={c} days={days} />
        <Audience stats={stats} days={days} />
        <TopPages stats={stats} />
        <TopActions stats={stats} />
        <LiveActivity stats={stats} />
        {content && <Attention content={content} Link={Link} />}
        {content && <ContentTable content={content} Link={Link} />}
        {content && <RecentEdits content={content} Link={Link} />}
      </div>
    </div> : (statsLoading || contentLoading) && !missing ? <div className="dash-skeleton" aria-busy="true"><span /><span /><span /></div>
      : content && <div className="dash-grid">
        <Attention content={content} Link={Link} />
        <RecentEdits content={content} Link={Link} />
        <ContentTable content={content} Link={Link} />
      </div>}

    {ready && <p className="dash-note"><Icon name="clock" /><span>Counts are live from omnisystems.my; bots, previews and localhost are skipped. To keep your own visits out, open the site once with <code>?notrack=1</code> on every device you use.</span></p>}
  </div>;
}

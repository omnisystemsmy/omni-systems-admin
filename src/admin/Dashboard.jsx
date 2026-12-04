// Dashboard: everything at a glance. Visitor activity on the hub (from hub_events), how much content each section
// has and how much of it is live, what needs attention, and the latest edits and visitor actions.
// Charts are single-series, drawn in the text ink, so they stay correct in both themes.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Icon } from '../ui/shared';
import { ENTITIES, GROUPS, projectPageGaps } from './entities';
import { SITES } from '../lib/sites';
import { friendlyError } from './controls';

const DAY = 864e5;
const RANGES = [[7, '7 days'], [30, '30 days'], [90, '90 days']];
const EVENTS = {
  download: { label: 'Downloads', verb: 'Downloaded' },
  buy_click: { label: 'Buy clicks', verb: 'Clicked buy on' },
  app_open: { label: 'App opens', verb: 'Opened' },
  enquiry_click: { label: 'Enquiries', verb: 'Asked about' },
};
const TYPE_LABEL = { resource: 'Resource', course: 'Course', app: 'App', service: 'Service' };

const nf = new Intl.NumberFormat('en-MY');
const compact = n => (n >= 10000 ? new Intl.NumberFormat('en-MY', { notation: 'compact', maximumFractionDigits: 1 }).format(n) : nf.format(n));
const dayKey = time => new Date(time).toLocaleDateString('en-CA');
const shortDate = time => new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short' }).format(time);
const longDate = time => new Intl.DateTimeFormat('en-MY', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(time);
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const plural = (n, word, many = `${word}s`) => `${nf.format(n)} ${n === 1 ? word : many}`;

function ago(value) {
  const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  const units = [[60, 'min'], [24, 'h'], [7, 'd'], [4.35, 'w'], [12, 'mo']];
  let n = seconds / 60;
  for (const [size, unit] of units) { if (n < size) return `${Math.floor(n)}${unit === 'min' ? ' min' : unit} ago`; n /= size; }
  return `${Math.floor(n)}y ago`;
}

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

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

// 180 days covers the longest range plus the period before it (for the change figures). PostgREST pages at 1,000 rows.
async function loadEvents() {
  const since = new Date(startOfToday() - 179 * DAY).toISOString();
  const rows = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await supabase.from('hub_events').select('event,item_type,item_slug,item_title,created_at')
      .gte('created_at', since).order('created_at', { ascending: false }).range(from, from + 999);
    if (error) return { rows: [], missing: error.code === 'PGRST205' || error.code === '42P01', error };
    rows.push(...data);
    if (data.length < 1000) break;
  }
  return { rows, missing: false, error: null };
}

function useDashboardData() {
  const [state, setState] = useState({ loading: true, content: null, events: null, error: '' });
  const load = async () => {
    setState(s => ({ ...s, loading: true, error: '' }));
    try {
      const [content, events] = await Promise.all([loadContent(), loadEvents()]);
      setState({ loading: false, content, events, error: '' });
    } catch (error) {
      setState({ loading: false, content: null, events: null, error: friendlyError(error) });
    }
  };
  useEffect(() => { load(); }, []);
  return [state, load];
}

// ---------------------------------------------------------------------------
// Charts
// ---------------------------------------------------------------------------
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

// Round the axis top up to a clean step (1, 2 or 5 × 10^n) so the ticks are whole, readable numbers.
function axis(max) {
  if (max <= 4) return { top: 4, step: 1 };
  const raw = max / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map(m => m * power).find(s => s >= raw);
  return { top: Math.ceil(max / step) * step, step };
}

// A column with a 4px rounded data-end and a square base.
function columnPath(x, y, w, h) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function ColumnChart({ days, noun }) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState(null);
  const height = 200; const left = 36; const right = 4; const top = 10; const bottom = 26;
  const plotW = Math.max(0, width - left - right); const plotH = height - top - bottom;
  const max = Math.max(0, ...days.map(d => d.value));
  const { top: yTop, step } = axis(max);
  const slot = days.length ? plotW / days.length : 0;
  const barW = Math.max(1, Math.min(24, slot - 2));
  const y = value => top + plotH - (value / yTop) * plotH;
  const ticks = []; for (let v = 0; v <= yTop; v += step) ticks.push(v);
  const labelAt = new Set([0, Math.floor((days.length - 1) / 2), days.length - 1]);
  const current = active === null ? null : days[active];

  const onKey = event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const last = days.length - 1;
    setActive(i => (event.key === 'Home' ? 0 : event.key === 'End' ? last : i === null ? last : Math.max(0, Math.min(last, i + (event.key === 'ArrowLeft' ? -1 : 1)))));
  };

  return <div className="dash-chart" ref={ref}>
    {width > 0 && <svg width={width} height={height} role="img" tabIndex={0} onKeyDown={onKey} onBlur={() => setActive(null)} onMouseLeave={() => setActive(null)}
      aria-label={`${noun} per day: ${nf.format(days.reduce((sum, d) => sum + d.value, 0))} in total, highest ${nf.format(max)} in a day. Use the arrow keys to read each day.`}>
      {ticks.map(v => <g key={v}>
        <line x1={left} x2={width - right} y1={y(v)} y2={y(v)} className={v === 0 ? 'dash-baseline' : 'dash-grid'} />
        <text x={left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="dash-tick">{compact(v)}</text>
      </g>)}
      {days.map((d, i) => {
        const x = left + i * slot + (slot - barW) / 2;
        return <g key={d.key}>
          {active === i && <rect x={left + i * slot} y={top} width={slot} height={plotH} className="dash-hover" />}
          {d.value > 0 && <path d={columnPath(x, y(d.value), barW, plotH + top - y(d.value))} className={`dash-bar ${active !== null && active !== i ? 'is-dim' : ''}`} />}
          {labelAt.has(i) && <text x={left + i * slot + slot / 2} y={height - 6} textAnchor={i === 0 ? 'start' : i === days.length - 1 ? 'end' : 'middle'} className="dash-tick">{shortDate(d.time)}</text>}
          <rect x={left + i * slot} y={top} width={slot} height={plotH} fill="transparent" onMouseEnter={() => setActive(i)} />
        </g>;
      })}
    </svg>}
    {current && <div className="dash-tip" role="status" style={{ left: Math.min(Math.max(left + active * slot + slot / 2, 70), width - 70) }}>
      <strong>{nf.format(current.value)}</strong><span>{noun.toLowerCase()} · {longDate(current.time)}</span>
    </div>}
  </div>;
}

// A thin segmented bar: published (ink) and drafts (light). No text inside; the counts sit beside it.
function SplitBar({ published, draft }) {
  const total = published + draft;
  return <div className="dash-split" role="img" aria-label={`${published} published, ${draft} drafts`}>
    {published > 0 && <span className="is-published" style={{ flexGrow: published }} />}
    {draft > 0 && <span className="is-draft" style={{ flexGrow: draft }} />}
    {total === 0 && <span className="is-empty" style={{ flexGrow: 1 }} />}
  </div>;
}

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------
function Delta({ now, before, days }) {
  const period = `vs previous ${days} days`;
  if (!before && !now) return <span className="dash-delta">No activity {period.replace('vs ', 'in the ')}</span>;
  if (!before) return <span className="dash-delta">New this period</span>;
  const change = Math.round(((now - before) / before) * 100);
  if (change === 0) return <span className="dash-delta">No change {period}</span>;
  return <span className="dash-delta"><b aria-hidden="true">{change > 0 ? '▲' : '▼'}</b> {Math.abs(change)}% {change > 0 ? 'up' : 'down'} {period}</span>;
}

function Activity({ events, days }) {
  const [table, setTable] = useState(false);
  const stats = useMemo(() => {
    const start = startOfToday() - (days - 1) * DAY;
    const prevStart = start - days * DAY;
    const now = {}; const before = {};
    const perDay = new Map();
    for (let i = 0; i < days; i++) { const time = start + i * DAY; perDay.set(dayKey(time), { key: dayKey(time), time, value: 0 }); }
    const top = new Map();
    for (const row of events) {
      const time = new Date(row.created_at).getTime();
      if (time >= start) {
        now[row.event] = (now[row.event] || 0) + 1;
        if (row.event === 'download') {
          const day = perDay.get(dayKey(time)); if (day) day.value += 1;
          const id = `${row.item_type}:${row.item_slug || row.item_title}`;
          const item = top.get(id) || { id, title: row.item_title || row.item_slug || 'Unknown', type: row.item_type, count: 0 };
          item.count += 1; top.set(id, item);
        }
      } else if (time >= prevStart) before[row.event] = (before[row.event] || 0) + 1;
    }
    return { now, before, days: [...perDay.values()], top: [...top.values()].sort((a, b) => b.count - a.count).slice(0, 5) };
  }, [events, days]);

  const downloads = stats.now.download || 0;
  return <>
    <section className="dash-card dash-activity" aria-labelledby="dash-downloads">
      <div className="dash-hero">
        <div>
          <h2 id="dash-downloads" className="dash-label">Downloads · last {days} days</h2>
          <p className="dash-hero-value">{compact(downloads)}</p>
          <Delta now={downloads} before={stats.before.download || 0} days={days} />
        </div>
        <ul className="dash-tiles">
          {['buy_click', 'app_open', 'enquiry_click'].map(key => <li key={key}>
            <span className="dash-label">{EVENTS[key].label}</span>
            <strong>{compact(stats.now[key] || 0)}</strong>
            <Delta now={stats.now[key] || 0} before={stats.before[key] || 0} days={days} />
          </li>)}
        </ul>
      </div>
      {downloads > 0 ? <ColumnChart days={stats.days} noun="Downloads" /> : <p className="dash-empty">No downloads in the last {days} days yet. They appear here as soon as someone downloads from the hub.</p>}
      {downloads > 0 && <div className="dash-table-toggle">
        <button type="button" className="dash-link-btn" onClick={() => setTable(!table)} aria-expanded={table}>{table ? 'Hide table' : 'Show as table'}</button>
        {table && <div className="dash-table-wrap"><table className="dash-table"><thead><tr><th scope="col">Day</th><th scope="col">Downloads</th></tr></thead>
          <tbody>{[...stats.days].reverse().map(d => <tr key={d.key}><td>{longDate(d.time)}</td><td>{nf.format(d.value)}</td></tr>)}</tbody></table></div>}
      </div>}
    </section>

    <section className="dash-card" aria-labelledby="dash-top">
      <div className="dash-card-head"><h2 id="dash-top">Most downloaded</h2><span className="dash-label">Last {days} days</span></div>
      {stats.top.length ? <ol className="dash-rank">{stats.top.map(item => <li key={item.id}>
        <div className="dash-rank-name"><span>{item.title}</span><small>{TYPE_LABEL[item.type] || 'Item'}</small></div>
        <div className="dash-rank-bar"><span style={{ width: `${(item.count / stats.top[0].count) * 100}%` }} /><b>{nf.format(item.count)}</b></div>
      </li>)}</ol> : <p className="dash-empty">Nothing downloaded in this period yet.</p>}
    </section>
  </>;
}

function ContentOverview({ content, Link }) {
  const all = Object.values(content).flat();
  const live = all.filter(row => row.status === 'published').length;
  return <section className="dash-section" aria-labelledby="dash-content">
    <div className="dash-section-head">
      <h2 id="dash-content">Content</h2>
      <p>{plural(all.length, 'item')} · {nf.format(live)} published · {plural(all.length - live, 'draft')}</p>
    </div>
    {GROUPS.map(group => <div className="dash-group" key={group.key}>
      <span className="dash-label">{group.label}</span>
      <ul className="dash-content-grid">
        {group.entities.map(key => {
          const entity = ENTITIES[key]; const rows = content[key] || [];
          const published = rows.filter(row => row.status === 'published').length;
          const draft = rows.length - published;
          return <li key={key}><Link to={`/${key}`} className="dash-content-card">
            <span className="dash-content-name">{entity.label}<Icon name="arrow" /></span>
            <strong>{nf.format(rows.length)}</strong>
            <SplitBar published={published} draft={draft} />
            <span className="dash-content-meta"><i className="is-published" />{nf.format(published)} live<i className="is-draft" />{plural(draft, 'draft')}</span>
          </Link></li>;
        })}
      </ul>
    </div>)}
  </section>;
}

function Attention({ content, Link }) {
  const items = [];
  const add = (count, text, to) => { if (count > 0) items.push({ count, text, to }); };
  const noCover = key => (content[key] || []).filter(row => row.status === 'published' && !row.cover_url).length;
  add((content.projects || []).filter(row => projectPageGaps(row).length).length, 'projects with an incomplete page', '/projects');
  add((content.resources || []).filter(row => !(Number(row.price) > 0) && !row.file_url).length, 'resources with no file or price (shown as Coming soon)', '/resources');
  add(noCover('resources'), 'published resources without a cover', '/resources');
  add(noCover('courses'), 'published courses without a cover', '/courses');
  add(noCover('projects'), 'published projects without a cover', '/projects');
  add(noCover('services'), 'published services without a cover', '/services');
  for (const group of GROUPS) for (const key of group.entities) {
    const drafts = (content[key] || []).filter(row => row.status !== 'published').length;
    add(drafts, `${drafts === 1 ? 'draft' : 'drafts'} in ${ENTITIES[key].label}`, `/${key}?status=draft`);
  }
  return <section className="dash-card" aria-labelledby="dash-attention">
    <div className="dash-card-head"><h2 id="dash-attention">Needs attention</h2><span className="dash-label">{items.length ? plural(items.length, 'item') : 'All clear'}</span></div>
    {items.length ? <ul className="dash-todo">{items.slice(0, 8).map(item => <li key={item.text}><Link to={item.to}>
      <strong>{nf.format(item.count)}</strong><span>{item.text}</span><Icon name="arrow" />
    </Link></li>)}</ul> : <p className="dash-empty">Nothing to fix. Every page is complete and live.</p>}
  </section>;
}

function RecentEdits({ content, Link }) {
  const rows = Object.entries(content).flatMap(([key, list]) => list.map(row => ({ key, row })))
    .filter(({ row }) => row.updated_at)
    .sort((a, b) => new Date(b.row.updated_at) - new Date(a.row.updated_at)).slice(0, 8);
  return <section className="dash-card" aria-labelledby="dash-edits">
    <div className="dash-card-head"><h2 id="dash-edits">Recent edits</h2><span className="dash-label">Admin</span></div>
    {rows.length ? <ul className="dash-feed">{rows.map(({ key, row }) => {
      const entity = ENTITIES[key];
      const created = Math.abs(new Date(row.updated_at) - new Date(row.created_at)) < 60000;
      return <li key={`${key}-${row.id}`}>
        <span className="dash-feed-dot" aria-hidden="true" />
        <div><Link to={`/${key}/${row.id}`}>{row[entity.titleKey] || 'Untitled'}</Link>
          <small>{created ? 'Created' : 'Updated'} in {entity.label} · {SITES[entity.site].label}{row.status !== 'published' ? ' · draft' : ''}</small></div>
        <time dateTime={row.updated_at} title={longDate(new Date(row.updated_at))}>{ago(row.updated_at)}</time>
      </li>;
    })}</ul> : <p className="dash-empty">No edits yet.</p>}
  </section>;
}

function RecentVisitors({ events }) {
  const rows = events.slice(0, 8);
  return <section className="dash-card" aria-labelledby="dash-visitors">
    <div className="dash-card-head"><h2 id="dash-visitors">Visitor activity</h2><span className="dash-label">Hub</span></div>
    {rows.length ? <ul className="dash-feed">{rows.map((row, i) => <li key={`${row.created_at}-${i}`}>
      <span className="dash-feed-dot is-hollow" aria-hidden="true" />
      <div><span className="dash-feed-title">{EVENTS[row.event]?.verb || row.event} {row.item_title || row.item_slug || 'an item'}</span>
        <small>{TYPE_LABEL[row.item_type] || 'Hub'}{row.item_type === 'service' || !row.item_type ? ' · WhatsApp' : ''}</small></div>
      <time dateTime={row.created_at} title={longDate(new Date(row.created_at))}>{ago(row.created_at)}</time>
    </li>)}</ul> : <p className="dash-empty">No visitor activity recorded yet.</p>}
  </section>;
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export default function Dashboard({ Link }) {
  const [{ loading, content, events, error }, reload] = useDashboardData();
  const [days, setDays] = useState(30);

  return <div className="dash">
    <div className="adm-head">
      <div><span className="eyebrow">{longDate(Date.now())}</span><h1>{greeting()}.</h1></div>
      <div className="adm-head-actions">
        <Link to="/resources/new" className="button button-secondary"><Icon name="plus" /> Resource</Link>
        <Link to="/projects/new" className="button button-primary"><Icon name="plus" /> Project</Link>
      </div>
    </div>

    {error && <div className="adm-banner is-error"><span>{error}</span><button className="button button-secondary" type="button" onClick={reload}>Try again</button></div>}
    {loading ? <div className="dash-skeleton" aria-busy="true"><span /><span /><span /></div> : content && <>
      <div className="dash-section-head dash-activity-head">
        <h2>Hub activity</h2>
        {!events.missing && !events.error && <div className="adm-seg" role="radiogroup" aria-label="Period">
          {RANGES.map(([value, label]) => <button key={value} type="button" role="radio" aria-checked={days === value} className={days === value ? 'active' : ''} onClick={() => setDays(value)}>{label}</button>)}
        </div>}
      </div>
      {events.missing
        ? <div className="adm-banner"><span>Visitor tracking is not set up yet. Run the <code>hub_events</code> migration, then downloads, buy clicks, app opens and enquiries appear here.</span></div>
        : events.error ? <div className="adm-banner is-error"><span>Visitor activity could not load: {friendlyError(events.error)}</span></div>
          : <div className="dash-row dash-row-activity"><Activity events={events.rows} days={days} /></div>}

      <ContentOverview content={content} Link={Link} />

      <div className="dash-row">
        <Attention content={content} Link={Link} />
        <RecentEdits content={content} Link={Link} />
      </div>
      {!events.missing && !events.error && <div className="dash-row dash-row-single"><RecentVisitors events={events.rows} /></div>}
    </>}
  </div>;
}

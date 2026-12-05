// Blog analytics: how articles turn readers into hub leads. Numbers come from blog_stats(days, post_id) in Supabase,
// which counts site_events: views and "read to the end" on the portfolio, product-card clicks, then the visits,
// downloads, buy clicks and enquiries on the hub that arrived from an article's link (utm campaign "blog:<slug>").
import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Icon } from '../../ui/shared';
import { friendlyError } from '../controls';
import { Delta, RankBars, compact, nf } from '../Dashboard';

export const RANGES = [[7, '7 days'], [30, '30 days'], [90, '90 days']];
const MISSING = ['PGRST202', '42883'];
const EMPTY_M = { views: 0, visitors: 0, reads: 0, clicks: 0, hub_visits: 0, leads: 0, views_previous: 0 };
const LEAD_LABEL = { download: 'Downloaded', buy_click: 'Clicked buy', app_open: 'Opened app', enquiry_click: 'WhatsApp enquiry' };
const TYPE_LABEL = { resource: 'Resource', course: 'Course', app: 'App', service: 'Service' };

export const rate = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);
export const metricsOf = (stats, id) => ({ ...EMPTY_M, ...(stats?.posts?.[id] || {}) });
const numbers = obj => ({ ...EMPTY_M, ...Object.fromEntries(Object.entries(obj || {}).map(([k, v]) => [k, Number(v) || 0])) });
const shortDate = value => new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short' }).format(new Date(value));

export function useBlogStats(days, postId = null) {
  const [state, setState] = useState({ loading: true, stats: null, missing: false, error: '' });
  useEffect(() => {
    let active = true;
    setState(s => ({ ...s, loading: true }));
    supabase.rpc('blog_stats', { days, post_id: postId }).then(({ data, error }) => {
      if (!active) return;
      if (error) setState({ loading: false, stats: null, missing: MISSING.includes(error.code), error: friendlyError(error) });
      else setState({ loading: false, stats: data, missing: false, error: '' });
    });
    return () => { active = false; };
  }, [days, postId]);
  return state;
}

export function RangeSeg({ days, setDays, full }) {
  return <div className={`adm-seg${full ? ' adm-seg-full' : ''}`} role="radiogroup" aria-label="Period">
    {RANGES.map(([value, label]) => <button key={value} type="button" role="radio" aria-checked={days === value} className={days === value ? 'active' : ''} onClick={() => setDays(value)}>{label}</button>)}
  </div>;
}

// The journey of a reader, step by step. Each step shows its share of the step before it.
function steps(now) {
  return [
    { key: 'views', icon: 'eye', label: 'Views', value: now.views, note: `${plural(now.visitors, 'visitor')}` },
    { key: 'reads', icon: 'check', label: 'Read to the end', value: now.reads, note: `${rate(now.reads, now.visitors)}% of visitors` },
    { key: 'clicks', icon: 'tag', label: 'Product clicks', value: now.clicks, note: `${rate(now.clicks, now.views)}% of views` },
    { key: 'hub_visits', icon: 'globe', label: 'Hub visits', value: now.hub_visits, note: 'from article links' },
    { key: 'leads', icon: 'spark', label: 'Leads', value: now.leads, note: 'downloads, buys, enquiries' },
  ];
}
const plural = (n, word) => `${nf.format(n)} ${n === 1 ? word : `${word}s`}`;

function Notice({ missing, error }) {
  if (missing) return <div className="adm-banner"><span>Blog analytics is not set up yet. Push the migration <code>20261207000000_blog_analytics.sql</code>, then reload.</span></div>;
  if (error) return <div className="adm-banner is-error"><span>Blog analytics could not load: {error}</span></div>;
  return null;
}

/* ---------- List: the whole blog ---------- */

export function BlogPerformance({ state, days, setDays }) {
  const { stats, loading, missing, error } = state;
  const now = numbers(stats?.totals?.current);
  const before = numbers(stats?.totals?.previous);
  return <section className={`bl-perf${loading ? ' is-stale' : ''}`} aria-labelledby="bl-perf-title">
    <header className="bl-perf-head">
      <h2 id="bl-perf-title">Performance <small>all articles · last {days} days</small></h2>
      <RangeSeg days={days} setDays={setDays} />
    </header>
    <Notice missing={missing} error={error} />
    {!missing && !error && <ol className="bl-funnel">
      {steps(now).map(step => <li key={step.key} className={step.key === 'leads' ? 'is-goal' : ''}>
        <span className="bl-funnel-label"><Icon name={step.icon} /> {step.label}</span>
        <strong>{stats ? compact(step.value) : '–'}</strong>
        <small>{stats ? step.note : ' '}</small>
        {stats && <Delta now={step.value} before={before[step.key]} days={days} />}
      </li>)}
    </ol>}
  </section>;
}

/** Compact numbers for one article in the list. */
export function RowMetrics({ m, live }) {
  if (!live) return <span className="bl-metrics is-empty" aria-hidden="true" />;
  return <span className="bl-metrics" aria-label={`${m.views} views, ${rate(m.reads, m.visitors)}% read to the end, ${m.clicks} product clicks, ${m.leads} leads`}>
    <span title="Views"><Icon name="eye" /><b>{compact(m.views)}</b></span>
    <span title="Read to the end (share of visitors)"><Icon name="check" /><b>{rate(m.reads, m.visitors)}%</b></span>
    <span title="Product clicks"><Icon name="tag" /><b>{compact(m.clicks)}</b></span>
    <span title="Leads on the hub" className={m.leads ? 'is-lead' : ''}><Icon name="spark" /><b>{compact(m.leads)}</b></span>
  </span>;
}

/* ---------- Editor: one article ---------- */

function MiniChart({ daily }) {
  const max = Math.max(1, ...daily.map(d => d.views));
  const total = daily.reduce((sum, d) => sum + d.views, 0);
  const w = 10;
  return <figure className="bl-mini">
    <svg viewBox={`0 0 ${daily.length * w} 60`} preserveAspectRatio="none" role="img" aria-label={`Views per day: ${nf.format(total)} in total, at most ${nf.format(max)} in a day.`}>
      {daily.map((d, i) => <g key={d.day}>
        <rect x={i * w} y="0" width={w} height="60" className="bl-mini-hit"><title>{`${shortDate(d.day)}: ${plural(d.views, 'view')}${d.reads ? `, ${d.reads} read` : ''}${d.clicks ? `, ${plural(d.clicks, 'click')}` : ''}${d.leads ? `, ${plural(d.leads, 'lead')}` : ''}`}</title></rect>
        {d.views > 0 && <rect x={i * w + 1.5} y={60 - (d.views / max) * 58} width={w - 3} height={(d.views / max) * 58} className="bl-mini-bar" />}
      </g>)}
      <line x1="0" x2={daily.length * w} y1="60" y2="60" className="bl-mini-base" />
    </svg>
    <figcaption><span>{daily.length ? shortDate(daily[0].day) : ''}</span><span>Views per day</span><span>Today</span></figcaption>
  </figure>;
}

export function StatsPanel({ post, live }) {
  const [days, setDays] = useState(30);
  const state = useBlogStats(days, post?.id || null);
  if (!post || !live) {
    return <div className="bl-panel"><p className="bl-muted">Numbers appear here once the article is live: views, how many read to the end, product clicks and the leads it brings to the hub.</p></div>;
  }
  const { stats, loading, missing, error } = state;
  const now = numbers(stats?.totals?.current);
  const before = numbers(stats?.totals?.previous);
  const list = steps(now);
  const top = Math.max(1, ...list.map(s => s.value));
  return <div className={`bl-panel bl-statspanel${loading ? ' is-stale' : ''}`}>
    <RangeSeg days={days} setDays={setDays} full />
    <Notice missing={missing} error={error} />
    {stats && <>
      <ol className="bl-steps">
        {list.map((step, i) => <li key={step.key} className={step.key === 'leads' ? 'is-goal' : ''}>
          <span className="bl-steps-icon"><Icon name={step.icon} /></span>
          <span className="bl-steps-text"><b>{step.label}</b><small>{step.note}</small></span>
          <strong>{compact(step.value)}</strong>
          <span className="bl-steps-bar" aria-hidden="true"><i style={{ width: `${(step.value / top) * 100}%` }} /></span>
          {i === 0 && <span className="bl-steps-delta"><Delta now={now.views} before={before.views} days={days} /></span>}
        </li>)}
      </ol>

      {now.views > 0 ? <MiniChart daily={stats.daily} /> : <p className="bl-muted">No views in the last {days} days yet.</p>}

      <div className="bl-stat-block">
        <h3>Where readers come from</h3>
        {stats.sources.length ? <RankBars rows={stats.sources.map(s => ({ label: s.source, value: Number(s.visits) }))} /> : <p className="bl-muted">No visits yet.</p>}
      </div>

      <div className="bl-stat-block">
        <h3>Product cards clicked</h3>
        {stats.products.length ? <ul className="bl-stat-list">{stats.products.map((p, i) => <li key={i}>
          <span><b>{p.title || 'Unknown'}</b><small>{TYPE_LABEL[p.item_type] || 'Item'}</small></span><strong>{nf.format(p.count)}</strong>
        </li>)}</ul> : <p className="bl-muted">No clicks yet. Cards near the problem they solve get clicked most.</p>}
      </div>

      <div className="bl-stat-block">
        <h3>Leads on the hub</h3>
        {stats.leads.length ? <ul className="bl-stat-list">{stats.leads.map((l, i) => <li key={i}>
          <span><b>{l.title || 'Unknown'}</b><small>{LEAD_LABEL[l.event] || l.event} · {TYPE_LABEL[l.item_type] || 'Item'}</small></span><strong>{nf.format(l.count)}</strong>
        </li>)}</ul> : <p className="bl-muted">None yet. A lead is a download, buy click, app open or WhatsApp enquiry by someone who came from this article.</p>}
      </div>

      <p className="bl-stat-note"><Icon name="clock" /><span>Counted by URL, so changing the slug starts again from zero. Your own visits are skipped once you open the site with <code>?notrack=1</code>.</span></p>
    </>}
  </div>;
}

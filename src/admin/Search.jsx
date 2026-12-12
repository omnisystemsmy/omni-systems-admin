// Overview → Search: what people type into Google to find omnisystems.my, from Google Search Console (read-only,
// through the search-console Edge Function). Keywords, clicks, impressions, click-through rate, average position,
// pages, countries and devices. Google never shares who searched (no age, gender or identity), only totals.
import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Icon } from '../ui/shared';
import { Delta, RankBars, compact, nf } from './Dashboard';
import { FilterChips, FilterMenu, SortMenu, byNum, byText, useListFilters, yesNo } from './filters';

const RANGES = [[7, '7 days'], [28, '28 days'], [90, '90 days']];
const pct1 = n => `${(n * 100).toFixed(1)}%`;
const pos = n => (n ? n.toFixed(1) : '—');
const shortDate = value => new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short' }).format(new Date(value));
const longDate = value => new Intl.DateTimeFormat('en-MY', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value));

// Search Console names countries by ISO 3166-1 alpha-3 (mys); the display name needs alpha-2.
const ALPHA2 = { mys: 'MY', sgp: 'SG', idn: 'ID', brn: 'BN', tha: 'TH', phl: 'PH', vnm: 'VN', ind: 'IN', pak: 'PK', bgd: 'BD', chn: 'CN', hkg: 'HK', twn: 'TW', jpn: 'JP', kor: 'KR', aus: 'AU', nzl: 'NZ', usa: 'US', can: 'CA', gbr: 'GB', irl: 'IE', deu: 'DE', fra: 'FR', nld: 'NL', esp: 'ES', ita: 'IT', swe: 'SE', che: 'CH', are: 'AE', sau: 'SA', qat: 'QA', egy: 'EG', tur: 'TR', nga: 'NG', zaf: 'ZA', bra: 'BR', mex: 'MX', rus: 'RU', ukr: 'UA', pol: 'PL' };
let names;
const country = code => {
  const two = ALPHA2[String(code).toLowerCase()];
  if (!two) return String(code).toUpperCase();
  try { names ||= new Intl.DisplayNames(['en'], { type: 'region' }); return names.of(two) || two; } catch { return two; }
};
const DEVICE = { MOBILE: 'Mobile', DESKTOP: 'Desktop', TABLET: 'Tablet' };
const pagePath = url => { try { const u = new URL(url); return u.pathname + u.search || '/'; } catch { return url; } };

function useReport(days) {
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  useEffect(() => {
    let active = true;
    setState(s => ({ ...s, loading: true, error: '' }));
    supabase.functions.invoke('search-console', { body: { action: 'report', days } }).then(({ data, error }) => {
      if (!active) return;
      if (error && !data) setState({ loading: false, data: null, error: error.message || 'Search Console could not be reached.' });
      else setState({ loading: false, data, error: data?.ok || data?.setup ? '' : data?.error || '' });
    });
    return () => { active = false; };
  }, [days]);
  return state;
}

function Card({ title, aside, className = '', children, id }) {
  return <section className={`dash-card ${className}`} aria-labelledby={id}>
    <header className="dash-card-head"><h2 id={id}>{title}</h2>{aside}</header>
    {children}
  </section>;
}

// Average position: lower is better, so the arrow points the other way.
function PositionDelta({ now, before }) {
  if (!now || !before) return <span className="dash-delta">{now ? 'New in this period' : 'No data yet'}</span>;
  const change = Math.round((before - now) * 10) / 10;
  if (!change) return <span className="dash-delta">Same as the period before</span>;
  return <span className={`dash-delta ${change > 0 ? 'is-up' : 'is-down'}`} title={`${pos(before)} in the period before`}>
    <Icon name="arrow" /><b>{Math.abs(change)}</b><span className="dash-delta-vs"> {change > 0 ? 'places higher' : 'places lower'}</span>
  </span>;
}

function Kpi({ icon, label, value, children, dark }) {
  return <li className={`dash-kpi ${dark ? 'is-dark' : ''}`}>
    <span className="dash-kpi-icon"><Icon name={icon} /></span>
    <strong>{value}</strong>
    <span className="dash-kpi-label">{label}</span>
    {children}
  </li>;
}

// Impressions per day as light columns, clicks as ink columns inside them.
function DailyChart({ rows }) {
  const [active, setActive] = useState(null);
  const max = Math.max(1, ...rows.map(r => r.impressions));
  const current = active === null ? null : rows[active];
  return <div className="sc-chart">
    <div className="sc-bars" onMouseLeave={() => setActive(null)} role="img" aria-label={`Impressions and clicks per day. Highest ${nf.format(max)} impressions in a day.`}>
      {rows.map((r, i) => <div key={r.date} className={`sc-col${active === i ? ' is-active' : ''}`} onMouseEnter={() => setActive(i)}>
        <span className="sc-imp" style={{ height: `${(r.impressions / max) * 100}%` }}><span className="sc-clk" style={{ height: r.impressions ? `${Math.max(r.clicks ? 4 : 0, (r.clicks / r.impressions) * 100)}%` : 0 }} /></span>
      </div>)}
    </div>
    <div className="sc-axis"><span>{rows[0] && shortDate(rows[0].date)}</span><span>{current ? `${longDate(current.date)} · ${nf.format(current.impressions)} impressions · ${nf.format(current.clicks)} clicks` : 'Hover a day for its numbers'}</span><span>{rows.length > 1 && shortDate(rows[rows.length - 1].date)}</span></div>
    <div className="sc-legend"><span><i className="sc-key-imp" />Impressions</span><span><i className="sc-key-clk" />Clicks</span></div>
  </div>;
}

function Setup({ data }) {
  const permission = data?.setup === 'permission';
  return <Card id="sc-setup" title={permission ? 'Give the connection access in Search Console' : 'Connect Google Search Console'} className="sc-setup">
    {permission ? <ol className="sc-steps">
      <li>Open <a href="https://search.google.com/search-console" target="_blank" rel="noopener noreferrer">Search Console</a> and pick the <b>{data.site}</b> property.</li>
      <li>Settings → Users and permissions → <b>Add user</b>.</li>
      <li>Email: <code className="sc-code">{data.email}</code>, permission <b>Restricted</b>. Save, then reload this page.</li>
      <li>Wrong property? The site is set as <code className="sc-code">{data.site}</code>; change the <code>GSC_SITE_URL</code> secret if yours is a URL-prefix property (<code>https://www.omnisystems.my/</code>).</li>
    </ol> : <ol className="sc-steps">
      <li><b>Verify the site</b> in <a href="https://search.google.com/search-console" target="_blank" rel="noopener noreferrer">Search Console</a>: a Domain property for <b>omnisystems.my</b> (a DNS TXT record), then submit <code>sitemap.xml</code>.</li>
      <li>In <a href="https://console.cloud.google.com/" target="_blank" rel="noopener noreferrer">Google Cloud</a>, create a project and enable the <b>Google Search Console API</b>.</li>
      <li>IAM → Service accounts → <b>Create service account</b> (no roles needed), then Keys → Add key → <b>JSON</b>. Keep the file private.</li>
      <li>In Search Console → Settings → Users and permissions, <b>add the service account's email</b> with Restricted permission.</li>
      <li>Store the key as Supabase secrets: <code>GSC_SERVICE_ACCOUNT</code> (the whole JSON) and <code>GSC_SITE_URL</code> (<code>sc-domain:omnisystems.my</code>). Then reload this page.</li>
    </ol>}
    <p className="dash-empty">Google shares searches as totals only: the words typed, clicks, impressions, position, country and device. It never shares who searched, their age or gender.</p>
  </Card>;
}

const posBand = p => (p <= 3 ? 'top3' : p <= 10 ? 'page1' : p <= 20 ? 'page2' : 'deep');
const QUERY_DEFS = [
  { key: 'position', label: 'Position on Google', icon: 'award', type: 'options', get: r => posBand(r.position), options: [{ value: 'top3', label: 'Top 3' }, { value: 'page1', label: '4 to 10 (page 1)' }, { value: 'page2', label: '11 to 20 (page 2)' }, { value: 'deep', label: 'Beyond 20' }] },
  yesNo('brand', 'Brand searches', r => /omni/i.test(r.query), ['Mentions Omni', 'Other searches'], 'star'),
  yesNo('clicked', 'Clicks', r => r.clicks > 0, ['Got clicks', 'No clicks yet'], 'pointer'),
  { key: 'impressions', label: 'Impressions', icon: 'eye', type: 'range', step: 10, get: r => r.impressions },
  { key: 'ctr', label: 'Click-through rate', icon: 'activity', type: 'range', unit: '%', step: 0.5, get: r => Math.round(r.ctr * 1000) / 10 },
  { key: 'words', label: 'Words in the search', icon: 'search', type: 'range', unit: 'words', get: r => r.query.trim().split(/\s+/).length },
];
const QUERY_SORTS = [
  { value: 'clicks', label: 'Most clicks', icon: 'pointer', group: 'Traffic' },
  { value: 'impressions', label: 'Most impressions', icon: 'eye', group: 'Traffic' },
  { value: 'ctr', label: 'Highest click-through rate', icon: 'activity', group: 'Traffic' },
  { value: 'position', label: 'Best position', icon: 'award', group: 'Position' },
  { value: 'position-low', label: 'Worst position', icon: 'award', group: 'Position' },
  { value: 'az', label: 'Keyword, A to Z', icon: 'arrow', group: 'Keyword' },
  { value: 'za', label: 'Keyword, Z to A', icon: 'arrow', group: 'Keyword' },
];
const QUERY_SORT_BY = {
  clicks: byNum(r => r.clicks), impressions: byNum(r => r.impressions), ctr: byNum(r => r.ctr),
  position: byNum(r => r.position, 1), 'position-low': byNum(r => r.position),
  az: byText(r => r.query), za: (a, b) => byText(r => r.query)(b, a),
};

function QueryTable({ rows }) {
  const [filter, setFilter] = useState('');
  const f = useListFilters(QUERY_DEFS, { sortKey: 'adm-sort:search', sorts: QUERY_SORTS, defaultSort: 'clicks' });
  const base = useMemo(() => { const q = filter.trim().toLowerCase(); return q ? rows.filter(r => r.query.toLowerCase().includes(q)) : rows; }, [rows, filter]);
  const matched = useMemo(() => [...f.apply(base)].sort(QUERY_SORT_BY[f.sort] || QUERY_SORT_BY.clicks), [base, f.apply, f.sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = matched.slice(0, 100);
  const sort = f.sort;
  const th = (key, label) => <th scope="col" className="dash-num"><button type="button" className={`sc-sort${sort === key ? ' is-on' : ''}`} onClick={() => f.setSort(key)}>{label}</button></th>;
  return <Card id="sc-queries" title="Keywords" className="dash-span-2" aside={<span className="dash-chip">{nf.format(rows.length)} searches</span>}>
    <div className="sc-tools">
      <label className="sc-filter"><Icon name="search" /><input value={filter} onChange={event => setFilter(event.target.value)} placeholder="Filter keywords, e.g. website, puchong" aria-label="Filter keywords" /></label>
      <div className="lf-tools"><FilterMenu f={f} rows={base} /><SortMenu f={f} /></div>
    </div>
    {f.count > 0 && <div className="adm-showing"><p aria-live="polite">Showing <b>{nf.format(matched.length)}</b> of {nf.format(rows.length)} keywords</p><FilterChips f={f} /></div>}
    {shown.length ? <div className="dash-table-wrap is-scroll sc-scroll"><table className="dash-table is-rows">
      <thead><tr><th scope="col">Keyword</th>{th('clicks', 'Clicks')}{th('impressions', 'Impressions')}{th('ctr', 'CTR')}{th('position', 'Position')}</tr></thead>
      <tbody>{shown.map(r => <tr key={r.query}>
        <td><span className="sc-query">{r.query}</span></td>
        <td className="dash-num"><b>{nf.format(r.clicks)}</b></td>
        <td className="dash-num">{nf.format(r.impressions)}</td>
        <td className="dash-num">{pct1(r.ctr)}</td>
        <td className="dash-num">{pos(r.position)}</td>
      </tr>)}</tbody>
    </table></div> : <p className="dash-empty">{rows.length ? 'No keyword matches that filter.' : 'No searches recorded in this period yet. New sites take a few weeks to collect data.'}</p>}
  </Card>;
}

export default function Search() {
  const [days, setDays] = useState(28);
  const { loading, data, error } = useReport(days);
  const ok = data?.ok;
  const t = data?.totals; const p = data?.previous;

  return <div className="dash">
    <div className="dash-top">
      <div>
        <span className="eyebrow">Google Search Console</span>
        <h1>How people <em>find you.</em></h1>
        <p className="dash-sub">What people type into Google before they see or open omnisystems.my{ok && data.range ? ` · ${longDate(data.range.startDate)} to ${longDate(data.range.endDate)}` : ''}.</p>
      </div>
      <div className="dash-top-actions">
        <div className="adm-seg" role="radiogroup" aria-label="Period">
          {RANGES.map(([value, label]) => <button key={value} type="button" role="radio" aria-checked={days === value} className={days === value ? 'active' : ''} onClick={() => setDays(value)}>{label}</button>)}
        </div>
        <a className="button button-secondary" href="https://search.google.com/search-console" target="_blank" rel="noopener noreferrer"><Icon name="external" /> Search Console</a>
      </div>
    </div>

    {error && <div className="adm-banner"><span>{error}</span></div>}
    {loading && !data ? <div className="dash-skeleton" aria-busy="true"><span /><span /><span /></div>
      : data?.setup ? <div className="dash-grid"><Setup data={data} /></div>
      : ok && <>
        <ul className="dash-kpis sc-kpis" aria-label={`Last ${days} days`}>
          <Kpi dark icon="pointer" label="Clicks from Google" value={compact(t.clicks)}><Delta now={t.clicks} before={p.clicks} days={days} /></Kpi>
          <Kpi icon="eye" label="Impressions" value={compact(t.impressions)}><Delta now={t.impressions} before={p.impressions} days={days} /></Kpi>
          <Kpi icon="activity" label="Click-through rate" value={pct1(t.ctr)}><span className="dash-delta">{p.impressions ? `${pct1(p.ctr)} the period before` : 'Clicks ÷ impressions'}</span></Kpi>
          <Kpi icon="award" label="Average position" value={pos(t.position)}><PositionDelta now={t.position} before={p.position} /></Kpi>
        </ul>
        <div className="dash-grid">
          <Card id="sc-daily" title="Search performance" className="dash-span-2" aside={<span className="dash-chip">Per day</span>}>
            {data.daily.length ? <DailyChart rows={data.daily} /> : <p className="dash-empty">No search data in this period yet.</p>}
          </Card>
          <Card id="sc-countries" title="Searchers by country" aside={<span className="dash-chip">Impressions</span>}>
            {data.countries.length ? <RankBars rows={data.countries.slice(0, 8).map(r => ({ label: country(r.country), value: r.impressions }))} /> : <p className="dash-empty">No countries yet.</p>}
            <p className="sc-note">Devices: {data.devices.length ? data.devices.map(d => `${DEVICE[d.device] || d.device} ${nf.format(d.impressions)}`).join(' · ') : 'none yet'}.</p>
          </Card>
          <QueryTable rows={data.queries} />
          <Card id="sc-pages" title="Pages people land on" aside={<span className="dash-chip">From Google</span>}>
            {data.pages.length ? <RankBars rows={data.pages.slice(0, 10).map(r => ({ label: pagePath(r.page), value: r.clicks || 0 }))} /> : <p className="dash-empty">No pages yet.</p>}
            <p className="sc-note">Bars show clicks.</p>
          </Card>
        </div>
      </>}
  </div>;
}

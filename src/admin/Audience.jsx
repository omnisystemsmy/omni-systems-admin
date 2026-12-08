// Overview → Audience: who visits omnisystems.my, from Google Analytics 4 (read-only, through the analytics Edge
// Function). Age range, gender and interests come from Google signals, as totals, and only for visitors who accepted
// the site's cookie banner and whom Google knows. The Dashboard's own counter covers everyone, without cookies.
import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Icon } from '../ui/shared';
import { Delta, RankBars, compact, nf } from './Dashboard';

const RANGES = [[7, '7 days'], [28, '28 days'], [90, '90 days']];
const GA_URL = 'https://analytics.google.com/';
const shortDate = v => new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short' }).format(new Date(`${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`));
const longDate = v => new Intl.DateTimeFormat('en-MY', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`));
const pct = n => `${Math.round(n * 100)}%`;
const duration = s => (s >= 60 ? `${Math.floor(s / 60)}m ${Math.round(s % 60)}s` : `${Math.round(s)}s`);
const UNKNOWN = new Set(['unknown', '(not set)', '']);
const label = v => (UNKNOWN.has(String(v).toLowerCase()) ? 'Not known' : v);
const ageLabel = v => (UNKNOWN.has(v) ? 'Not known' : v.replace('-', ' to '));
const GENDER = { male: 'Men', female: 'Women' };
const DEVICE = { desktop: 'Computer', mobile: 'Phone', tablet: 'Tablet', 'smart tv': 'TV' };
const KIND = { new: 'New visitors', returning: 'Returning visitors' };
const EVENT = { enquiry_click: 'WhatsApp, phone or email clicks', contact_submit: 'Contact form sent', buy_click: 'Card clicks in articles', outbound_click: 'Links to other sites', article_read: 'Articles read to the end', newsletter_signup: 'Newsletter sign-ups' };
// Interests arrive as paths, e.g. "Technology/Technophiles"; the last part reads best.
const interest = v => String(v).split('/').filter(Boolean).slice(-2).join(' · ');

function useReport(days) {
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  useEffect(() => {
    let active = true;
    setState(s => ({ ...s, loading: true, error: '' }));
    supabase.functions.invoke('analytics', { body: { action: 'report', days } }).then(({ data, error }) => {
      if (!active) return;
      if (error && !data) setState({ loading: false, data: null, error: error.message || 'Google Analytics could not be reached.' });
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

function Kpi({ icon, label: text, value, children, dark }) {
  return <li className={`dash-kpi ${dark ? 'is-dark' : ''}`}>
    <span className="dash-kpi-icon"><Icon name={icon} /></span>
    <strong>{value}</strong>
    <span className="dash-kpi-label">{text}</span>
    {children}
  </li>;
}

// A share card: known groups as bars, the unknown part as a note (Google withholds what it does not know).
function Share({ id, title, rows, name, map = v => v, empty, chip = 'Users', className }) {
  const known = rows.filter(r => !UNKNOWN.has(String(r[name]).toLowerCase()));
  const unknown = rows.filter(r => UNKNOWN.has(String(r[name]).toLowerCase())).reduce((s, r) => s + r.activeUsers, 0);
  const total = known.reduce((s, r) => s + r.activeUsers, 0) + unknown;
  return <Card id={id} title={title} className={className} aside={<span className="dash-chip">{chip}</span>}>
    {known.length ? <RankBars rows={known.map(r => ({ label: map(r[name]), value: r.activeUsers }))} /> : <p className="dash-empty">{empty}</p>}
    {unknown > 0 && <p className="sc-note">Not known for {nf.format(unknown)} of {nf.format(total)} users ({pct(unknown / total)}).</p>}
  </Card>;
}

function DailyChart({ rows }) {
  const [active, setActive] = useState(null);
  const max = Math.max(1, ...rows.map(r => r.activeUsers));
  const current = active === null ? null : rows[active];
  return <div className="sc-chart">
    <div className="sc-bars" onMouseLeave={() => setActive(null)} role="img" aria-label={`Users per day. Highest ${nf.format(max)} in a day.`}>
      {rows.map((r, i) => <div key={r.date} className={`sc-col${active === i ? ' is-active' : ''}`} onMouseEnter={() => setActive(i)}>
        <span className="sc-imp" style={{ height: `${(r.activeUsers / max) * 100}%` }}><span className="sc-clk" style={{ height: r.activeUsers ? `${(r.newUsers / r.activeUsers) * 100}%` : 0 }} /></span>
      </div>)}
    </div>
    <div className="sc-axis"><span>{rows[0] && shortDate(rows[0].date)}</span><span>{current ? `${longDate(current.date)} · ${nf.format(current.activeUsers)} users · ${nf.format(current.newUsers)} new` : 'Hover a day for its numbers'}</span><span>{rows.length > 1 && shortDate(rows[rows.length - 1].date)}</span></div>
    <div className="sc-legend"><span><i className="sc-key-clk" />New</span><span><i className="sc-key-imp" />Returning</span></div>
  </div>;
}

function Setup({ data }) {
  const email = data?.email;
  const steps = {
    key: 'No service-account key is set. Add GA_SERVICE_ACCOUNT, or reuse the Search Console key (GSC_SERVICE_ACCOUNT).',
    property: 'GA4_PROPERTY_ID is not set, or it is not a GA4 property id.',
    permission: 'The service account cannot read this property yet.',
    api: 'The Google Analytics Data API is not enabled in the Google Cloud project.',
  };
  return <Card id="ga-setup" title="Connect Google Analytics 4" className="sc-setup">
    {data?.setup && <p className="gbp-lead"><b>Now:</b> {steps[data.setup] || data.error}</p>}
    <ol className="sc-steps">
      <li><b>Create the property</b> at <a href={GA_URL} target="_blank" rel="noopener noreferrer">analytics.google.com</a>: Admin → Create → Property, name Omni Systems, time zone Malaysia, currency MYR. Add a <b>Web</b> data stream for <b>https://omnisystems.my</b> and copy its <b>Measurement ID</b> (G-…).</li>
      <li><b>On the website</b>: in Vercel → the website project → Settings → Environment Variables, add <code>NEXT_PUBLIC_GA_ID</code> = the G- id, then redeploy. The cookie banner appears and GA4 loads only for visitors who accept.</li>
      <li><b>Turn on demographics</b>: Admin → Data collection and modification → Data collection → <b>Google signals data collection</b> on. In Admin → Data retention choose <b>14 months</b>, and in Account settings turn off data sharing with Google for products and services (the privacy notice says so).</li>
      <li><b>Let the admin read it</b>: in <a href="https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com" target="_blank" rel="noopener noreferrer">Google Cloud</a> enable the <b>Google Analytics Data API</b>. In GA4 → Admin → Property access management → Add users, add {email ? <code className="sc-code">{email}</code> : 'the service account email'} as <b>Viewer</b>.</li>
      <li><b>Supabase secret</b> <code>GA4_PROPERTY_ID</code> = the numeric <b>Property ID</b> (Admin → Property details, about 9 digits), not the G- id. The Search Console key is reused, so no new key is needed. Then reload this page.</li>
    </ol>
    <p className="dash-empty">Age, gender and interests are estimates from Google, shown as totals and only once enough visitors are known; Google withholds small groups.</p>
  </Card>;
}

export default function Audience() {
  const [days, setDays] = useState(28);
  const { loading, data, error } = useReport(days);
  const ok = data?.ok;
  const t = data?.totals?.now; const p = data?.totals?.before;
  const returning = ok ? data.kind.find(k => k.kind === 'returning')?.activeUsers || 0 : 0;

  return <div className="dash">
    <div className="dash-top">
      <div>
        <span className="eyebrow">Google Analytics 4</span>
        <h1>Who your <em>visitors are.</em></h1>
        <p className="dash-sub">{ok ? `Visitors who accepted analytics cookies, last ${days} days.${data.live ? ` ${nf.format(data.live)} on the site now.` : ''}` : 'Age range, gender, interests and where visitors come from.'}</p>
      </div>
      <div className="dash-top-actions">
        <div className="adm-seg" role="radiogroup" aria-label="Period">
          {RANGES.map(([value, text]) => <button key={value} type="button" role="radio" aria-checked={days === value} className={days === value ? 'active' : ''} onClick={() => setDays(value)}>{text}</button>)}
        </div>
        <a className="button button-secondary" href={GA_URL} target="_blank" rel="noopener noreferrer"><Icon name="external" /> Analytics</a>
      </div>
    </div>

    {error && <div className="adm-banner"><span>{error}</span></div>}
    {loading && !data ? <div className="dash-skeleton" aria-busy="true"><span /><span /><span /></div>
      : data?.setup ? <div className="dash-grid"><Setup data={data} /></div>
      : ok && <>
        <ul className="dash-kpis sc-kpis" aria-label={`Last ${days} days`}>
          <Kpi dark icon="users" label="Users" value={compact(t.activeUsers)}><Delta now={t.activeUsers} before={p.activeUsers} days={days} /></Kpi>
          <Kpi icon="user" label="Returning users" value={compact(returning)}><span className="dash-delta">{t.activeUsers ? `${pct(returning / t.activeUsers)} of users` : 'No data yet'}</span></Kpi>
          <Kpi icon="activity" label="Engaged sessions" value={pct(t.engagementRate)}><span className="dash-delta">{p.sessions ? `${pct(p.engagementRate)} the period before` : 'Stayed 10s+, or 2+ pages'}</span></Kpi>
          <Kpi icon="clock" label="Average visit" value={duration(t.averageSessionDuration)}><span className="dash-delta">{nf.format(t.screenPageViews)} page views</span></Kpi>
        </ul>
        <div className="dash-grid">
          <Card id="ga-daily" title="Users" className="dash-span-2" aside={<span className="dash-chip">Per day</span>}>
            {t.activeUsers ? <DailyChart rows={data.daily} /> : <p className="dash-empty">No visitors in this period yet. GA4 counts only visitors who accept the cookie banner.</p>}
          </Card>
          <Share id="ga-age" title="Age range" rows={data.age} name="age" map={ageLabel} empty="Not enough known visitors yet. Google shows age once it is sure of enough people." />
          <Share id="ga-gender" title="Gender" rows={data.gender} name="gender" map={v => GENDER[v] || label(v)} empty="Not enough known visitors yet." />
          <Share id="ga-interests" title="Interests" rows={data.interests} name="interest" map={interest} className="dash-span-2" empty="Not enough known visitors yet. Interests appear once Google signals has data." />
          <Share id="ga-countries" title="Countries" rows={data.countries} name="country" map={label} empty="No countries yet." />
          <Share id="ga-cities" title="Cities" rows={data.cities} name="city" map={label} empty="No cities yet." />
          <Card id="ga-channels" title="How they arrived" aside={<span className="dash-chip">Sessions</span>}>
            {data.channels.length ? <RankBars rows={data.channels.map(r => ({ label: label(r.channel), value: r.sessions }))} /> : <p className="dash-empty">No sessions yet.</p>}
            {data.sources.length > 0 && <p className="sc-note">Top sources: {data.sources.slice(0, 6).map(r => `${label(r.source)} ${nf.format(r.sessions)}`).join(' · ')}.</p>}
          </Card>
          <Share id="ga-devices" title="Devices" rows={data.devices} name="device" map={v => DEVICE[v] || label(v)} empty="No devices yet." />
          <Share id="ga-kind" title="New or returning" rows={data.kind} name="kind" map={v => KIND[v] || label(v)} empty="No visitors yet." />
          <Share id="ga-lang" title="Browser language" rows={data.languages} name="language" map={label} empty="No languages yet." />
          <Card id="ga-events" title="What they did" className="dash-span-2" aside={<span className="dash-chip">Events</span>}>
            {data.events.length ? <RankBars rows={data.events.map(r => ({ label: EVENT[r.event] || r.event, value: r.eventCount }))} /> : <p className="dash-empty">No enquiries or clicks recorded in GA4 yet.</p>}
          </Card>
        </div>
      </>}
  </div>;
}

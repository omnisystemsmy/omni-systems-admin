// Overview → Business: the Google Business Profile, managed from the admin through the business-profile Edge
// Function. Performance (views on Search and Maps, calls, website clicks, directions, chats) with the words people
// searched, reviews and replies, updates (posts) and photos. Google only answers once the Cloud project is approved
// for the Business Profile APIs, so the setup card walks through that first.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Icon } from '../ui/shared';
import { ConfirmDialog, Field, friendlyError, toast, uploadFile } from './controls';
import { Delta, RankBars, compact, nf } from './Dashboard';

const TABS = [['performance', 'Performance'], ['reviews', 'Reviews'], ['posts', 'Updates'], ['photos', 'Photos']];
const RANGES = [[7, '7 days'], [28, '28 days'], [90, '90 days'], [180, '6 months']];
const MONTHS = [[1, 'Last month'], [3, '3 months'], [6, '6 months']];
const CTA = [['', 'No button'], ['LEARN_MORE', 'Learn more'], ['BOOK', 'Book'], ['ORDER', 'Order online'], ['SHOP', 'Buy'], ['SIGN_UP', 'Sign up'], ['CALL', 'Call now']];
const CTA_LABEL = Object.fromEntries(CTA);
const CATEGORIES = [['ADDITIONAL', 'Other'], ['COVER', 'Cover'], ['LOGO', 'Logo'], ['EXTERIOR', 'Exterior'], ['INTERIOR', 'Interior'], ['AT_WORK', 'At work'], ['TEAMS', 'Team'], ['PRODUCT', 'Product']];
const CATEGORY_LABEL = Object.fromEntries(CATEGORIES);
const POST_STATE = { LIVE: 'Live', PROCESSING: 'Processing', REJECTED: 'Rejected' };
const PROFILE_URL = 'https://business.google.com/';

const day = value => new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value));
const shortDate = value => new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short' }).format(new Date(value));
const month = value => { const [y, m] = value.split('-').map(Number); return new Intl.DateTimeFormat('en-MY', { month: 'short', year: 'numeric' }).format(new Date(y, m - 1, 1)); };

async function gbp(action, extra = {}) {
  const { data, error } = await supabase.functions.invoke('business-profile', { body: { action, ...extra } });
  if (data) return data;
  try { const body = await error?.context?.json?.(); if (body) return body; } catch { /* not JSON */ }
  return { ok: false, error: error?.message || 'Google Business Profile could not be reached.' };
}

function useGbp(action, extra, deps) {
  const [state, setState] = useState({ loading: true, data: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let active = true;
    setState(s => ({ ...s, loading: true }));
    gbp(action, extra).then(data => { if (active) setState({ loading: false, data }); });
    return () => { active = false; };
  }, [...deps, tick]);
  return { ...state, reload: () => setTick(t => t + 1) };
}

function Card({ title, aside, className = '', children, id }) {
  return <section className={`dash-card ${className}`} aria-labelledby={id}>
    <header className="dash-card-head"><h2 id={id}>{title}</h2>{aside}</header>
    {children}
  </section>;
}

function Kpi({ icon, label, value, children, dark }) {
  return <li className={`dash-kpi ${dark ? 'is-dark' : ''}`}>
    <span className="dash-kpi-icon"><Icon name={icon} /></span>
    <strong>{value}</strong>
    <span className="dash-kpi-label">{label}</span>
    {children}
  </li>;
}

function Stars({ value, label }) {
  return <span className="gbp-stars" role="img" aria-label={label || `${value} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map(n => <i key={n} className={n <= Math.round(value) ? 'is-on' : ''}><Icon name="star" /></i>)}
  </span>;
}

function Problem({ data, onRetry }) {
  if (!data || data.ok || data.setup) return null;
  return <div className="adm-banner"><span>{data.error}</span>{onRetry && <button className="button button-secondary" type="button" onClick={onRetry}>Try again</button>}</div>;
}

// ---------------------------------------------------------------------------
// Setup: OAuth client, Google's approval, sign-in and the location
// ---------------------------------------------------------------------------
function CopyCode({ value }) {
  return <span className="gbp-copy"><code className="sc-code">{value}</code>
    <button type="button" className="dash-link-btn" onClick={() => navigator.clipboard?.writeText(value).then(() => toast('Copied.'))}><Icon name="copy" /> Copy</button>
  </span>;
}

const APIS = ['My Business Account Management API', 'My Business Business Information API', 'Business Profile Performance API', 'Google My Business API'];

function ApplySteps({ redirect, showClient }) {
  return <ol className="sc-steps">
    <li><b>Ask Google for access.</b> In <a href="https://console.cloud.google.com/" target="_blank" rel="noopener noreferrer">Google Cloud</a>, open the project (the Omni Systems one used for Search Console) and copy its <b>project number</b> from the dashboard. Then send the <a href="https://support.google.com/business/contact/api_default" target="_blank" rel="noopener noreferrer">Business Profile API access form</a>: choose "Application for Basic API Access", use the email that manages the profile, and give the project number and the website omnisystems.my. Google replies by email, usually within days to a few weeks.</li>
    <li><b>Enable the APIs</b> in APIs and services → Library: {APIS.map((a, i) => <React.Fragment key={a}>{i ? ', ' : ''}<b>{a}</b></React.Fragment>)}. The last one only appears once Google approves the project.</li>
    {showClient && <>
      <li><b>OAuth consent screen</b> (Google Auth Platform → Branding and Audience): app name Omni Systems Admin, user type External, then set the publishing status to <b>In production</b>. In Testing, Google signs the admin out every 7 days. Google may show "unverified app" when you connect; that is expected for your own app, choose Advanced → Continue.</li>
      <li><b>Create the OAuth client</b>: Clients → Create client → <b>Web application</b>. Under Authorised redirect URIs add <CopyCode value={redirect} /></li>
      <li><b>Store it in Supabase</b> (Edge Functions → Secrets): <code>GBP_CLIENT_ID</code> and <code>GBP_CLIENT_SECRET</code> from the client you made. Then reload this page.</li>
    </>}
  </ol>;
}

function Setup({ status, onConnect, connecting, onRetry, retrying, onDisconnect }) {
  const c = status.connection;
  if (!status.configured) return <Card id="gbp-setup" title="Connect Google Business Profile" className="sc-setup">
    <p className="gbp-lead">A few steps on Google's side before the admin can manage the profile. Start with step 1 today: Google's approval is the slow part.</p>
    <ApplySteps redirect={status.redirect_uri} showClient />
  </Card>;

  if (!c) return <Card id="gbp-setup" title="Connect Google Business Profile" className="sc-setup">
    <p className="gbp-lead">Sign in with the Google account that owns or manages the Omni Systems profile on business.google.com.</p>
    <div className="gbp-actions"><button className="button button-primary" type="button" onClick={onConnect} disabled={connecting}><Icon name="link" /> {connecting ? 'Opening Google…' : 'Connect Google'}</button></div>
    <details className="gbp-more"><summary>Still waiting for Google's approval?</summary><ApplySteps redirect={status.redirect_uri} /></details>
  </Card>;

  if (c.status === 'pending_access') return <Card id="gbp-setup" title="Waiting for Google" className="sc-setup" aside={<span className="dash-chip">Signed in</span>}>
    <p className="gbp-lead">Signed in as <b>{c.email || 'your Google account'}</b>. Google has not opened the Business Profile APIs to this project yet, so there is nothing to show. This page checks again each time you open it, and switches on by itself once Google approves.</p>
    {c.detail && <p className="sc-note">Google said: {c.detail}</p>}
    <div className="gbp-actions">
      <button className="button button-primary" type="button" onClick={onRetry} disabled={retrying}>{retrying ? 'Checking…' : 'Check again'}</button>
      <button className="button button-secondary" type="button" onClick={onDisconnect}>Disconnect</button>
    </div>
    <details className="gbp-more"><summary>What to do while you wait</summary><ApplySteps redirect={status.redirect_uri} /></details>
  </Card>;

  return <Card id="gbp-setup" title="Connect again" className="sc-setup">
    <p className="gbp-lead">{c.detail || 'The connection to Google stopped working.'}</p>
    <div className="gbp-actions">
      <button className="button button-primary" type="button" onClick={onConnect} disabled={connecting}><Icon name="link" /> {connecting ? 'Opening Google…' : 'Connect Google'}</button>
      <button className="button button-secondary" type="button" onClick={onDisconnect}>Disconnect</button>
    </div>
  </Card>;
}

function ChooseLocation({ onChosen }) {
  const { loading, data } = useGbp('places', {}, []);
  const [busy, setBusy] = useState('');
  const choose = async location => {
    setBusy(location);
    const result = await gbp('select', { location });
    setBusy('');
    if (result.ok) { toast('Profile selected.'); onChosen(); } else toast(result.error, 'error');
  };
  return <Card id="gbp-places" title="Which profile should the admin manage?" className="sc-setup">
    {loading ? <p className="dash-empty">Loading your profiles…</p> : data?.ok ? <ul className="gbp-places">
      {data.places.map(p => <li key={p.location}>
        <div><b>{p.title}</b><small>{p.address || p.account_name}</small></div>
        <button className="button button-secondary" type="button" onClick={() => choose(p.location)} disabled={Boolean(busy)}>{busy === p.location ? 'Saving…' : 'Manage this one'}</button>
      </li>)}
    </ul> : <p className="dash-empty">{data?.error}</p>}
  </Card>;
}

// ---------------------------------------------------------------------------
// Performance
// ---------------------------------------------------------------------------
const views = r => r.search_mobile + r.search_desktop + r.maps_mobile + r.maps_desktop;

function ViewsChart({ rows }) {
  const [active, setActive] = useState(null);
  const max = Math.max(1, ...rows.map(views));
  const current = active === null ? null : rows[active];
  return <div className="sc-chart">
    <div className="sc-bars" onMouseLeave={() => setActive(null)} role="img" aria-label={`Profile views per day. Highest ${nf.format(max)} in a day.`}>
      {rows.map((r, i) => {
        const total = views(r); const search = r.search_mobile + r.search_desktop;
        return <div key={r.date} className={`sc-col${active === i ? ' is-active' : ''}`} onMouseEnter={() => setActive(i)}>
          <span className="sc-imp" style={{ height: `${(total / max) * 100}%` }}><span className="sc-clk" style={{ height: total ? `${(search / total) * 100}%` : 0 }} /></span>
        </div>;
      })}
    </div>
    <div className="sc-axis"><span>{rows[0] && shortDate(rows[0].date)}</span><span>{current ? `${day(current.date)} · ${nf.format(current.search_mobile + current.search_desktop)} on Search · ${nf.format(current.maps_mobile + current.maps_desktop)} on Maps` : 'Hover a day for its numbers'}</span><span>{rows.length > 1 && shortDate(rows[rows.length - 1].date)}</span></div>
    <div className="sc-legend"><span><i className="sc-key-clk" />Google Search</span><span><i className="sc-key-imp" />Google Maps</span></div>
  </div>;
}

function Keywords({ data, months, setMonths }) {
  const [filter, setFilter] = useState('');
  const rows = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return data.list.filter(k => !f || k.keyword.toLowerCase().includes(f)).sort((a, b) => (b.value ?? b.below ?? 0) - (a.value ?? a.below ?? 0));
  }, [data, filter]);
  return <Card id="gbp-keywords" title="What people searched to find you" className="dash-span-2" aside={<span className="dash-chip">{month(data.from)}{data.from !== data.to ? ` to ${month(data.to)}` : ''}</span>}>
    <div className="gbp-row">
      <label className="sc-filter gbp-grow"><Icon name="search" /><input value={filter} onChange={event => setFilter(event.target.value)} placeholder="Filter, e.g. software, puchong" aria-label="Filter keywords" /></label>
      <div className="adm-seg" role="radiogroup" aria-label="Months">
        {MONTHS.map(([value, label]) => <button key={value} type="button" role="radio" aria-checked={months === value} className={months === value ? 'active' : ''} onClick={() => setMonths(value)}>{label}</button>)}
      </div>
    </div>
    {rows.length ? <div className="dash-table-wrap is-scroll sc-scroll"><table className="dash-table is-rows">
      <thead><tr><th scope="col">Search on Google Search or Maps</th><th scope="col" className="dash-num">Times the profile showed</th></tr></thead>
      <tbody>{rows.map(k => <tr key={k.keyword}><td><span className="sc-query">{k.keyword}</span></td><td className="dash-num">{k.value != null ? <b>{nf.format(k.value)}</b> : `Fewer than ${nf.format(k.below)}`}</td></tr>)}</tbody>
    </table></div> : <p className="dash-empty">{data.list.length ? 'No keyword matches that filter.' : 'No searches recorded for these months yet. Google lists a word once enough people have used it.'}</p>}
    <p className="sc-note">Google counts each person once a month per word, and rounds small numbers to "fewer than".</p>
  </Card>;
}

function Performance() {
  const [days, setDays] = useState(28);
  const [months, setMonths] = useState(3);
  const { loading, data, reload } = useGbp('overview', { days, months }, [days, months]);
  const t = data?.totals; const p = data?.previous;
  const sum = (o, keys) => keys.reduce((s, k) => s + (o?.[k] || 0), 0);
  const SEARCH = ['search_mobile', 'search_desktop']; const MAPS = ['maps_mobile', 'maps_desktop'];
  return <>
    <div className="gbp-toolbar">
      <p className="dash-sub">{data?.ok ? `${day(data.range.start)} to ${day(data.range.end)}. Google publishes these a few days late.` : 'Views and actions on the Google profile.'}</p>
      <div className="adm-seg" role="radiogroup" aria-label="Period">
        {RANGES.map(([value, label]) => <button key={value} type="button" role="radio" aria-checked={days === value} className={days === value ? 'active' : ''} onClick={() => setDays(value)}>{label}</button>)}
      </div>
    </div>
    <Problem data={data} onRetry={reload} />
    {loading && !data ? <div className="dash-skeleton" aria-busy="true"><span /><span /><span /></div> : data?.ok && <>
      <ul className="dash-kpis sc-kpis" aria-label={`Last ${days} days`}>
        <Kpi dark icon="eye" label="Profile views" value={compact(sum(t, [...SEARCH, ...MAPS]))}><Delta now={sum(t, [...SEARCH, ...MAPS])} before={sum(p, [...SEARCH, ...MAPS])} days={days} /></Kpi>
        <Kpi icon="globe" label="Website clicks" value={compact(t.website)}><Delta now={t.website} before={p.website} days={days} /></Kpi>
        <Kpi icon="phone" label="Calls" value={compact(t.calls)}><Delta now={t.calls} before={p.calls} days={days} /></Kpi>
        <Kpi icon="pointer" label="Direction requests" value={compact(t.directions)}><Delta now={t.directions} before={p.directions} days={days} /></Kpi>
      </ul>
      <div className="dash-grid">
        <Card id="gbp-views" title="Profile views" className="dash-span-2" aside={<span className="dash-chip">Per day</span>}>
          {sum(t, [...SEARCH, ...MAPS]) ? <ViewsChart rows={data.daily} /> : <p className="dash-empty">No views in this period yet.</p>}
        </Card>
        <Card id="gbp-where" title="Where they saw you" aside={<span className="dash-chip">Views</span>}>
          <RankBars rows={[
            { label: 'Search on a phone', value: t.search_mobile }, { label: 'Search on a computer', value: t.search_desktop },
            { label: 'Maps on a phone', value: t.maps_mobile }, { label: 'Maps on a computer', value: t.maps_desktop },
          ]} />
          <p className="sc-note">Chats started: {nf.format(t.chats)}.</p>
        </Card>
        <Keywords data={data.keywords} months={months} setMonths={setMonths} />
        <Card id="gbp-actions" title="What they did" aside={<span className="dash-chip">Actions</span>}>
          <RankBars rows={[
            { label: 'Opened the website', value: t.website }, { label: 'Called', value: t.calls },
            { label: 'Asked for directions', value: t.directions }, { label: 'Started a chat', value: t.chats },
          ]} />
          <p className="sc-note">Google shares totals only, never who viewed the profile, their age or gender.</p>
        </Card>
      </div>
    </>}
  </>;
}

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------
function ReviewItem({ review, onChange }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(review.reply?.comment || '');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const save = async () => {
    setBusy(true);
    const result = await gbp('reply', { review: review.name, comment: text });
    setBusy(false);
    if (!result.ok) return toast(result.error, 'error');
    toast('Reply posted on Google.');
    setEditing(false);
    onChange({ ...review, reply: result.reply });
  };
  const remove = async () => {
    setBusy(true);
    const result = await gbp('unreply', { review: review.name });
    setBusy(false); setConfirm(false);
    if (!result.ok) return toast(result.error, 'error');
    toast('Reply deleted.');
    setText('');
    onChange({ ...review, reply: null });
  };
  return <li className="gbp-review">
    <header>
      {review.photo ? <img src={review.photo} alt="" referrerPolicy="no-referrer" /> : <span className="gbp-avatar" aria-hidden="true">{review.reviewer.slice(0, 1)}</span>}
      <div><b>{review.reviewer}</b><small><Stars value={review.stars} /> · {day(review.created)}</small></div>
      {!review.reply && <span className="dash-chip">Needs a reply</span>}
    </header>
    {review.comment ? <p>{review.comment}</p> : <p className="gbp-muted">A rating without a comment.</p>}
    {review.reply && !editing && <div className="gbp-reply">
      <small>Your reply · {day(review.reply.updated)}</small>
      <p>{review.reply.comment}</p>
      <div className="gbp-actions"><button className="dash-link-btn" type="button" onClick={() => { setText(review.reply.comment); setEditing(true); }}>Edit</button><button className="dash-link-btn" type="button" onClick={() => setConfirm(true)}>Delete</button></div>
    </div>}
    {(!review.reply || editing) && <div className="gbp-reply-form">
      <Field label={review.reply ? 'Edit your reply' : 'Reply publicly'} hint="Shown under the review on Google, signed as the business.">
        <textarea rows={3} value={text} onChange={event => setText(event.target.value)} maxLength={4000} placeholder="Thank you for the kind words…" />
      </Field>
      <div className="gbp-actions">
        <button className="button button-primary" type="button" onClick={save} disabled={busy || !text.trim()}>{busy ? 'Posting…' : 'Post reply'}</button>
        {editing && <button className="button button-secondary" type="button" onClick={() => setEditing(false)} disabled={busy}>Cancel</button>}
      </div>
    </div>}
    {confirm && <ConfirmDialog title="Delete this reply?" text="It is removed from Google straight away." onConfirm={remove} onCancel={() => setConfirm(false)} busy={busy} />}
  </li>;
}

function Reviews() {
  const { loading, data, reload } = useGbp('reviews', {}, []);
  const [list, setList] = useState([]);
  const [show, setShow] = useState('all');
  useEffect(() => { if (data?.ok) setList(data.reviews); }, [data]);
  const waiting = list.filter(r => !r.reply).length;
  const shown = show === 'open' ? list.filter(r => !r.reply) : list;
  const counts = [5, 4, 3, 2, 1].map(n => ({ label: `${n} star${n > 1 ? 's' : ''}`, value: list.filter(r => r.stars === n).length }));
  return <>
    <Problem data={data} onRetry={reload} />
    {loading && !data ? <div className="dash-skeleton" aria-busy="true"><span /><span /><span /></div> : data?.ok && <div className="dash-grid">
      <Card id="gbp-rating" title="Rating">
        <div className="gbp-score"><strong>{data.average ? data.average.toFixed(1) : '—'}</strong><div><Stars value={data.average} /><small>{nf.format(data.total)} review{data.total === 1 ? '' : 's'} on Google</small></div></div>
        {list.length > 0 && <RankBars rows={counts} />}
        <p className="sc-note">Reviews cannot be edited or removed by the business. You can reply, or report one on Google if it breaks Google's rules.</p>
      </Card>
      <Card id="gbp-reviews" title="Reviews" className="dash-span-2" aside={<div className="adm-seg" role="radiogroup" aria-label="Show">
        <button type="button" role="radio" aria-checked={show === 'all'} className={show === 'all' ? 'active' : ''} onClick={() => setShow('all')}>All</button>
        <button type="button" role="radio" aria-checked={show === 'open'} className={show === 'open' ? 'active' : ''} onClick={() => setShow('open')}>Needs a reply ({waiting})</button>
      </div>}>
        {shown.length ? <ul className="gbp-reviews">{shown.map(r => <ReviewItem key={r.name} review={r} onChange={next => setList(all => all.map(x => (x.name === next.name ? next : x)))} />)}</ul>
          : <p className="dash-empty">{list.length ? 'Every review has a reply.' : 'No reviews yet. Ask happy clients to leave one from the profile on Google Maps.'}</p>}
      </Card>
    </div>}
  </>;
}

// ---------------------------------------------------------------------------
// Updates (posts) and photos
// ---------------------------------------------------------------------------
// Google takes JPG or PNG between 10 KB and 5 MB, at least 250 × 250 (720 × 720 or larger looks best).
function PhotoPicker({ value, onChange, label = 'Photo' }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const pick = async file => {
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) return toast('Google takes JPG or PNG photos only.', 'error');
    if (file.size < 10 * 1024 || file.size > 5 * 1024 * 1024) return toast('Use a photo between 10 KB and 5 MB.', 'error');
    setBusy(true);
    try { onChange(await uploadFile('covers', file, 'business')); } catch (error) { toast(friendlyError(error), 'error'); }
    finally { setBusy(false); if (inputRef.current) inputRef.current.value = ''; }
  };
  return <div className="adm-field"><span>{label}</span>
    <div className={`gbp-photo-pick ${value ? 'has-value' : ''}`}>
      {value ? <img src={value} alt="" /> : <span className="gbp-muted"><Icon name="image" /> JPG or PNG, 720 × 720 or larger, up to 5 MB</span>}
      <div className="gbp-actions">
        <button className="button button-secondary" type="button" onClick={() => inputRef.current?.click()} disabled={busy}><Icon name="upload" /> {busy ? 'Uploading…' : value ? 'Replace' : 'Choose photo'}</button>
        {value && <button className="button button-secondary" type="button" onClick={() => onChange('')} disabled={busy}>Remove</button>}
      </div>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png" hidden onChange={event => pick(event.target.files?.[0])} />
    </div>
  </div>;
}

const BLANK_POST = { summary: '', language: 'en', cta: 'LEARN_MORE', url: 'https://omnisystems.my/', photo: '' };

function Posts() {
  const { loading, data, reload } = useGbp('posts', {}, []);
  const [draft, setDraft] = useState(BLANK_POST);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const set = patch => setDraft(d => ({ ...d, ...patch }));
  const needsUrl = draft.cta && draft.cta !== 'CALL';
  const publish = async () => {
    setBusy(true);
    const result = await gbp('post', { ...draft, cta: draft.cta || undefined, url: needsUrl ? draft.url.trim() : undefined, photo: draft.photo || undefined });
    setBusy(false);
    if (!result.ok) return toast(result.error, 'error');
    toast(result.state === 'LIVE' ? 'Posted on Google.' : 'Sent to Google. It shows once Google has checked it.');
    setDraft(BLANK_POST);
    reload();
  };
  const remove = async () => {
    setDeleting(true);
    const result = await gbp('unpost', { name: removing.name });
    setDeleting(false); setRemoving(null);
    if (!result.ok) return toast(result.error, 'error');
    toast('Update deleted.');
    reload();
  };
  return <>
    <Problem data={data} onRetry={reload} />
    <div className="dash-grid">
      <Card id="gbp-compose" title="New update" className="gbp-compose">
        <Field label="Text" hint={`${draft.summary.length} / 1,500. Shown on the profile in Search and Maps. No phone numbers in the text; Google rejects them.`}>
          <textarea rows={6} value={draft.summary} maxLength={1500} onChange={event => set({ summary: event.target.value })} placeholder="What's new: a launched project, a new service, an offer…" />
        </Field>
        <div className="adm-field"><span>Language</span><div className="adm-seg adm-seg-full" role="radiogroup" aria-label="Language">
          {[['en', 'English'], ['ms', 'Bahasa Melayu']].map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={draft.language === v} className={draft.language === v ? 'active' : ''} onClick={() => set({ language: v })}>{l}</button>)}
        </div></div>
        <Field label="Button"><select value={draft.cta} onChange={event => set({ cta: event.target.value })}>{CTA.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        {needsUrl && <Field label="Button link"><input type="url" value={draft.url} onChange={event => set({ url: event.target.value })} placeholder="https://omnisystems.my/…" /></Field>}
        <PhotoPicker value={draft.photo} onChange={photo => set({ photo })} label="Photo (optional)" />
        <button className="button button-primary" type="button" onClick={publish} disabled={busy || !draft.summary.trim() || (needsUrl && !/^https:\/\/\S+$/i.test(draft.url.trim()))}><Icon name="send" /> {busy ? 'Posting…' : 'Post to Google'}</button>
      </Card>
      <Card id="gbp-posts" title="On the profile" className="dash-span-2" aside={data?.ok && <span className="dash-chip">{data.posts.length} update{data.posts.length === 1 ? '' : 's'}</span>}>
        {loading && !data ? <p className="dash-empty">Loading…</p> : data?.ok && (data.posts.length ? <ul className="gbp-posts">
          {data.posts.map(p => <li key={p.name}>
            {p.photo && <img src={p.photo} alt="" referrerPolicy="no-referrer" />}
            <div>
              <small>{POST_STATE[p.state] || p.state} · {day(p.created)}{p.cta ? ` · ${CTA_LABEL[p.cta.type] || p.cta.type}` : ''}</small>
              <p>{p.summary}</p>
              <div className="gbp-actions">
                {p.link && <a className="dash-link-btn" href={p.link} target="_blank" rel="noopener noreferrer"><Icon name="external" /> View on Google</a>}
                <button className="dash-link-btn" type="button" onClick={() => setRemoving(p)}><Icon name="trash" /> Delete</button>
              </div>
            </div>
          </li>)}
        </ul> : <p className="dash-empty">No updates yet. Posting one now and then keeps the profile fresh in Search and Maps.</p>)}
      </Card>
    </div>
    {removing && <ConfirmDialog title="Delete this update?" text="It is removed from the Google profile straight away." onConfirm={remove} onCancel={() => setRemoving(null)} busy={deleting} />}
  </>;
}

function Photos() {
  const { loading, data, reload } = useGbp('photos', {}, []);
  const [url, setUrl] = useState('');
  const [category, setCategory] = useState('ADDITIONAL');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const add = async () => {
    setBusy(true);
    const result = await gbp('photo', { url, category });
    setBusy(false);
    if (!result.ok) return toast(result.error, 'error');
    toast('Photo sent to Google. It shows once Google has processed it.');
    setUrl('');
    reload();
  };
  const remove = async () => {
    setDeleting(true);
    const result = await gbp('unphoto', { name: removing.name });
    setDeleting(false); setRemoving(null);
    if (!result.ok) return toast(result.error, 'error');
    toast('Photo deleted.');
    reload();
  };
  return <>
    <Problem data={data} onRetry={reload} />
    <div className="dash-grid">
      <Card id="gbp-add-photo" title="Add a photo" className="gbp-compose">
        <PhotoPicker value={url} onChange={setUrl} />
        <Field label="Type" hint="Cover and logo replace the current ones."><select value={category} onChange={event => setCategory(event.target.value)}>{CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <button className="button button-primary" type="button" onClick={add} disabled={busy || !url}><Icon name="upload" /> {busy ? 'Sending…' : 'Add to profile'}</button>
        <p className="sc-note">Real photos only: the team at work, the office, screens of software you built. Google may remove stock or heavily edited photos.</p>
      </Card>
      <Card id="gbp-photos" title="Photos on the profile" className="dash-span-2" aside={data?.ok && <span className="dash-chip">{nf.format(data.photos.length)} photo{data.photos.length === 1 ? '' : 's'}</span>}>
        {loading && !data ? <p className="dash-empty">Loading…</p> : data?.ok && (data.photos.length ? <ul className="gbp-photos">
          {data.photos.map(p => <li key={p.name}>
            <a href={p.url} target="_blank" rel="noopener noreferrer"><img src={p.thumb} alt={CATEGORY_LABEL[p.category] || 'Photo'} referrerPolicy="no-referrer" loading="lazy" /></a>
            <div><small>{CATEGORY_LABEL[p.category] || p.category}{p.views != null ? ` · ${compact(p.views)} views` : ''}</small>
              <button className="dash-link-btn" type="button" onClick={() => setRemoving(p)} aria-label="Delete photo"><Icon name="trash" /></button></div>
          </li>)}
        </ul> : <p className="dash-empty">No photos yet. Profiles with photos get more calls and website clicks.</p>)}
      </Card>
    </div>
    {removing && <ConfirmDialog title="Delete this photo?" text="It is removed from the Google profile. Photos customers added stay; only Google can remove those." onConfirm={remove} onCancel={() => setRemoving(null)} busy={deleting} />}
  </>;
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export default function Business() {
  const [status, setStatus] = useState(null);
  const [connecting, setConnecting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const [tab, setTab] = useState(() => { const t = new URLSearchParams(window.location.search).get('tab'); return TABS.some(([k]) => k === t) ? t : 'performance'; });

  const load = useCallback(async () => setStatus(await gbp('status')), []);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('connected')) toast('Google account connected.');
    if (params.get('error')) toast(params.get('error'), 'error');
    if (params.has('connected') || params.has('error')) window.history.replaceState(null, '', `${window.location.pathname}${tab !== 'performance' ? `?tab=${tab}` : ''}`);
    load();
  }, []);

  const pickTab = key => {
    setTab(key);
    window.history.replaceState(null, '', `${window.location.pathname}${key !== 'performance' ? `?tab=${key}` : ''}`);
  };
  const connect = async () => {
    setConnecting(true);
    const result = await gbp('connect');
    if (result.ok && result.url) window.location.assign(result.url);
    else { setConnecting(false); toast(result.error, 'error'); }
  };
  const retry = async () => { setRetrying(true); await load(); setRetrying(false); };
  const disconnect = async () => {
    setDisconnecting(true);
    const result = await gbp('disconnect');
    setDisconnecting(false); setConfirmOff(false);
    if (!result.ok) return toast(result.error, 'error');
    toast('Disconnected from Google.');
    load();
  };

  const c = status?.connection;
  const live = status?.ok && c?.status === 'connected' && c.location;
  const choosing = status?.ok && c?.status === 'choose_location';

  return <div className="dash">
    <div className="dash-top">
      <div>
        <span className="eyebrow">Google Business Profile</span>
        <h1>Your profile on <em>Google.</em></h1>
        <p className="dash-sub">{live ? `${c.title}${c.address ? ` · ${c.address}` : ''}` : 'Updates, photos, reviews and how people find Omni Systems on Google Search and Maps.'}</p>
      </div>
      <div className="dash-top-actions">
        {live && c.maps && <a className="button button-secondary" href={c.maps} target="_blank" rel="noopener noreferrer"><Icon name="external" /> On Maps</a>}
        <a className="button button-secondary" href={PROFILE_URL} target="_blank" rel="noopener noreferrer"><Icon name="external" /> Business Profile</a>
        {live && <button className="button button-secondary" type="button" onClick={() => setConfirmOff(true)}>Disconnect</button>}
      </div>
    </div>

    {!status ? <div className="dash-skeleton" aria-busy="true"><span /><span /><span /></div>
      : !status.ok && !status.setup ? <Problem data={status} onRetry={load} />
      : choosing ? <div className="dash-grid"><ChooseLocation onChosen={load} /></div>
      : !live ? <div className="dash-grid"><Setup status={status.ok ? status : { ...status, configured: true, connection: { status: 'error', detail: status.error } }} onConnect={connect} connecting={connecting} onRetry={retry} retrying={retrying} onDisconnect={() => setConfirmOff(true)} /></div>
      : <>
        <div className="adm-seg gbp-tabs" role="tablist" aria-label="Business Profile">
          {TABS.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => pickTab(key)}>{label}</button>)}
        </div>
        {tab === 'performance' && <Performance />}
        {tab === 'reviews' && <Reviews />}
        {tab === 'posts' && <Posts />}
        {tab === 'photos' && <Photos />}
        <p className="sc-note gbp-foot">Connected as {c.email || 'a Google account'} since {day(c.connected_at)}.</p>
      </>}
    {confirmOff && <ConfirmDialog title="Disconnect Google?" text="The admin stops managing the profile. Nothing on Google changes; you can connect again any time." confirmLabel="Disconnect" onConfirm={disconnect} onCancel={() => setConfirmOff(false)} busy={disconnecting} />}
  </div>;
}

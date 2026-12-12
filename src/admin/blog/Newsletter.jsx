// Newsletter: write an email in the admin and send it to confirmed subscribers (Blog → Newsletter).
// /blog/newsletter lists issues; /blog/newsletter/new and /blog/newsletter/<id> open the editor.
// Issues are saved in newsletter_issues. Preview, test and send go through the Edge Function `newsletter-send`,
// which renders the Markdown into the site's email layout and sends through Resend, in chunks the page keeps calling.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { BLOG_URL } from '../../lib/sites';
import { Icon } from '../../ui/shared';
import { ConfirmDialog, toast, friendlyError, fmtDate } from '../controls';
import RichEditor from './RichEditor';
import { LANGS, postState } from './Blog';
import { FilterChips, FilterMenu, SortMenu, byDate, byNum, byText, useListFilters, useSessionState } from '../filters';
import './blog.css';

const MISSING = ['PGRST205', '42P01'];
const AUDIENCE = [['en', 'English'], ['ms', 'Malay'], ['all', 'Everyone']];
const AUDIENCE_SHORT = { en: 'EN', ms: 'BM', all: 'All' };
const STATE_LABEL = { draft: 'Draft', sending: 'Sending', sent: 'Sent' };
const EMPTY = { subject: '', preheader: '', body: '', audience: 'en', post_id: null };
const nf = new Intl.NumberFormat('en-MY');
const fmtWhen = value => new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(value));

function useNewsletter() {
  const [data, setData] = useState({ loading: true, issues: [], audience: { en: 0, ms: 0 }, posts: [], missing: false, error: '' });
  const reload = useCallback(async () => {
    const [issues, subs, posts] = await Promise.all([
      supabase.from('newsletter_issues').select('*').order('updated_at', { ascending: false }).limit(500),
      supabase.from('newsletter_subscribers').select('lang').eq('status', 'subscribed').limit(10000),
      supabase.from('blog_posts').select('id, title, excerpt, slug, lang, status, published_at, products').order('published_at', { ascending: false, nullsFirst: false }).limit(200),
    ]);
    const error = issues.error || subs.error;
    if (error) { setData(d => ({ ...d, loading: false, missing: MISSING.includes(error.code), error: friendlyError(error) })); return; }
    const audience = { en: subs.data.filter(s => s.lang === 'en').length, ms: subs.data.filter(s => s.lang === 'ms').length };
    setData({ loading: false, issues: issues.data, audience, posts: (posts.data || []).filter(p => postState(p) === 'published'), missing: false, error: '' });
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return { ...data, reload };
}

const reach = (audience, counts) => (audience === 'all' ? counts.en + counts.ms : counts[audience] || 0);
// A new issue gets its id on the first save and the URL changes to it. Keep the same editor mounted through that,
// so a preview, test or send that saved first carries on.
let createdFromNew = null;
let newSession = 0;

async function callSend(body) {
  const { data, error } = await supabase.functions.invoke('newsletter-send', { body });
  if (error) {
    let message = error.message;
    try { const detail = await error.context?.json(); if (detail?.error) message = detail.error; } catch { /* keep the generic message */ }
    if (/Failed to send a request|not found/i.test(message)) message = 'The newsletter-send function is not deployed yet.';
    throw Object.assign(new Error(message), { detail: data });
  }
  if (data && data.ok === false) throw new Error(data.error || 'Something went wrong.');
  return data;
}

export default function Newsletter({ view, Link, navigate, setLeaveGuard }) {
  const nl = useNewsletter();
  if (nl.loading) return <div className="adm-loading" aria-busy="true">Loading newsletters…</div>;
  if (nl.missing) return <div className="adm-empty"><h2>Sending is not set up yet.</h2><p>Push the migration <code>20261209000000_newsletter_issues.sql</code> and deploy the <code>newsletter-send</code> function, then reload.</p></div>;
  if (nl.error) return <div className="adm-empty"><h2>Could not load newsletters.</h2><p>{nl.error}</p><button type="button" className="button button-secondary" onClick={nl.reload}>Try again</button></div>;
  if (view) {
    const issue = view === 'new' ? null : nl.issues.find(i => i.id === view);
    if (view !== 'new' && !issue) return <div className="adm-empty"><h2>This newsletter was not found.</h2><Link to="/blog/newsletter" className="button button-secondary">Back to newsletters</Link></div>;
    const fromPost = view === 'new' ? new URLSearchParams(window.location.search).get('post') : null;
    if (view === 'new' && createdFromNew) { createdFromNew = null; newSession += 1; } // a fresh "new" after one was created
    const editorKey = view === 'new' || view === createdFromNew ? `new-${newSession}` : view;
    return <Editor key={editorKey} issue={issue} fromPost={fromPost} nl={nl} Link={Link} navigate={navigate} setLeaveGuard={setLeaveGuard} />;
  }
  return <List nl={nl} Link={Link} />;
}

/* ====================================================================== */
/* List                                                                    */
/* ====================================================================== */

const ISSUE_SORTS = [
  { value: 'edited', label: 'Recently edited', icon: 'clock', group: 'Date' },
  { value: 'created', label: 'Newest first', hint: 'created', icon: 'plus', group: 'Date' },
  { value: 'created-old', label: 'Oldest first', hint: 'created', icon: 'plus', group: 'Date' },
  { value: 'sent', label: 'Sent, latest first', icon: 'send', group: 'Date' },
  { value: 'az', label: 'Subject, A to Z', icon: 'arrow', group: 'Subject' },
  { value: 'za', label: 'Subject, Z to A', icon: 'arrow', group: 'Subject' },
  { value: 'reach', label: 'Most recipients', icon: 'users', group: 'Reach' },
];
const ISSUE_SORT_BY = {
  edited: byDate(i => i.updated_at), created: byDate(i => i.created_at), 'created-old': byDate(i => i.created_at, 1), sent: byDate(i => i.sent_at),
  az: byText(i => i.subject), za: (a, b) => byText(i => i.subject)(b, a), reach: byNum(i => i.sent_count || i.recipients || 0),
};
const ISSUE_DEFS = [
  { key: 'state', label: 'Status', icon: 'eye', type: 'options', get: i => i.status, options: [{ value: 'draft', label: 'Draft' }, { value: 'sending', label: 'Sending' }, { value: 'sent', label: 'Sent' }] },
  { key: 'audience', label: 'Audience', icon: 'users', type: 'options', get: i => i.audience, options: AUDIENCE.map(([value, label]) => ({ value, label })) },
  { key: 'date', label: 'Date', icon: 'calendar', type: 'date', fields: [
    { value: 'edited', label: 'Edited', get: i => i.updated_at },
    { value: 'sent', label: 'Sent', get: i => i.sent_at },
    { value: 'created', label: 'Created', get: i => i.created_at },
  ] },
  { key: 'failed', label: 'Delivery', icon: 'alert', type: 'options', get: i => (i.status !== 'sent' ? 'na' : i.failed_count ? 'failed' : 'clean'), options: [{ value: 'clean', label: 'All delivered' }, { value: 'failed', label: 'Some failed' }] },
  { key: 'reach', label: 'Recipients', icon: 'users', type: 'range', unit: 'people', get: i => (i.status === 'draft' ? null : i.sent_count) },
];

function List({ nl, Link }) {
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useSessionState('newsletter:query', '');
  const f = useListFilters(ISSUE_DEFS, { sortKey: 'adm-sort:newsletter', sorts: ISSUE_SORTS, defaultSort: 'edited', persistKey: 'newsletter' });
  const base = useMemo(() => { const q = query.trim().toLowerCase(); return q ? nl.issues.filter(i => `${i.subject || ''} ${i.body || ''}`.toLowerCase().includes(q)) : nl.issues; }, [nl.issues, query]);
  const issues = useMemo(() => [...f.apply(base)].sort(ISSUE_SORT_BY[f.sort] || ISSUE_SORT_BY.edited), [base, f.apply, f.sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = nl.audience.en + nl.audience.ms;
  const sent = nl.issues.filter(i => i.status === 'sent');

  async function remove() {
    setBusy(true);
    const { error } = await supabase.from('newsletter_issues').delete().eq('id', confirm.id);
    setBusy(false);
    if (error) { toast(friendlyError(error), 'error'); return; }
    toast('Newsletter deleted.');
    setConfirm(null);
    nl.reload();
  }

  return <>
    <div className="adm-head">
      <div><p className="eyebrow">Blog</p><h1>Newsletter</h1></div>
      <div className="adm-head-actions">
        <Link to="/blog/subscribers" className="button button-secondary"><Icon name="users" /> Subscribers</Link>
        <Link to="/blog/newsletter/new" className="button button-primary"><Icon name="plus" /> New newsletter</Link>
      </div>
    </div>

    <ul className="nl-kpis" aria-label="Newsletter">
      <li className="is-dark"><strong>{nf.format(total)}</strong><span>Confirmed subscribers</span><small>who get your newsletter</small></li>
      <li><strong>{nf.format(nl.audience.en)}</strong><span>English</span><small>signed up on /blog</small></li>
      <li><strong>{nf.format(nl.audience.ms)}</strong><span>Malay</span><small>signed up on /ms/blog</small></li>
      <li><strong>{nf.format(sent.length)}</strong><span>Sent</span><small>{sent[0]?.sent_at ? `last ${fmtDate(sent[0].sent_at)}` : 'nothing yet'}</small></li>
    </ul>

    {nl.issues.length > 0 && <>
      <div className="adm-toolbar bl-toolbar">
        <label className="adm-search"><Icon name="search" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search newsletters" aria-label="Search newsletters" /></label>
        <div className="lf-tools">
          <FilterMenu f={f} rows={base} />
          <SortMenu f={f} />
        </div>
      </div>
      <div className="adm-showing">
        <p aria-live="polite">Showing <b>{issues.length}</b> of {nl.issues.length} newsletters</p>
        <FilterChips f={f} />
      </div>
    </>}
    {nl.issues.length && !issues.length ? <div className="adm-empty">
      <h2>Nothing matches.</h2>
      <p>No newsletter fits these filters.</p>
      <button type="button" className="button button-secondary" onClick={() => { f.clearAll(); setQuery(''); }}>Clear all filters</button>
    </div> : issues.length ? <div className="adm-list nl-list">
      {issues.map(issue => <div className="nl-row nl-issue-row" key={issue.id}>
        <Link to={`/blog/newsletter/${issue.id}`} className="nl-avatar" tabIndex={-1} aria-hidden="true"><Icon name={issue.status === 'sent' ? 'check' : 'mail'} /></Link>
        <div className="adm-row-title">
          <Link to={`/blog/newsletter/${issue.id}`}><span className={`bl-lang is-${issue.audience === 'ms' ? 'ms' : 'en'}`}>{AUDIENCE_SHORT[issue.audience]}</span>{issue.subject || 'Untitled newsletter'}</Link>
          <small>{issue.status === 'sent'
            ? `Sent ${fmtWhen(issue.sent_at)} to ${nf.format(issue.sent_count)}${issue.failed_count ? ` · ${nf.format(issue.failed_count)} failed` : ''}`
            : issue.status === 'sending' ? `Sending stopped at ${nf.format(issue.sent_count)} of ${nf.format(issue.recipients)}: open it to carry on`
              : `Edited ${fmtDate(issue.updated_at)} · goes to ${nf.format(reach(issue.audience, nl.audience))}`}</small>
        </div>
        <span className={`adm-pill nl-state is-${issue.status === 'sent' ? 'subscribed' : issue.status === 'sending' ? 'pending' : 'unsubscribed'}`}>{STATE_LABEL[issue.status]}</span>
        <div className="adm-row-actions">
          {issue.status !== 'sending' && <button type="button" className="adm-icon-btn" title="Delete" onClick={() => setConfirm(issue)}><Icon name="trash" /><span className="sr-only">Delete</span></button>}
        </div>
      </div>)}
    </div> : <div className="adm-empty">
      <h2>No newsletters yet.</h2>
      <p>Write one from scratch, or start from an article: open New newsletter and pick it on the right.</p>
      <Link to="/blog/newsletter/new" className="button button-primary"><Icon name="plus" /> New newsletter</Link>
    </div>}

    <p className="dash-note"><Icon name="mail" /><span>Newsletters go only to addresses that confirmed by email, each with its own unsubscribe link. Send one a test first: it goes to your admin email.</span></p>

    {confirm && <ConfirmDialog title="Delete this newsletter?" busy={busy} onConfirm={remove} onCancel={() => setConfirm(null)}
      text={confirm.status === 'sent' ? `"${confirm.subject}" and its send record will be removed. Subscribers keep the email they got.` : `"${confirm.subject || 'Untitled newsletter'}" will be removed. This cannot be undone.`} />}
  </>;
}

/* ====================================================================== */
/* Editor                                                                  */
/* ====================================================================== */

function fromPostTemplate(post) {
  const url = `${BLOG_URL}${LANGS[post.lang === 'ms' ? 'ms' : 'en'].path}/${post.slug}`;
  const products = (Array.isArray(post.products) ? post.products : []).slice(0, 2).map(p => `:::product {type="${p.type}" slug="${p.slug}"} :::`).join('\n\n');
  const ms = post.lang === 'ms';
  const body = [
    ms ? 'Hai,' : 'Hi,',
    ms ? `Saya baru terbitkan panduan baharu: **${post.title}**` : `I just published a new guide: **${post.title}**`,
    post.excerpt || '',
    `[${ms ? 'Baca panduan penuh' : 'Read the full guide'} →](${url})`,
    products ? `${ms ? 'Mungkin berguna juga:' : 'You might also find these useful:'}\n\n${products}` : '',
    ms ? 'Terima kasih kerana membaca,\nPasukan Omni Systems' : 'Thanks for reading,\nThe Omni Systems team',
  ].filter(Boolean).join('\n\n');
  return { subject: post.title, preheader: (post.excerpt || '').slice(0, 200), body, audience: ms ? 'ms' : 'en', post_id: post.id };
}

function Editor({ issue, fromPost, nl, Link, navigate, setLeaveGuard }) {
  const [form, setForm] = useState(() => {
    if (issue) return { subject: issue.subject, preheader: issue.preheader, body: issue.body, audience: issue.audience, post_id: issue.post_id };
    const post = fromPost && nl.posts.find(p => p.id === fromPost);
    return post ? fromPostTemplate(post) : EMPTY;
  });
  const [dirty, setDirty] = useState(Boolean(!issue && fromPost));
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(''); // 'test' | 'preview' | 'send'
  const [progress, setProgress] = useState(null); // { sent, total }
  const [preview, setPreview] = useState(null); // html
  const [confirmSend, setConfirmSend] = useState(false);
  const [error, setError] = useState('');
  const subjectRef = useRef(null);
  const status = issue?.status || 'draft';
  const locked = status !== 'draft';
  const recipients = reach(form.audience, nl.audience);

  const set = (key, value) => { setForm(f => ({ ...f, [key]: value })); setDirty(true); setError(''); };

  useEffect(() => {
    const onLeave = event => { if (dirty || busy === 'send') { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', onLeave);
    setLeaveGuard?.(dirty || busy === 'send' ? () => window.confirm(busy === 'send' ? 'Sending is in progress. Leave anyway? You can carry on later.' : 'You have unsaved changes. Leave without saving?') : null);
    return () => { window.removeEventListener('beforeunload', onLeave); setLeaveGuard?.(null); };
  }, [dirty, busy, setLeaveGuard]);
  useEffect(() => { if (!issue && !fromPost) subjectRef.current?.focus(); }, [issue, fromPost]);
  useEffect(() => {
    document.querySelectorAll('.nl-canvas textarea').forEach(el => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; });
  }, [form.subject, form.preheader]);

  // Saves and returns the issue id (null when it could not save).
  const save = useCallback(async (quiet = false) => {
    if (!form.subject.trim()) { toast('Give the newsletter a subject.', 'error'); subjectRef.current?.focus(); return null; }
    if (issue && !dirty) return issue.id;
    const row = { subject: form.subject.trim(), preheader: form.preheader.trim(), body: form.body, audience: form.audience, post_id: form.post_id || null };
    setSaving(true);
    const query = issue ? supabase.from('newsletter_issues').update(row).eq('id', issue.id).select().single() : supabase.from('newsletter_issues').insert(row).select().single();
    const { data, error: err } = await query;
    setSaving(false);
    if (err) { toast(friendlyError(err), 'error'); return null; }
    setDirty(false);
    setLeaveGuard?.(null);
    if (!quiet) toast('Saved.');
    await nl.reload();
    if (!issue) { createdFromNew = data.id; navigate(`/blog/newsletter/${data.id}`, { replace: true }); }
    return data.id;
  }, [form, issue, dirty, nl, navigate, setLeaveGuard]);

  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const onKey = event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); if (!locked) saveRef.current(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [locked]);

  const ready = () => {
    if (!form.subject.trim()) { toast('Give the newsletter a subject.', 'error'); return false; }
    if (!form.body.trim()) { toast('Write something first.', 'error'); return false; }
    return true;
  };

  async function showPreview() {
    if (!locked && !ready()) return;
    const id = locked ? issue.id : await save(true);
    if (!id) return;
    setBusy('preview');
    try { setPreview((await callSend({ action: 'preview', issue_id: id })).html); } catch (err) { toast(err.message, 'error'); }
    setBusy('');
  }

  async function sendTest() {
    if (!ready()) return;
    const id = await save(true);
    if (!id) return;
    setBusy('test');
    try { const data = await callSend({ action: 'test', issue_id: id }); toast(`Test sent to ${data.to}.`); } catch (err) { toast(err.message, 'error'); }
    setBusy('');
  }

  async function sendAll(retry = false) {
    setConfirmSend(false);
    const id = locked ? issue.id : await save(true);
    if (!id) return;
    setBusy('send');
    setError('');
    let data = null;
    try {
      let first = true;
      do {
        data = await callSend({ action: 'send', issue_id: id, retry: retry && first });
        first = false;
        setProgress({ sent: data.sent + data.failed, total: data.recipients || data.sent + data.failed + data.remaining });
      } while (!data.done && data.remaining > 0);
      toast(data.failed ? `Sent to ${nf.format(data.sent)}. ${nf.format(data.failed)} failed: you can retry them.` : `Sent to ${nf.format(data.sent)} subscriber${data.sent === 1 ? '' : 's'}.`, data.failed ? 'error' : 'ok');
    } catch (err) {
      setError(err.message);
      toast(err.message, 'error');
    }
    setBusy('');
    setProgress(null);
    nl.reload();
  }

  const posts = nl.posts;
  const linkedPost = form.post_id ? posts.find(p => p.id === form.post_id) : null;
  function startFromPost(id) {
    const post = posts.find(p => p.id === id);
    if (!post) return;
    if ((form.body.trim() || form.subject.trim()) && !window.confirm('Replace the subject and text with this article?')) return;
    setForm(fromPostTemplate(post));
    setDirty(true);
  }

  return <div className="bl-editor-page">
    <div className="bl-topbar">
      <Link back to="/blog/newsletter" className="bl-back"><Icon name="arrow" /> Newsletter</Link>
      <span className={`adm-pill nl-state is-${status === 'sent' ? 'subscribed' : status === 'sending' ? 'pending' : 'unsubscribed'}`}>{STATE_LABEL[status]}</span>
      <span className="bl-saved">{locked ? (status === 'sent' ? `Sent ${fmtWhen(issue.sent_at)}` : 'Sending did not finish') : dirty ? 'Unsaved changes' : issue ? `Saved ${fmtWhen(issue.updated_at)}` : 'New newsletter'}</span>
    </div>

    <div className="bl-grid">
      <div className="bl-canvas nl-canvas">
        {locked ? <SentView issue={issue} onPreview={showPreview} busy={busy === 'preview'} /> : <>
          <div className="bl-meta-line"><span>Email to {form.audience === 'all' ? 'all subscribers' : `${form.audience === 'ms' ? 'Malay' : 'English'} subscribers`}</span><span>·</span><span>{nf.format(recipients)} {recipients === 1 ? 'person' : 'people'}</span></div>
          <textarea ref={subjectRef} rows={1} className="bl-title nl-subject" value={form.subject} onChange={e => set('subject', e.target.value.slice(0, 200))} placeholder="Subject line"
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); document.querySelector('.nl-canvas .bl-excerpt')?.focus(); } }} aria-label="Subject" />
          <textarea rows={1} className="bl-excerpt" value={form.preheader} onChange={e => set('preheader', e.target.value.slice(0, 200))}
            placeholder="Preview text: the grey line after the subject in the inbox. One sentence that makes them open it." aria-label="Preview text" />
          <RichEditor value={form.body} onChange={md => set('body', md)} folder="newsletter" />
        </>}
      </div>

      <aside className="bl-side" aria-label="Newsletter settings">
        {!locked && <div className="bl-panel">
          <div className="adm-field">
            <span>Send to</span>
            <div className="adm-seg adm-seg-full" role="radiogroup" aria-label="Send to">
              {AUDIENCE.map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={form.audience === key} className={form.audience === key ? 'active' : ''} onClick={() => set('audience', key)}>
                {label} <small>{reach(key, nl.audience)}</small></button>)}
            </div>
            <small>{form.audience === 'all' ? 'Write it in both languages, or in the one most readers share.' : `Readers who signed up on the ${form.audience === 'ms' ? 'Malay' : 'English'} blog.`}</small>
          </div>
          <label className="adm-field">
            <span>Start from an article</span>
            <select className="bl-link-select" value="" onChange={e => startFromPost(e.target.value)} aria-label="Start from an article" disabled={!posts.length}>
              <option value="">{posts.length ? 'Pick a live article…' : 'No live articles yet'}</option>
              {posts.map(p => <option key={p.id} value={p.id}>{LANGS[p.lang === 'ms' ? 'ms' : 'en'].short} · {p.title}</option>)}
            </select>
            <small>{linkedPost ? <>Clicks from this email count toward <a href={`${BLOG_URL}${LANGS[linkedPost.lang === 'ms' ? 'ms' : 'en'].path}/${linkedPost.slug}`} target="_blank" rel="noreferrer">{linkedPost.title}</a> in its stats.</> : 'Fills in the subject, a short intro, the link and its products.'}</small>
          </label>
        </div>}

        <div className="bl-panel">
          <h3 className="nl-panel-title">Check it</h3>
          <button type="button" className="button button-secondary adm-block" onClick={showPreview} disabled={Boolean(busy) || saving}><Icon name="eye" /> {busy === 'preview' ? 'Loading…' : 'Preview the email'}</button>
          {!locked && <button type="button" className="button button-secondary adm-block" onClick={sendTest} disabled={Boolean(busy) || saving}><Icon name="send" /> {busy === 'test' ? 'Sending test…' : 'Send me a test'}</button>}
          {!locked && <p className="bl-panel-intro">The test goes to your admin email, marked [Test]. Check it on your phone too.</p>}
        </div>

        {locked && <div className="bl-panel">
          <h3 className="nl-panel-title">Delivery</h3>
          <dl className="nl-facts">
            <div><dt>Audience</dt><dd>{AUDIENCE.find(([k]) => k === issue.audience)[1]}</dd></div>
            <div><dt>Subscribers then</dt><dd>{nf.format(issue.recipients)}</dd></div>
            <div><dt>Sent</dt><dd>{nf.format(issue.sent_count)}</dd></div>
            <div><dt>Failed</dt><dd>{nf.format(issue.failed_count)}</dd></div>
          </dl>
          {issue.last_error && <p className="nl-error" role="alert">{issue.last_error}</p>}
          {status === 'sending' && <button type="button" className="button button-primary adm-block" onClick={() => sendAll(false)} disabled={Boolean(busy)}><Icon name="send" /> Carry on sending</button>}
          {status === 'sent' && issue.failed_count > 0 && <button type="button" className="button button-secondary adm-block" onClick={() => sendAll(true)} disabled={Boolean(busy)}>Retry the {nf.format(issue.failed_count)} failed</button>}
          <Link to={`/blog/newsletter/new${issue.post_id ? `?post=${issue.post_id}` : ''}`} className="button button-secondary adm-block"><Icon name="copy" /> New newsletter</Link>
        </div>}
      </aside>
    </div>

    {!locked && <div className="soc-actionbar bl-actionbar">
      <div className="soc-actionbar-info">
        {busy === 'send' ? <span className="nl-progress" role="status"><i style={{ width: `${progress?.total ? Math.round((progress.sent / progress.total) * 100) : 4}%` }} />{progress ? `Sending ${nf.format(progress.sent)} of ${nf.format(progress.total)}…` : 'Starting…'}</span>
          : error ? <span className="nl-error">{error}</span>
            : <span>{nf.format(recipients)} confirmed {recipients === 1 ? 'subscriber' : 'subscribers'} will get this</span>}
      </div>
      <div className="soc-actionbar-btns">
        <button type="button" className="button button-secondary" onClick={() => save()} disabled={saving || Boolean(busy) || (issue && !dirty)}>{saving ? 'Saving…' : 'Save draft'}</button>
        <button type="button" className="button button-primary" onClick={() => { if (ready()) setConfirmSend(true); }} disabled={saving || Boolean(busy) || !recipients}>
          <Icon name="send" /> {busy === 'send' ? 'Sending…' : 'Send now'}</button>
      </div>
    </div>}

    {confirmSend && <div className="adm-dialog-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setConfirmSend(false); }}>
      <div className="adm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="nl-send-title">
        <h2 id="nl-send-title">Send to {nf.format(recipients)} {recipients === 1 ? 'person' : 'people'}?</h2>
        <p>"{form.subject.trim()}" goes out now to every confirmed {form.audience === 'all' ? '' : `${form.audience === 'ms' ? 'Malay' : 'English'} `}subscriber. An email cannot be taken back once sent.</p>
        <div className="adm-dialog-actions">
          <button className="button button-secondary" type="button" onClick={() => setConfirmSend(false)} autoFocus>Cancel</button>
          <button className="button button-primary" type="button" onClick={() => sendAll(false)}><Icon name="send" /> Send now</button>
        </div>
      </div>
    </div>}

    {preview && <div className="adm-dialog-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setPreview(null); }}>
      <div className="nl-preview" role="dialog" aria-modal="true" aria-label="Email preview">
        <div className="nl-preview-head">
          <div><strong>{locked ? issue.subject : form.subject}</strong><small>{locked ? issue.preheader : form.preheader}</small></div>
          <button type="button" className="adm-icon-btn" onClick={() => setPreview(null)} title="Close"><Icon name="close" /><span className="sr-only">Close</span></button>
        </div>
        <iframe title="Email preview" srcDoc={preview} sandbox="" />
      </div>
    </div>}
  </div>;
}

function SentView({ issue, onPreview, busy }) {
  return <div className="nl-sent">
    <div className="bl-meta-line"><span>{issue.status === 'sent' ? `Sent ${fmtWhen(issue.sent_at)}` : 'Sending did not finish'}</span></div>
    <h1 className="nl-sent-subject">{issue.subject}</h1>
    {issue.preheader && <p className="nl-sent-pre">{issue.preheader}</p>}
    <p className="bl-panel-intro">A sent newsletter cannot be edited. Preview it to see exactly what subscribers got, or start a new one.</p>
    <button type="button" className="button button-secondary" onClick={onPreview} disabled={busy}><Icon name="eye" /> {busy ? 'Loading…' : 'Preview the email'}</button>
  </div>;
}

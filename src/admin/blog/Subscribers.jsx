// Newsletter subscribers from the portfolio blog (newsletter_subscribers). Readers sign up on yusufaiman.me and confirm
// by email (double opt-in, Edge Function `newsletter`); only `subscribed` addresses may be emailed. Export them as CSV.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { SITES } from '../../lib/sites';
import { Icon } from '../../ui/shared';
import { ConfirmDialog, toast, friendlyError, fmtDate } from '../controls';
import './blog.css';

const MISSING = ['PGRST205', '42P01'];
const STATUS = [['subscribed', 'Subscribed'], ['pending', 'Pending'], ['unsubscribed', 'Unsubscribed'], ['all', 'All']];
const STATUS_LABEL = { subscribed: 'Subscribed', pending: 'Pending', unsubscribed: 'Unsubscribed' };
const LANG_LABEL = { en: 'EN', ms: 'BM' };
const nf = new Intl.NumberFormat('en-MY');
// Sign-ups on the portfolio store the page path; on the hub (download box) "hub:<path>".
const sourceUrl = source => (source.startsWith('hub:') ? `${SITES.hub.url}${source.slice(4)}` : `${SITES.portfolio.url}${source}`);
const sourceLabel = source => (source.startsWith('hub:') ? `hub ${source.slice(4)}` : source);

function useSubscribers() {
  const [data, setData] = useState({ loading: true, rows: [], missing: false, error: '' });
  const reload = useCallback(async () => {
    const { data: rows, error } = await supabase.from('newsletter_subscribers')
      .select('id, email, lang, status, source, confirmed_at, unsubscribed_at, created_at').order('created_at', { ascending: false }).limit(10000);
    if (error) setData({ loading: false, rows: [], missing: MISSING.includes(error.code), error: friendlyError(error) });
    else setData({ loading: false, rows, missing: false, error: '' });
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return { ...data, reload };
}

function toCsv(rows) {
  const cell = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const head = ['email', 'language', 'status', 'subscribed_at', 'signed_up_on'];
  return [head.join(','), ...rows.map(r => [r.email, r.lang, r.status, r.confirmed_at || '', r.source || ''].map(cell).join(','))].join('\r\n');
}

function download(name, text) {
  const url = URL.createObjectURL(new Blob([`﻿${text}`], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Subscribers({ Link }) {
  const list = useSubscribers();
  const [status, setStatus] = useState('subscribed');
  const [lang, setLang] = useState('all');
  const [query, setQuery] = useState('');
  const [confirm, setConfirm] = useState(null); // { kind: 'delete' | 'unsubscribe', row }
  const [busy, setBusy] = useState(false);

  const counts = useMemo(() => {
    const by = key => list.rows.filter(r => r.status === key).length;
    const month = Date.now() - 30 * 864e5;
    return {
      subscribed: by('subscribed'), pending: by('pending'), unsubscribed: by('unsubscribed'), all: list.rows.length,
      recent: list.rows.filter(r => r.status === 'subscribed' && r.confirmed_at && new Date(r.confirmed_at).getTime() > month).length,
    };
  }, [list.rows]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return list.rows.filter(r => (status === 'all' || r.status === status) && (lang === 'all' || r.lang === lang) && (!q || r.email.includes(q) || (r.source || '').includes(q)));
  }, [list.rows, status, lang, query]);

  if (list.loading) return <div className="adm-loading" aria-busy="true">Loading subscribers…</div>;
  if (list.missing) return <div className="adm-empty"><h2>The newsletter is not set up yet.</h2><p>Push the migration <code>20261208000000_newsletter.sql</code> and deploy the <code>newsletter</code> function, then reload.</p></div>;
  if (list.error) return <div className="adm-empty"><h2>Could not load subscribers.</h2><p>{list.error}</p><button type="button" className="button button-secondary" onClick={list.reload}>Try again</button></div>;

  async function act() {
    const { kind, row } = confirm;
    setBusy(true);
    const { error } = kind === 'delete'
      ? await supabase.from('newsletter_subscribers').delete().eq('id', row.id)
      : await supabase.from('newsletter_subscribers').update({ status: 'unsubscribed', unsubscribed_at: new Date().toISOString() }).eq('id', row.id);
    setBusy(false);
    if (error) { toast(friendlyError(error), 'error'); return; }
    toast(kind === 'delete' ? 'Address deleted.' : 'Unsubscribed.');
    setConfirm(null);
    list.reload();
  }

  const exportCsv = () => {
    const subscribed = list.rows.filter(r => r.status === 'subscribed' && (lang === 'all' || r.lang === lang));
    if (!subscribed.length) { toast('No confirmed subscribers to export yet.', 'error'); return; }
    download(`newsletter-subscribers${lang === 'all' ? '' : `-${lang}`}-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(subscribed));
    toast(`${nf.format(subscribed.length)} confirmed address${subscribed.length === 1 ? '' : 'es'} exported.`);
  };

  return <>
    <div className="adm-head">
      <div><p className="eyebrow">Blog</p><h1>Subscribers</h1></div>
      <div className="adm-head-actions">
        <a className="button button-secondary" href={`${SITES.portfolio.url}/blog`} target="_blank" rel="noreferrer"><Icon name="external" /> See the form</a>
        <Link to="/blog/newsletter" className="button button-secondary"><Icon name="mail" /> Write a newsletter</Link>
        <button type="button" className="button button-primary" onClick={exportCsv}><Icon name="download" /> Export CSV</button>
      </div>
    </div>

    <ul className="nl-kpis" aria-label="Subscribers">
      <li className="is-dark"><strong>{nf.format(counts.subscribed)}</strong><span>Subscribed</span><small>confirmed by email</small></li>
      <li><strong>{nf.format(counts.recent)}</strong><span>New in 30 days</span><small>confirmed</small></li>
      <li><strong>{nf.format(counts.pending)}</strong><span>Awaiting confirmation</span><small>not emailed until they confirm</small></li>
      <li><strong>{nf.format(counts.unsubscribed)}</strong><span>Unsubscribed</span><small>never email again</small></li>
    </ul>

    <div className="adm-toolbar bl-toolbar nl-toolbar">
      <div className="adm-seg" role="radiogroup" aria-label="Status">
        {STATUS.map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={status === key} className={status === key ? 'active' : ''} onClick={() => setStatus(key)}>{label} <small>{counts[key]}</small></button>)}
      </div>
      <div className="adm-seg" role="radiogroup" aria-label="Language">
        {[['all', 'All'], ['en', 'English'], ['ms', 'Malay']].map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={lang === key} className={lang === key ? 'active' : ''} onClick={() => setLang(key)}>{label}</button>)}
      </div>
      <label className="adm-search"><Icon name="search" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search email or page" aria-label="Search subscribers" /></label>
    </div>

    {rows.length ? <div className="adm-list nl-list">
      {rows.map(row => <div className="nl-row" key={row.id}>
        <span className="nl-avatar" aria-hidden="true">{row.email[0].toUpperCase()}</span>
        <div className="adm-row-title">
          <span className="nl-email"><span className={`bl-lang is-${row.lang}`} title={row.lang === 'ms' ? 'Signed up in Malay' : 'Signed up in English'}>{LANG_LABEL[row.lang]}</span>{row.email}</span>
          <small>{row.source ? <span className="nl-source">from <a href={sourceUrl(row.source)} target="_blank" rel="noreferrer">{sourceLabel(row.source)}</a> · </span> : null}
            {row.status === 'subscribed' && row.confirmed_at ? `confirmed ${fmtDate(row.confirmed_at)}` : row.status === 'unsubscribed' && row.unsubscribed_at ? `left ${fmtDate(row.unsubscribed_at)}` : `signed up ${fmtDate(row.created_at)}`}</small>
        </div>
        <span className={`adm-pill nl-state is-${row.status}`}>{STATUS_LABEL[row.status]}</span>
        <div className="adm-row-actions">
          {row.status === 'subscribed' && <button type="button" className="adm-icon-btn" title="Unsubscribe" onClick={() => setConfirm({ kind: 'unsubscribe', row })}><Icon name="close" /><span className="sr-only">Unsubscribe</span></button>}
          <button type="button" className="adm-icon-btn" title="Delete" onClick={() => setConfirm({ kind: 'delete', row })}><Icon name="trash" /><span className="sr-only">Delete</span></button>
        </div>
      </div>)}
    </div> : <div className="adm-empty">
      <h2>{list.rows.length ? 'Nothing here.' : 'No subscribers yet.'}</h2>
      <p>Readers sign up at the end of every article and on the blog page. They appear here once they confirm by email.</p>
      <Link to="/blog" className="button button-secondary">Back to articles</Link>
    </div>}

    <p className="dash-note"><Icon name="mail" /><span>Only addresses marked Subscribed get newsletters: they confirmed by email. Readers sign up on the blog and in the hub's download box. Delete removes the address completely (use it when someone asks to be forgotten).</span></p>

    {confirm && <ConfirmDialog
      title={confirm.kind === 'delete' ? 'Delete this address?' : 'Unsubscribe this address?'}
      text={confirm.kind === 'delete' ? `${confirm.row.email} will be removed completely. This cannot be undone.` : `${confirm.row.email} will stop getting newsletters. They can sign up again themselves.`}
      confirmLabel={confirm.kind === 'delete' ? 'Delete' : 'Unsubscribe'} busy={busy} onConfirm={act} onCancel={() => setConfirm(null)} />}
  </>;
}

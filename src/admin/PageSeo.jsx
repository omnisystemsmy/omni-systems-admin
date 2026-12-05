// Page SEO (/pages): the portfolio's main pages (Home, About, Projects, Experience, Skills, Achievements, Resume,
// Contact). One row per page in page_seo: SEO title, meta description, focus keyword, a text shown near the end of the
// page ("In more detail"), an FAQ, and "hide from search engines". Empty fields keep the wording in the portfolio's
// code (PAGE_DEFAULTS in seoRules.js). The portfolio reads the table with ISR, so changes show within a minute.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Icon } from '../ui/shared';
import { siteLink } from '../lib/sites';
import { fmtDate, friendlyError, toast } from './controls';
import { SEO_BLANK, seoPayload, itemScore, SeoCard, ContentCard, FaqCard } from './ItemSeo.jsx';
import { ScoreBadge } from './SeoUi';
import { PAGE_DEFAULTS } from './seoRules';

const PAGES = Object.entries(PAGE_DEFAULTS).map(([path, page]) => ({ path, ...page }));
const toForm = (path, row) => ({ ...SEO_BLANK, ...(row || {}), path, slug: PAGE_DEFAULTS[path].key, faqs: Array.isArray(row?.faqs) ? row.faqs : [] });
const isCustom = row => Boolean(row && (row.seo_title || row.seo_description || row.focus_keyword || row.content || row.noindex || (row.faqs || []).length));

export default function PageSeo({ view, Link, navigate, setLeaveGuard }) {
  const page = PAGES.find(p => p.key === view);
  return page ? <PageEditor key={page.key} page={page} Link={Link} navigate={navigate} setLeaveGuard={setLeaveGuard} /> : <PageList Link={Link} />;
}

function PageList({ Link }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    supabase.from('page_seo').select('*').then(({ data, error: loadError }) => {
      if (!active) return;
      if (loadError) setError(friendlyError(loadError));
      setRows(new Map((data || []).map(row => [row.path, row])));
    });
    return () => { active = false; };
  }, []);

  return <>
    <div className="adm-head">
      <div><span className="eyebrow">Portfolio</span><h1>Page SEO</h1></div>
    </div>
    <p className="adm-note adm-page-seo-intro">How each main page of the portfolio shows in Google. Anything you leave empty keeps the page's own wording. Each project, experience and achievement has its own SEO in its editor.</p>
    {error && <div className="adm-banner is-error"><span>{error}</span></div>}
    {!rows ? <div className="adm-list">{PAGES.map(p => <div className="adm-row adm-skeleton" key={p.key}><span /><span /><span /></div>)}</div>
      : <div className="adm-list" role="list">
        <div className="adm-row adm-row-head" aria-hidden="true"><span /><span>Page</span><span>Address</span><span>Score</span><span>Status</span><span>Updated</span><span /></div>
        {PAGES.map(p => {
          const row = rows.get(p.path);
          const form = toForm(p.path, row);
          return <div className="adm-row" role="listitem" key={p.key}>
            <Link to={`/pages/${p.key}`} className="adm-thumb-link" tabIndex={-1} aria-hidden="true"><span className="adm-thumb"><span>{p.label.slice(0, 2)}</span></span></Link>
            <div className="adm-row-title"><Link to={`/pages/${p.key}`}>{p.label}</Link><small>{row?.seo_title || p.title}</small></div>
            <span className="adm-cell-muted">{p.path}</span>
            <span><ScoreBadge score={itemScore('pages', form)} /></span>
            <span><span className={`adm-pill ${row?.noindex ? 'is-draft' : isCustom(row) ? 'is-published' : 'is-draft'}`}>{row?.noindex ? 'Hidden' : isCustom(row) ? 'Custom' : 'Default'}</span></span>
            <span className="adm-cell-muted adm-hide-sm">{row ? fmtDate(row.updated_at) : '—'}</span>
            <div className="adm-row-actions">
              <a className="adm-icon-btn" href={siteLink('portfolio', p.path)} target="_blank" rel="noopener noreferrer" title="Open page"><Icon name="external" /><span className="sr-only">Open {p.label}</span></a>
            </div>
          </div>;
        })}
      </div>}
  </>;
}

function PageEditor({ page, Link, navigate, setLeaveGuard }) {
  const [form, setForm] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const initialRef = useRef('');

  useEffect(() => {
    let active = true;
    supabase.from('page_seo').select('*').eq('path', page.path).maybeSingle().then(({ data, error }) => {
      if (!active) return;
      if (error) { setLoadError(friendlyError(error)); return; }
      const next = toForm(page.path, data);
      setForm(next);
      initialRef.current = JSON.stringify(next);
    });
    return () => { active = false; };
  }, [page.path]);

  const dirty = form !== null && JSON.stringify(form) !== initialRef.current;
  useEffect(() => {
    setLeaveGuard(dirty ? () => window.confirm('You have unsaved changes. Leave without saving?') : null);
    const onBeforeUnload = event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => { setLeaveGuard(null); window.removeEventListener('beforeunload', onBeforeUnload); };
  }, [dirty, setLeaveGuard]);

  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));

  const save = async event => {
    event?.preventDefault();
    if (!form || saving) return;
    setSaving(true);
    const { data, error } = await supabase.from('page_seo').upsert({ path: page.path, ...seoPayload('pages', form) }).select().single();
    setSaving(false);
    if (error) { toast(friendlyError(error), 'error'); return; }
    const next = toForm(page.path, data);
    setForm(next);
    initialRef.current = JSON.stringify(next);
    setLeaveGuard(null);
    toast('Saved. The page updates within a minute.');
  };

  // Ctrl/Cmd + S saves.
  const saveRef = useRef(save); saveRef.current = save;
  useEffect(() => {
    const onKey = event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); saveRef.current(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const ctx = useMemo(() => ({}), []);
  if (loadError) return <div className="adm-empty"><h2>{loadError}</h2><Link to="/pages" className="button button-secondary">Back to Page SEO</Link></div>;
  if (!form) return <div className="adm-loading" aria-busy="true">Loading…</div>;

  return <form className="adm-editor" onSubmit={save} noValidate>
    <div className="adm-head">
      <div><Link to="/pages" className="adm-back">← Page SEO</Link><h1>{page.label}</h1></div>
      <div className="adm-head-actions">
        <a className="button button-secondary" href={siteLink('portfolio', page.path)} target="_blank" rel="noopener noreferrer"><Icon name="external" /> View on portfolio</a>
      </div>
    </div>

    <div className="adm-form-grid">
      <div className="adm-form-main">
        <ContentCard form={form} set={set} folder={`pages/${page.key}`} title="Page text"
          intro={`Shown near the end of the ${page.label} page under “In more detail”, after what the page already shows. Write what someone searching for your keyword wants to know, with a heading (H2) or two. Leave it empty to show nothing.`} />
        <FaqCard form={form} set={set} />
      </div>
      <aside className="adm-form-side">
        <SeoCard kindKey="pages" form={form} set={set} ctx={ctx} />
      </aside>
    </div>

    <div className={`adm-savebar ${dirty ? 'is-visible' : ''}`}>
      <div className="adm-container adm-savebar-inner">
        <span>Unsaved changes</span>
        <div>
          <button className="button button-secondary" type="button" onClick={() => navigate('/pages')} disabled={saving}>Cancel</button>
          <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </div>
  </form>;
}

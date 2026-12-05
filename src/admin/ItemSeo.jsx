// SEO for the website items: the "About this page" section (Markdown, same editor as articles), an FAQ, and a
// side card with the focus keyword, Google preview, SEO title and description, and the score (seoRules.js).
// An entity opts in with `seo: '<kind>'` (a key of SEO_KINDS); AdminApp adds these fields to its form and payload.
import React, { Suspense, useMemo } from 'react';
import { Field, Switch } from './controls';
import { ScoreSummary, Counter, SerpPreview, SeoChecks } from './SeoUi';
import { SEO_KINDS, analyseItem, fullTitle, metaDescription, cleanFaqs, ITEM_TITLE_RANGE, ITEM_DESC_RANGE, FAQ_MAX } from './seoRules';

const ContentEditor = React.lazy(() => import('./ContentEditor'));

export const SEO_BLANK = { seo_title: '', seo_description: '', focus_keyword: '', faqs: [], noindex: false, content: '' };
export const seoColumns = kindKey => ['seo_title', 'seo_description', 'focus_keyword', 'faqs', 'noindex', ...(SEO_KINDS[kindKey].content ? ['content'] : [])];

export function seoPayload(kindKey, form) {
  const out = {
    seo_title: String(form.seo_title || '').trim().slice(0, 120),
    seo_description: String(form.seo_description || '').trim().slice(0, 320),
    focus_keyword: String(form.focus_keyword || '').trim().slice(0, 100),
    faqs: cleanFaqs(form.faqs),
    noindex: Boolean(form.noindex),
  };
  if (SEO_KINDS[kindKey].content) out.content = String(form.content || '').trim();
  return out;
}

export const itemScore = (kindKey, row, ctx) => analyseItem(kindKey, { ...SEO_BLANK, ...row }, ctx).score;

export function SeoCard({ kindKey, form, set, ctx }) {
  const kind = SEO_KINDS[kindKey];
  const seo = useMemo(() => analyseItem(kindKey, form, ctx), [kindKey, form, ctx]);
  const title = fullTitle(kind, form);
  const desc = metaDescription(kind, form);
  return <section className="adm-card adm-seo-card">
    <h2>SEO</h2>
    <ScoreSummary score={seo.score} text="Fix the crosses first. 80+ gives the page a strong start in Google." />
    <Field label="Focus keyword" hint="The phrase people type into Google that this page answers.">
      <input value={form.focus_keyword} onChange={e => set('focus_keyword', e.target.value)} placeholder={kind.keywordHint} maxLength={100} />
    </Field>
    <SerpPreview site={kind.site} url={`${kind.host} › ${kind.path(form, ctx).split('/').filter(Boolean).join(' › ')}`} title={title || 'Page title'} description={desc || 'Add a meta description: one or two sentences that make people want to click.'} />
    <label className="adm-field"><span className="bl-label-row">SEO title <Counter value={title} range={ITEM_TITLE_RANGE} /></span>
      <input value={form.seo_title} onChange={e => set('seo_title', e.target.value.slice(0, 120))} placeholder={kind.title(form) || 'Defaults to the name'} />
      <small>{kind.suffix ? `“${kind.suffix.replace(/^ \| /, '')}” is added at the end unless your title has a “|”.` : 'Leave empty to use the default shown in grey.'}</small>
    </label>
    <label className="adm-field"><span className="bl-label-row">Meta description <Counter value={desc} range={ITEM_DESC_RANGE} /></span>
      <textarea rows={3} value={form.seo_description} onChange={e => set('seo_description', e.target.value.slice(0, 320))} placeholder={kind.description(form) || 'Defaults to the description'} />
    </label>
    <Switch label="Hide from search engines" hint="Keeps the page out of Google and the sitemap. It still opens from a link." checked={Boolean(form.noindex)} onChange={value => set('noindex', value)} />
    <SeoChecks checks={seo.checks} />
    {kind.host === 'omnisystems.my' && <p className="adm-note">After you save a published item, omnisystems.my rebuilds by itself (a few minutes), with this title, description, text and FAQ.</p>}
  </section>;
}

const CONTENT_INTRO = 'The main text of the page and what Google ranks. Explain who it is for, what is inside, how it helps and what makes it different. Use headings (H2) and link related pages.';

export function ContentCard({ form, set, folder, title = 'About this page', intro = CONTENT_INTRO }) {
  return <section className="adm-card">
    <h2>{title}</h2>
    <p className="adm-card-intro">{intro}</p>
    <Suspense fallback={<div className="bl-editor is-loading" aria-busy="true">Loading the editor…</div>}>
      <ContentEditor value={form.content || ''} onChange={md => set('content', md)} folder={folder} />
    </Suspense>
  </section>;
}

export function FaqCard({ form, set }) {
  const list = Array.isArray(form.faqs) ? form.faqs : [];
  const update = (index, key, text) => set('faqs', list.map((item, i) => (i === index ? { ...item, [key]: text } : item)));
  const move = (index, step) => { const next = [...list]; const [item] = next.splice(index, 1); next.splice(index + step, 0, item); set('faqs', next); };
  return <section className="adm-card">
    <h2>FAQ</h2>
    <p className="adm-card-intro">Questions buyers ask before they decide: price, who it is for, what they get, how to start. Shown on the page and to Google as FAQ data.</p>
    <div className="adm-items">
      <div className="adm-items-head"><span>Questions</span><small>{list.length} of {FAQ_MAX}</small></div>
      {list.map((item, index) => <div className="adm-item" key={index}>
        <div className="adm-item-bar">
          <b>{String(index + 1).padStart(2, '0')}</b>
          <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Move up">↑</button>
          <button type="button" onClick={() => move(index, 1)} disabled={index === list.length - 1} aria-label="Move down">↓</button>
          <button type="button" onClick={() => set('faqs', list.filter((_, i) => i !== index))} aria-label="Remove">Remove</button>
        </div>
        <div className="adm-item-fields">
          <Field label="Question" className="adm-item-long"><input value={item.q || ''} onChange={e => update(index, 'q', e.target.value)} placeholder="Is it suitable for beginners?" maxLength={200} /></Field>
          <Field label="Answer" className="adm-item-long"><textarea rows={3} value={item.a || ''} onChange={e => update(index, 'a', e.target.value)} placeholder="Yes. It starts from the basics and…" maxLength={1200} /></Field>
        </div>
      </div>)}
      <button className="button button-secondary adm-items-add" type="button" disabled={list.length >= FAQ_MAX} onClick={() => set('faqs', [...list, { q: '', a: '' }])}>+ Add question</button>
    </div>
  </section>;
}

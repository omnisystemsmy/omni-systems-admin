// What the admin can manage: the Omni Systems website (omnisystems.my): services, service categories, products, portfolio, the About page and the team.
// Each entity says which columns it has, how its form looks, how it is validated and how a row is listed.
import React, { Suspense, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { SiteImg, siteAsset } from '../lib/sites';
import { Field, Segmented, Switch, LinesField, UploadField, IMAGE_SIZES, CreatableSelect, isHttpUrl } from './controls';
import { TECH_GROUPS, TECHNOLOGIES, TECH_NAME } from './technologies';

// Distinct values from a column, merged with sensible defaults, as [value, label] options.
async function distinct(table, column, defaults) {
  const { data } = await supabase.from(table).select(column);
  return [...new Set([...defaults, ...(data || []).map(r => r[column]).filter(Boolean)])];
}
const asOptions = list => list.map(v => [v, v]);
const keepNew = text => text.trim().replace(/\s+/g, ' ');

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const nil = value => (value === '' || value === undefined || (typeof value === 'string' && !value.trim()) ? null : typeof value === 'string' ? value.trim() : value);
const int = value => (value === '' || value === null || value === undefined ? null : Number.parseInt(value, 10));

function commonChecks(form, titleKey) {
  const errors = {};
  if (!String(form[titleKey] || '').trim()) errors[titleKey] = 'Add a name.';
  if (!form.slug.trim()) errors.slug = 'Add a slug.';
  else if (!SLUG_RE.test(form.slug.trim())) errors.slug = 'Use lowercase letters, numbers and single dashes.';
  return errors;
}

function commonPayload(form, titleKey) {
  return { [titleKey]: form[titleKey].trim(), slug: form.slug.trim(), featured: Boolean(form.featured), status: form.status, sort_order: int(form.sort_order) || 0 };
}

// Title + slug, shared by every form.
function TitleSlug({ label, placeholder, titleKey, form, errors, setTitle, setSlug, prefix }) {
  return <>
    <Field label={label} error={errors[titleKey]}><input value={form[titleKey]} onChange={event => setTitle(event.target.value)} placeholder={placeholder} maxLength={200} aria-invalid={!!errors[titleKey]} /></Field>
    <Field label="Slug (link)" error={errors.slug} hint={`${prefix}${form.slug || 'your-slug'}`}>
      <input value={form.slug} onChange={event => setSlug(event.target.value.toLowerCase().replace(/\s+/g, '-'))} aria-invalid={!!errors.slug} spellCheck={false} />
    </Field>
  </>;
}

// ---------------------------------------------------------------------------
// Website (omnisystems.my): services and their categories, products, portfolio, the About page and the team.
// Tables web_* (supabase/migrations/20261213000000_website_content.sql). The website reads the published rows when it
// builds, so saving a live item rebuilds it (deploy.js → site-deploy).
// ---------------------------------------------------------------------------
const CODE_RE = /^[A-Z]{2,5}-[0-9]{2,3}$/;
const ContentEditor = React.lazy(() => import('./ContentEditor'));

// A cover image (16:9) with its description, for service categories and services. The size hint shows the ratio.
function CoverCard({ form, set, folder, what, empty }) {
  return <section className="adm-card">
    <h2>Cover image</h2>
    <UploadField label="Cover image" bucket="covers" value={form.cover_url || ''} onChange={value => set('cover_url', value)} folder={folder} size={IMAGE_SIZES.wideCover} />
    {form.cover_url
      ? <Field label="Image description" hint="What the image shows, for screen readers and Google Images."><input value={form.cover_alt || ''} onChange={event => set('cover_alt', event.target.value)} maxLength={200} /></Field>
      : <p className="adm-note">{empty || `No image? The card and the ${what} page show the code on the category's colour instead.`}</p>}
  </section>;
}
const coverPayload = form => ({ cover_url: nil(form.cover_url), cover_alt: form.cover_url ? String(form.cover_alt || '').trim() : '' });

// A list of { platform, url } rows: a platform picked from `platforms` and its link.
function PlatformLinks({ label, add, platforms, value, onChange, placeholder }) {
  const update = (index, key, text) => onChange(value.map((item, i) => (i === index ? { ...item, [key]: text } : item)));
  const move = (index, step) => { const next = [...value]; const [item] = next.splice(index, 1); next.splice(index + step, 0, item); onChange(next); };
  return <div className="adm-items">
    <div className="adm-items-head"><span>{label}</span><small>{value.length}</small></div>
    {value.map((item, index) => <div className="adm-item" key={index}>
      <div className="adm-item-bar">
        <b>{String(index + 1).padStart(2, '0')}</b>
        <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Move up">↑</button>
        <button type="button" onClick={() => move(index, 1)} disabled={index === value.length - 1} aria-label="Move down">↓</button>
        <button type="button" onClick={() => onChange(value.filter((_, i) => i !== index))} aria-label="Remove">Remove</button>
      </div>
      <div className="adm-item-fields">
        <Field label="Platform">
          <select value={item.platform || ''} onChange={event => update(index, 'platform', event.target.value)}>
            {!item.platform && <option value="">Pick one</option>}
            {platforms.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
        </Field>
        <Field label={item.platform === 'email' ? 'Email address' : 'Link'}>
          <input type={item.platform === 'email' ? 'email' : 'url'} value={item.url || ''} onChange={event => update(index, 'url', event.target.value)} placeholder={item.platform === 'email' ? 'name@omnisystems.my' : placeholder} spellCheck={false} />
        </Field>
      </div>
    </div>)}
    <button className="button button-secondary adm-items-add" type="button" onClick={() => onChange([...value, { platform: platforms[0][0], url: '' }])}>+ {add}</button>
  </div>;
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const cleanLinks = list => (Array.isArray(list) ? list : []).map(l => ({ platform: String(l.platform || ''), url: String(l.url || '').trim() })).filter(l => l.platform && l.url);
const badLink = list => cleanLinks(list).some(l => (l.platform === 'email' ? !EMAIL_RE.test(l.url) : !isHttpUrl(l.url)));

// Repeatable rows for a section's items, with move and remove.
// A field is [key, label, placeholder, long, type]; type 'image' gives an upload (stored in covers/<folder>).
function ItemsField({ config, value, onChange, folder = 'items' }) {
  if (!config?.fields) return null;
  const update = (index, key, text) => onChange(value.map((item, i) => (i === index ? { ...item, [key]: text } : item)));
  const move = (index, step) => { const next = [...value]; const [item] = next.splice(index, 1); next.splice(index + step, 0, item); onChange(next); };
  const full = config.max && value.length >= config.max;
  return <div className="adm-items">
    <div className="adm-items-head"><span>{config.itemsLabel}</span><small>{value.length}{config.max ? ` of ${config.max}` : ''}</small></div>
    {value.map((item, index) => <div className="adm-item" key={index}>
      <div className="adm-item-bar">
        <b>{String(index + 1).padStart(2, '0')}</b>
        <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Move up">↑</button>
        <button type="button" onClick={() => move(index, 1)} disabled={index === value.length - 1} aria-label="Move down">↓</button>
        <button type="button" onClick={() => onChange(value.filter((_, i) => i !== index))} aria-label="Remove">Remove</button>
      </div>
      <div className={config.fields.length > 2 ? 'adm-item-fields is-wide' : 'adm-item-fields'}>
        {config.fields.map(([key, label, placeholder, long, type]) => type === 'image'
          ? <div key={key} className="adm-item-long"><UploadField label={label} bucket="covers" value={item[key] || ''} onChange={url => update(index, key, url)} folder={folder} size={config.imageSize && IMAGE_SIZES[config.imageSize]} /></div>
          : <Field key={key} label={label} className={long ? 'adm-item-long' : ''}>
          {long ? <textarea rows={2} value={item[key] || ''} onChange={event => update(index, key, event.target.value)} placeholder={placeholder} />
            : <input value={item[key] || ''} onChange={event => update(index, key, event.target.value)} placeholder={placeholder} />}
        </Field>)}
      </div>
    </div>)}
    <button className="button button-secondary adm-items-add" type="button" disabled={full} onClick={() => onChange([...value, {}])}>+ {config.add}</button>
  </div>;
}

const rm = n => `RM${Number(n || 0).toLocaleString('en-MY')}`;
const HUE_LABEL = { cyan: 'Cyan', blue: 'Blue', yellow: 'Yellow', red: 'Red' };
const HUE_HEX = { cyan: '#1FC6C1', blue: '#38B6FF', yellow: '#EDC936', red: '#F16161' };
const DIV_CODE_RE = /^[A-Z]{2,5}$/;

async function webDivisions() {
  const { data } = await supabase.from('web_divisions').select('slug, code, name, tab, hue, timeline, timeline_note, deliverables, stack, build_options').order('sort_order').order('name');
  return data || [];
}
const webDivision = (ctx, slug) => (ctx?.divisions || []).find(d => d.slug === slug);
const webDivisionName = (ctx, slug) => webDivision(ctx, slug)?.name || slug;

function SelectField({ label, value, options, onChange, error, hint }) {
  return <Field label={label} error={error} hint={hint}>
    <select value={value} onChange={event => onChange(event.target.value)} aria-invalid={!!error}>
      {!options.some(([v]) => v === value) && <option value={value}>{value || 'Pick one'}</option>}
      {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </select>
  </Field>;
}


// ---- How a service is delivered: timeline, what the client receives, the stack and the ways to build it ----------
// On categories and services alike; a service with a field left empty shows its category's (website: data/cms.ts).
const DELIVERY_COLUMNS = ['timeline', 'timeline_note', 'deliverables', 'stack', 'build_options'];
const DELIVERY_BLANK = { timeline: '', timeline_note: '', deliverables: [], stack: [], build_options: [] };
const deliveryFromRow = row => ({
  timeline: row?.timeline || '', timeline_note: row?.timeline_note || '',
  deliverables: Array.isArray(row?.deliverables) ? row.deliverables : [], stack: Array.isArray(row?.stack) ? row.stack : [],
  build_options: Array.isArray(row?.build_options) ? row.build_options : [],
});
const cleanOptions = list => (Array.isArray(list) ? list : []).map(o => ({ label: String(o?.label || '').trim(), note: String(o?.note || '').trim() })).filter(o => o.label);
const deliveryPayload = form => ({
  timeline: String(form.timeline || '').trim(), timeline_note: String(form.timeline_note || '').trim(),
  deliverables: form.deliverables || [], stack: form.stack || [], build_options: cleanOptions(form.build_options),
});
const BUILD_OPTIONS = { itemsLabel: 'Ways to build it', add: 'Add option', max: 6, fields: [['label', 'Option', 'e.g. Custom code (Next.js)'], ['note', 'What it means for the client', 'Fast, fully yours, nothing to renew or patch. Best for SEO and growth.', true]] };
const DELIVERABLES_PLACEHOLDER = 'Source code in your own GitHub repository\nHosting, domain and admin accounts in your name\nHandover document with logins and settings\nA short user guide (PDF) and a walkthrough call';

// A text box that adds what is typed on Enter (or when it loses focus), for the pickers' "add your own".
function AddCustom({ placeholder, onAdd, label }) {
  const [draft, setDraft] = useState('');
  const add = () => { const text = keepNew(draft); if (text) onAdd(text); setDraft(''); };
  return <div className="adm-stack-custom">
    <input value={draft} onChange={event => setDraft(event.target.value)} placeholder={placeholder} maxLength={60} aria-label={label}
      onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); add(); } }} />
    <button type="button" className="button button-secondary" onClick={add} disabled={!keepNew(draft)}>+ Add</button>
  </div>;
}

// A technology name saved as typed (older portfolio rows: "Next.js") → its slug, so it lights up in the picker.
const TECH_BY_NAME = Object.fromEntries([...TECHNOLOGIES.map(t => [t.name.toLowerCase(), t.slug]), ['postgres', 'postgresql'], ['node', 'nodejs'], ['tailwind', 'tailwind-css']]);
const techSlug = text => (TECH_NAME[text] ? text : TECH_BY_NAME[String(text).trim().toLowerCase()] || String(text).trim());

// Pick technologies from omnisystems.my/technology. The order picked is the order shown.
// `custom`: also lets a technology not on the list be typed in; the website shows it as plain text.
function StackPicker({ value, onChange, custom = false }) {
  const list = value || [];
  const toggle = slug => onChange(list.includes(slug) ? list.filter(s => s !== slug) : [...list, slug]);
  const addOwn = text => { const slug = techSlug(text); if (!list.includes(slug)) onChange([...list, slug]); };
  return <div className="adm-field"><span>Tech stack</span>
    {list.length > 0 && <div className="adm-stack-picked">{list.map(slug => <button type="button" key={slug} className={TECH_NAME[slug] ? 'adm-stack-chip is-on' : 'adm-stack-chip is-on is-custom'} onClick={() => toggle(slug)} aria-label={`Remove ${TECH_NAME[slug] || slug}`}>{TECH_NAME[slug] || slug}<span aria-hidden="true">×</span></button>)}</div>}
    <div className="adm-stack">
      {TECH_GROUPS.map(([key, label]) => <div key={key} className="adm-stack-group">
        <small>{label}</small>
        <div>{TECHNOLOGIES.filter(t => t.group === key).map(t => <button type="button" key={t.slug} className={list.includes(t.slug) ? 'adm-stack-chip is-on' : 'adm-stack-chip'} aria-pressed={list.includes(t.slug)} onClick={() => toggle(t.slug)}>{t.name}</button>)}</div>
      </div>)}
      {custom && <div className="adm-stack-group">
        <small>Not on the list</small>
        <AddCustom label="Add a technology" placeholder="e.g. Docker, Ollama, Tailscale" onAdd={addOwn} />
      </div>}
    </div>
    <small className="adm-hint">{custom ? 'From the Technology page, in the order picked. One not on the list is shown on the site as plain text, without a logo.' : 'From the Technology page. Missing one? Add it to the website\'s technology list first.'}</small>
  </div>;
}

// The services a project covered: picked from the Services page (grouped by category) or typed in.
// Stored as [{ slug }] or [{ label }]; the website links a slug to its service page.
function ServicesPicker({ value, onChange, ctx, division }) {
  const list = Array.isArray(value) ? value : [];
  const services = ctx.services || [];
  const byslug = Object.fromEntries(services.map(s => [s.slug, s]));
  const has = slug => list.some(item => item.slug === slug);
  const toggle = slug => onChange(has(slug) ? list.filter(item => item.slug !== slug) : [...list, { slug }]);
  const remove = index => onChange(list.filter((_, i) => i !== index));
  const addOwn = text => {
    const match = services.find(s => s.name.toLowerCase() === text.toLowerCase());
    if (match) { if (!has(match.slug)) onChange([...list, { slug: match.slug }]); return; }
    if (!list.some(item => item.label?.toLowerCase() === text.toLowerCase())) onChange([...list, { label: text }]);
  };
  // The project's own category first, then the rest in their usual order.
  const groups = [...(ctx.divisions || [])].sort((a, b) => (b.slug === division) - (a.slug === division))
    .map(d => [d, services.filter(s => s.division === d.slug)]).filter(([, items]) => items.length);
  return <div className="adm-field"><span>Services</span>
    {list.length > 0 && <div className="adm-stack-picked">{list.map((item, index) => {
      const name = item.slug ? byslug[item.slug]?.name || item.slug : item.label;
      return <button type="button" key={item.slug || `label:${item.label}`} className={item.slug ? 'adm-stack-chip is-on' : 'adm-stack-chip is-on is-custom'} onClick={() => remove(index)} aria-label={`Remove ${name}`}>{name}<span aria-hidden="true">×</span></button>;
    })}</div>}
    <div className="adm-stack">
      {groups.map(([d, items]) => <div key={d.slug} className="adm-stack-group">
        <small><i className="adm-stack-dot" style={{ background: HUE_HEX[d.hue] }} aria-hidden="true" />{d.name}</small>
        <div>{items.map(s => <button type="button" key={s.slug} className={has(s.slug) ? 'adm-stack-chip is-on' : 'adm-stack-chip'} aria-pressed={has(s.slug)} onClick={() => toggle(s.slug)} title={s.code}>{s.name}</button>)}</div>
      </div>)}
      <div className="adm-stack-group">
        <small>Not on the Services page</small>
        <AddCustom label="Add a service" placeholder="e.g. Data migration, Staff training" onAdd={addOwn} />
      </div>
    </div>
    <small className="adm-hint">Every service the work covered, in the order picked. A picked service links to its page; one typed in is shown as plain text.</small>
  </div>;
}

// `inherit`: the category's values, shown as what an empty field falls back to (services only).
function DeliveryCards({ form, set, inherit }) {
  const from = (value, text) => (inherit && value ? `Empty = the category's: ${text}` : '');
  return <>
    <section className="adm-card">
      <h2>Timeline and what the client receives</h2>
      {inherit && <p className="adm-note">Leave a field empty to use the category's. Fill it in only where this service differs.</p>}
      <div className="adm-two">
        <Field label="Estimated timeline" hint={from(inherit?.timeline, inherit?.timeline) || 'Roughly, for the starting scope. e.g. “2 to 4 weeks”.'}><input value={form.timeline} onChange={event => set('timeline', event.target.value)} placeholder={inherit?.timeline || 'e.g. 2 to 4 weeks'} maxLength={40} /></Field>
        <Field label="What the timeline covers" hint="One line under the timeline."><input value={form.timeline_note} onChange={event => set('timeline_note', event.target.value)} placeholder={inherit?.timeline_note || 'From the signed quotation and complete content to handover.'} maxLength={160} /></Field>
      </div>
      <LinesField label="What you receive" value={form.deliverables} onChange={value => set('deliverables', value)} placeholder={DELIVERABLES_PLACEHOLDER}
        hint={from(inherit?.deliverables?.length, `${inherit?.deliverables?.length} items`) || 'Code, documents, accounts, training: one per line. Only what every project of this kind gets.'} />
    </section>
    <section className="adm-card">
      <h2>How it is built</h2>
      {inherit && !form.stack?.length && inherit.stack?.length > 0 && <p className="adm-note">Empty = the category's stack: {inherit.stack.map(slug => TECH_NAME[slug] || slug).join(', ')}.</p>}
      <StackPicker value={form.stack} onChange={value => set('stack', value)} />
      {inherit && !form.build_options?.length && inherit.build_options?.length > 0 && <p className="adm-note">Empty = the category's options: {inherit.build_options.map(o => o.label).join(', ')}.</p>}
      <ItemsField config={BUILD_OPTIONS} value={form.build_options || []} onChange={value => set('build_options', value)} />
      <p className="adm-note">e.g. Custom code, WordPress, PHP (Laravel). Each with one line on what it means for the client: speed, cost, who can edit it, what needs renewing.</p>
    </section>
  </>;
}

// ---- Service categories ----------------------------------------------------
const websiteCategories = {
  key: 'website-categories', seo: 'web-categories', site: 'website', table: 'web_divisions', label: 'Service categories', singular: 'category', titleKey: 'name',
  groupHeader: 'Colour', priceHeader: 'Tab',
  columns: ['slug', 'code', 'name', 'tab', 'hue', 'summary', 'notes', 'addons', 'third_party', 'cover_url', 'cover_alt', ...DELIVERY_COLUMNS, 'featured', 'status', 'sort_order'],
  blank: () => ({ slug: '', code: '', name: '', tab: '', hue: 'cyan', summary: '', notes: [], addons: [], third_party: [], cover_url: '', cover_alt: '', ...DELIVERY_BLANK, featured: false, status: 'draft', sort_order: 0 }),
  fromRow: deliveryFromRow,
  validate: form => {
    const errors = commonChecks(form, 'name');
    if (!DIV_CODE_RE.test(form.code.trim())) errors.code = 'Use 2 to 5 capital letters, e.g. WEB.';
    if (!form.summary.trim()) errors.summary = 'Add a one-line summary.';
    return errors;
  },
  toPayload: form => ({
    ...commonPayload(form, 'name'), code: form.code.trim(), tab: form.tab.trim() || form.name.trim().replace(/ Development$/, ''), hue: form.hue,
    summary: form.summary.trim(), notes: form.notes, addons: form.addons, third_party: form.third_party, ...coverPayload(form), ...deliveryPayload(form),
  }),
  Form: ({ form, set, errors, setTitle, setSlug }) => <>
    <section className="adm-card">
      <h2>Category</h2>
      <TitleSlug label="Category name" placeholder="e.g. Website Development" titleKey="name" prefix="/services/" {...{ form, errors, setTitle, setSlug }} />
      <p className="adm-note">Changing the slug changes the link of every service in this category.</p>
      <div className="adm-two">
        <Field label="Code" error={errors.code} hint="Service codes start with it, e.g. WEB-01."><input value={form.code} onChange={event => set('code', event.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} maxLength={5} aria-invalid={!!errors.code} spellCheck={false} /></Field>
        <Field label="Tab label" hint="Short name for tabs, e.g. Web Apps. Empty = the name without “Development”."><input value={form.tab} onChange={event => set('tab', event.target.value)} maxLength={40} /></Field>
      </div>
      <Segmented label="Colour" value={form.hue} onChange={value => set('hue', value)} options={Object.entries(HUE_LABEL)} />
      <Field label="Summary" error={errors.summary} hint={`${form.summary.length}/200 · on the category card and page`}><textarea rows={2} value={form.summary} onChange={event => set('summary', event.target.value)} maxLength={200} aria-invalid={!!errors.summary} /></Field>
    </section>
    <section className="adm-card">
      <h2>On every service page in this category</h2>
      <LinesField label="Commercial notes" value={form.notes} onChange={value => set('notes', value)} placeholder={'Prices assume a clearly defined scope.'} />
      <LinesField label="Optional add-ons" value={form.addons} onChange={value => set('addons', value)} placeholder={'Additional pages\nData migration'} hint="Names only, no prices. One per line." />
      <LinesField label="Third-party and recurring costs" value={form.third_party} onChange={value => set('third_party', value)} placeholder={'Domain registration and renewal\nWebsite hosting'} />
    </section>
    <p className="adm-note">The next two cards are the defaults for every service in this category. A service can override any of them.</p>
    <DeliveryCards form={form} set={set} />
    <CoverCard form={form} set={set} folder={`website/categories/${form.slug}`} what="category" />
  </>,
  Preview: ({ form }) => <div className="adm-preview-card">
    <div className="adm-preview-media adm-preview-svc" style={{ background: HUE_HEX[form.hue] }}>{form.cover_url ? <SiteImg src={form.cover_url} alt="" /> : <b>{form.code || 'CODE'}</b>}<i>{form.tab || form.name || 'Category'}</i></div>
    <div className="adm-preview-body"><small>Division · {form.code || '—'}</small><b>{form.name || 'Untitled category'}</b><p>{form.summary || 'Summary appears here.'}</p></div>
  </div>,
  row: {
    thumb: row => (row.cover_url ? { img: row.cover_url } : { text: row.code, mono: true }),
    sub: row => `${row.code} · /services/${row.slug}`,
    group: row => HUE_LABEL[row.hue] || row.hue,
    price: row => ({ kind: 'soon', label: row.tab || row.name }),
  },
  search: row => `${row.name} ${row.code} ${row.slug} ${row.tab} ${row.summary}`,
  publicPath: row => `/services/${row.slug}`,
};

// ---- Services ----------------------------------------------------------------
function nextWebCode(ctx, division) {
  const prefix = webDivision(ctx, division)?.code || 'SRV';
  const numbers = (ctx?.codes || []).filter(c => c.startsWith(`${prefix}-`)).map(c => Number.parseInt(c.split('-')[1], 10)).filter(Number.isFinite);
  return `${prefix}-${String((numbers.length ? Math.max(...numbers) : 0) + 1).padStart(2, '0')}`;
}

function WebServiceForm({ form, set, setForm, errors, ctx, setTitle, setSlug, isNew }) {
  const pickDivision = next => setForm(f => ({ ...f, division: next, code: isNew && (!f.code || f.code === nextWebCode(ctx, f.division)) ? nextWebCode(ctx, next) : f.code }));
  return <>
    <section className="adm-card">
      <h2>Details</h2>
      <TitleSlug label="Service name" placeholder="e.g. Landing Page Development" titleKey="name" prefix={`/services/${form.division || '…'}/`} {...{ form, errors, setTitle, setSlug }} />
      <div className="adm-two">
        <SelectField label="Category" value={form.division} error={errors.division} onChange={pickDivision}
          options={(ctx.divisions || []).map(d => [d.slug, d.name])} hint="Add categories under Website → Service categories." />
        <Field label="Code" error={errors.code} hint={`Shown on the card, e.g. ${nextWebCode(ctx, form.division)}.`}><input value={form.code} onChange={event => set('code', event.target.value.toUpperCase().replace(/\s+/g, ''))} aria-invalid={!!errors.code} spellCheck={false} /></Field>
      </div>
    </section>
    <section className="adm-card">
      <h2>Price</h2>
      <div className="adm-two">
        <Field label="Starting price (RM)" error={errors.price_from} hint="Shown as “From RM…”."><div className="adm-input-wrap adm-prefix"><b>RM</b><input type="number" inputMode="numeric" min="0" step="100" value={form.price_from ?? ''} onChange={event => set('price_from', event.target.value)} aria-invalid={!!errors.price_from} /></div></Field>
        <Field label="Typical range up to (RM)" error={errors.price_to}><div className="adm-input-wrap adm-prefix"><b>RM</b><input type="number" inputMode="numeric" min="0" step="100" value={form.price_to ?? ''} onChange={event => set('price_to', event.target.value)} aria-invalid={!!errors.price_to} /></div></Field>
      </div>
      <Switch label="Open-ended range" hint={`Shows “${rm(form.price_from)} – ${rm(form.price_to)}${form.open_ended ? '+' : ''}”.`} checked={form.open_ended} onChange={value => set('open_ended', value)} />
      <Field label="Pricing basis" hint="Empty = per project. e.g. “per integration” shows a badge on the card."><input value={form.basis} onChange={event => set('basis', event.target.value)} placeholder="per project" maxLength={60} /></Field>
    </section>
    <section className="adm-card">
      <h2>Service page</h2>
      <Field label="Typical starting scope" error={errors.scope} hint="On the card and at the top of the service page."><textarea rows={3} value={form.scope} onChange={event => set('scope', event.target.value)} aria-invalid={!!errors.scope} /></Field>
      <Field label="Main cost factors" hint="One sentence, separated by commas: “Page count, forms, CMS and integrations.” The page turns it into a list."><textarea rows={3} value={form.factors} onChange={event => set('factors', event.target.value)} /></Field>
    </section>
    <DeliveryCards form={form} set={set} inherit={webDivision(ctx, form.division)} />
    <CoverCard form={form} set={set} folder={`website/services/${form.slug}`} what="service" />
  </>;
}

const websiteServices = {
  key: 'website-services', seo: 'web-services', site: 'website', table: 'web_services', label: 'Services', singular: 'service', titleKey: 'name',
  groupHeader: 'Category', priceHeader: 'Price',
  columns: ['code', 'slug', 'division', 'name', 'price_from', 'price_to', 'open_ended', 'basis', 'scope', 'factors', 'cover_url', 'cover_alt', ...DELIVERY_COLUMNS, 'featured', 'status', 'sort_order'],
  fromRow: deliveryFromRow,
  blank: ctx => {
    const division = ctx?.divisions?.[0]?.slug || '';
    return { code: nextWebCode(ctx, division), slug: '', division, name: '', price_from: '', price_to: '', open_ended: false, basis: '', scope: '', factors: '', cover_url: '', cover_alt: '', ...DELIVERY_BLANK, featured: false, status: 'draft', sort_order: 0 };
  },
  loadContext: async () => {
    const [divisions, codes] = await Promise.all([webDivisions(), supabase.from('web_services').select('code')]);
    return { divisions, codes: (codes.data || []).map(s => s.code) };
  },
  validate: form => {
    const errors = commonChecks(form, 'name');
    if (!CODE_RE.test(form.code.trim())) errors.code = 'Use a code like WEB-11.';
    if (!form.division) errors.division = 'Pick a category.';
    if (form.price_from === '' || form.price_from === null || !(Number(form.price_from) >= 0)) errors.price_from = 'Enter the starting price.';
    if (form.price_to !== '' && form.price_to !== null && Number(form.price_to) < Number(form.price_from)) errors.price_to = 'Must be at least the starting price.';
    if (!form.scope.trim()) errors.scope = 'Add the starting scope.';
    return errors;
  },
  toPayload: form => ({
    ...commonPayload(form, 'name'), code: form.code.trim(), division: form.division,
    price_from: int(form.price_from) || 0, price_to: Math.max(int(form.price_to) || 0, int(form.price_from) || 0),
    open_ended: Boolean(form.open_ended), basis: form.basis.trim(), scope: form.scope.trim(), factors: form.factors.trim(), ...coverPayload(form), ...deliveryPayload(form),
  }),
  duplicate: (copy, ctx) => ({ ...copy, code: nextWebCode(ctx, copy.division) }),
  Form: WebServiceForm,
  Preview: ({ form, ctx }) => <div className="adm-preview-card">
    <div className="adm-preview-media adm-preview-svc" style={{ background: HUE_HEX[webDivision(ctx, form.division)?.hue] }}>{form.cover_url ? <SiteImg src={form.cover_url} alt="" /> : <b>{form.code || 'CODE'}</b>}<i>{webDivision(ctx, form.division)?.tab || 'Category'}</i></div>
    <div className="adm-preview-body"><b>{form.name || 'Untitled service'}</b><p>{form.scope || 'Starting scope appears here.'}</p></div>
    <div className="adm-preview-foot"><span className="adm-price is-paid">From {rm(form.price_from)}</span><span className="adm-preview-btn">View details</span></div>
  </div>,
  row: {
    thumb: row => (row.cover_url ? { img: row.cover_url } : { text: row.code, mono: true }),
    sub: row => `${row.code} · /${row.slug}`,
    group: (row, ctx) => webDivisionName(ctx, row.division),
    // The short name the website's tabs use (Website, Web Apps…), for the list's tabs.
    tab: (row, ctx) => { const d = webDivision(ctx, row.division); return d?.tab || d?.name?.replace(/ Development$/, '') || row.division; },
    price: row => ({ kind: 'paid', label: `From ${rm(row.price_from)}` }),
  },
  search: (row, ctx) => `${row.name} ${row.code} ${row.slug} ${webDivisionName(ctx, row.division)} ${row.scope}`,
  publicPath: row => `/services/${row.division}/${row.slug}`,
};

// ---- Products ----------------------------------------------------------------
const PRODUCT_STAGES = [['concept', 'Concept'], ['planning', 'Planning'], ['design', 'Design'], ['development', 'In Development'], ['internal-testing', 'Internal Testing'], ['beta', 'Beta'], ['live', 'Live'], ['maintenance', 'Maintenance'], ['paused', 'Paused'], ['retired', 'Retired']];
const STAGE_LABEL = Object.fromEntries(PRODUCT_STAGES);
const PRODUCT_GROUPS = ['Omni Apps', 'Personal Digital Experience', 'Business Operating Systems', 'Influence Discovery & Collaboration', 'Personal Identity & Self-Understanding'];
const APP_CATEGORIES_WEB = ['Work & Organisation', 'Business Management', 'Creative Production', 'Technical & Data', 'Information & Operations', 'Intelligence Layer'];
const SHOT_SIZE = { ratio: [2400, 1588], label: '≈3:2', size: [2400, 1588], note: 'A browser-framed screenshot of the live site.' };
const SCREEN_SIZE = { ratio: [16, 10], size: [1920, 1200], note: 'A desktop or web screen. Phone screens (about 9:19.5, e.g. 1290 × 2796) work too: every screenshot is shown whole, never cropped.' };
const cleanShots = list => (Array.isArray(list) ? list : [])
  .map(s => ({ url: String(s?.url || '').trim(), alt: String(s?.alt || '').trim(), width: int(s?.width), height: int(s?.height) }))
  .filter(s => s.url);

// The app's interface screenshots: an upload and a description each, with their pixel size recorded for the site.
// The labels change for the portfolio's gallery, where the description is the caption under each photo.
function ScreenshotsField({ value, onChange, folder, label = 'Screenshots', itemLabel = 'Screenshot', add = 'Add screenshot', caption = 'What it shows', hint = 'One short line, e.g. “The task board, grouped by project”. Shown under the image and read by screen readers.', size = SCREEN_SIZE, max = 12, captionMax = 160, longCaption = false }) {
  const list = Array.isArray(value) ? value : [];
  // Sizes arrive after the image loads, so patch the latest list, not the one from that render.
  const latest = useRef(list);
  latest.current = list;
  const update = (index, patch) => onChange(latest.current.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)));
  const move = (index, step) => { const next = [...list]; const [entry] = next.splice(index, 1); next.splice(index + step, 0, entry); onChange(next); };
  return <div className="adm-items">
    <div className="adm-items-head"><span>{label}</span><small>{list.length} of {max}</small></div>
    {list.map((entry, index) => <div className="adm-item" key={index}>
      <div className="adm-item-bar">
        <b>{String(index + 1).padStart(2, '0')}</b>
        <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Move up">↑</button>
        <button type="button" onClick={() => move(index, 1)} disabled={index === list.length - 1} aria-label="Move down">↓</button>
        <button type="button" onClick={() => onChange(list.filter((_, i) => i !== index))} aria-label="Remove">Remove</button>
      </div>
      <div className="adm-item-fields">
        <div className="adm-item-long"><UploadField label={itemLabel} bucket="covers" value={entry.url || ''} onChange={url => update(index, { url, width: null, height: null })} folder={folder} size={size} /></div>
        <ImageSize url={entry.url} onSize={(width, height) => { if (entry.width !== width || entry.height !== height) update(index, { width, height }); }} />
        <Field label={caption} className="adm-item-long" hint={hint}>
          {longCaption
            ? <textarea rows={2} value={entry.alt || ''} onChange={event => update(index, { alt: event.target.value })} maxLength={captionMax} />
            : <input value={entry.alt || ''} onChange={event => update(index, { alt: event.target.value })} maxLength={captionMax} />}
        </Field>
      </div>
    </div>)}
    <button className="button button-secondary adm-items-add" type="button" disabled={list.length >= max} onClick={() => onChange([...list, { url: '', alt: '' }])}>+ {add}</button>
  </div>;
}
// Where a product can be downloaded or opened. The website shows a button for each (components/products/DownloadButtons.tsx).
export const DOWNLOAD_PLATFORMS = [['google-play', 'Google Play'], ['app-store', 'App Store (iPhone, iPad)'], ['windows', 'Windows'], ['macos', 'macOS'], ['linux', 'Linux'], ['web', 'Web app'], ['other', 'Other download']];
const LEGAL_PLACEHOLDER = {
  privacy_policy: 'What the app collects, why, where it is stored, who it is shared with, how long it is kept, and how to ask for it to be deleted. Type “/” for headings.',
  terms: 'Who may use it, accounts, payments and refunds, acceptable use, liability, ending the service and the governing law (Malaysia). Type “/” for headings.',
};

const websiteProducts = {
  key: 'website-products', seo: 'web-products', site: 'website', table: 'web_products', label: 'Products', singular: 'product', titleKey: 'name',
  groupHeader: 'Group', priceHeader: 'Stage',
  columns: ['slug', 'name', 'product_group', 'category', 'kind', 'positioning', 'stage', 'stage_confirmed', 'url', 'logo_url', 'shot_url', 'cover_url', 'cover_alt', 'screenshots', 'has_page', 'downloads', 'privacy_policy', 'terms', 'featured', 'status', 'sort_order'],
  blank: () => ({ slug: '', name: '', product_group: 'Omni Apps', category: 'Work & Organisation', kind: '', positioning: '', stage: 'concept', stage_confirmed: false, url: '', logo_url: '', shot_url: '', cover_url: '', cover_alt: '', screenshots: [], has_page: false, downloads: [], privacy_policy: '', terms: '', featured: false, status: 'draft', sort_order: 0 }),
  fromRow: row => ({ downloads: Array.isArray(row?.downloads) ? row.downloads : [], screenshots: Array.isArray(row?.screenshots) ? row.screenshots : [], privacy_policy: row?.privacy_policy || '', terms: row?.terms || '' }),
  loadContext: async () => ({
    groups: await distinct('web_products', 'product_group', PRODUCT_GROUPS),
    categories: await distinct('web_products', 'category', APP_CATEGORIES_WEB),
  }),
  validate: form => {
    const errors = commonChecks(form, 'name');
    if (!form.positioning.trim()) errors.positioning = 'Add one line on what it is for.';
    if (form.url?.trim() && !isHttpUrl(form.url)) errors.url = 'Start the link with https://';
    if (badLink(form.downloads)) errors.downloads = 'Start every download link with https://';
    if (cleanShots(form.screenshots).length && !form.has_page) errors.has_page = 'Turn on “Own product page”: the screenshots are shown on it.';
    if ((form.privacy_policy.trim() || form.terms.trim() || cleanLinks(form.downloads).length) && !form.has_page) errors.has_page = 'Turn on “Own product page”: the download buttons and legal pages live on it.';
    return errors;
  },
  toPayload: form => ({
    ...commonPayload(form, 'name'), product_group: form.product_group.trim() || 'Omni Apps',
    category: form.product_group === 'Omni Apps' ? form.category.trim() : '', kind: form.kind.trim(), positioning: form.positioning.trim(),
    stage: form.stage, stage_confirmed: Boolean(form.stage_confirmed), url: nil(form.url), logo_url: nil(form.logo_url), shot_url: nil(form.shot_url), ...coverPayload(form), screenshots: cleanShots(form.screenshots), has_page: Boolean(form.has_page),
    downloads: cleanLinks(form.downloads), privacy_policy: form.privacy_policy.trim(), terms: form.terms.trim(),
  }),
  Form: ({ form, set, errors, ctx, setTitle, setSlug }) => {
    const isApp = form.product_group === 'Omni Apps';
    return <>
      <section className="adm-card">
        <h2>Details</h2>
        <TitleSlug label="Product name" placeholder="e.g. Omni Docs" titleKey="name" prefix="/products/" {...{ form, errors, setTitle, setSlug }} />
        <div className="adm-two">
          <CreatableSelect label="Group" value={form.product_group} options={asOptions([...new Set([...(ctx.groups || PRODUCT_GROUPS), form.product_group].filter(Boolean))])} onChange={value => set('product_group', value)} onCreate={keepNew} hint="“Omni Apps”, or a platform group." />
          {isApp && <CreatableSelect label="App category" value={form.category} options={asOptions([...new Set([...(ctx.categories || APP_CATEGORIES_WEB), form.category].filter(Boolean))])} onChange={value => set('category', value)} onCreate={keepNew} hint="A filter on the Products page." />}
        </div>
        <Field label="Product type" hint="e.g. Business Operating System, Document Creation & Management."><input value={form.kind} onChange={event => set('kind', event.target.value)} maxLength={120} /></Field>
        <Field label="Positioning" error={errors.positioning} hint={`${form.positioning.length}/220 · on the card and the product page`}><textarea rows={2} value={form.positioning} onChange={event => set('positioning', event.target.value)} maxLength={220} aria-invalid={!!errors.positioning} /></Field>
      </section>
      <section className="adm-card">
        <h2>Stage and page</h2>
        <SelectField label="Stage" value={form.stage} options={PRODUCT_STAGES} onChange={value => set('stage', value)} />
        <Switch label="Stage confirmed" hint="Leave off until the stage is checked. A note for you; the site shows the stage either way." checked={form.stage_confirmed} onChange={value => set('stage_confirmed', value)} />
        <Switch label="Own product page" hint={`On: /products/${form.slug || 'slug'}. Off: a card on /products only.`} checked={form.has_page} onChange={value => set('has_page', value)} />
        {errors.has_page && <p className="adm-error" role="alert">{errors.has_page}</p>}
        <Field label="Website" error={errors.url} hint="Optional. The live product site."><input type="url" value={form.url || ''} onChange={event => set('url', event.target.value)} placeholder="https://" aria-invalid={!!errors.url} /></Field>
      </section>
      <section className="adm-card">
        <h2>Logo</h2>
        <UploadField label="Logo" kind="logo" bucket="covers" value={form.logo_url} onChange={value => set('logo_url', value)} folder={`website/products/${form.slug}`} size={IMAGE_SIZES.logo} />
        <p className="adm-note">On the card (over the cover) and at the top of the product page, on its own.</p>
      </section>
      <CoverCard form={form} set={set} folder={`website/products/${form.slug}`} empty={isApp ? 'No cover? The card shows the logo on the category’s colour instead.' : 'No cover? The card shows the browser screenshot below instead.'} />
      {!isApp && <section className="adm-card">
        <h2>Browser screenshot</h2>
        <UploadField label="Screenshot" bucket="covers" value={form.shot_url} onChange={value => set('shot_url', value)} folder={`website/products/${form.slug}`} size={SHOT_SIZE} />
      </section>}
      <section className="adm-card">
        <h2>Interface screenshots</h2>
        <p className="adm-note">The app’s screens, shown in a showcase on the product page in this order. Desktop and phone screenshots both work; each is shown whole. The first one leads.</p>
        <ScreenshotsField value={form.screenshots} onChange={value => set('screenshots', value)} folder={`website/products/${form.slug}/screens`} />
      </section>
      <section className="adm-card">
        <h2>Download and open</h2>
        <p className="adm-note">A button for each on the product page: Google Play, App Store, Windows, macOS, Linux or the web app. Use the store's public link, or a direct download (.exe, .msi, .dmg, .AppImage, .deb).</p>
        {errors.downloads && <p className="adm-error" role="alert">{errors.downloads}</p>}
        <PlatformLinks label="Download links" add="Add download link" platforms={DOWNLOAD_PLATFORMS} value={form.downloads} onChange={value => set('downloads', value)} placeholder="https://play.google.com/store/apps/details?id=…" />
      </section>
      {[['privacy_policy', 'Privacy policy', 'privacy'], ['terms', 'Terms and conditions', 'terms']].map(([key, title, path]) => <section className="adm-card" key={key}>
        <h2>{title}</h2>
        <p className="adm-note">Published at /products/{form.slug || 'slug'}/{path} and linked from the product page. App stores ask for these links. Empty = no page.</p>
        <Suspense fallback={<div className="bl-editor is-loading" aria-busy="true">Loading the editor…</div>}>
          <ContentEditor value={form[key]} onChange={md => set(key, md)} folder={`website/products/${form.slug || 'new'}`} placeholder={LEGAL_PLACEHOLDER[key]} />
        </Suspense>
      </section>)}
    </>;
  },
  Preview: ({ form }) => <div className="adm-preview-card adm-preview-app">
    <div className={form.cover_url ? 'adm-preview-app-top has-cover' : 'adm-preview-app-top'}>{form.cover_url && <SiteImg className="adm-preview-cover" src={form.cover_url} alt="" />}<span className="adm-preview-logo">{form.logo_url ? <SiteImg src={form.logo_url} alt="" /> : (form.name || 'A').slice(0, 1)}</span><i>{STAGE_LABEL[form.stage]}</i></div>
    <div className="adm-preview-body"><small>{form.product_group === 'Omni Apps' ? form.category : form.product_group}</small><b>{form.name || 'Untitled product'}</b><p>{form.positioning || 'Positioning appears here.'}</p></div>
    <div className="adm-preview-foot"><span className="adm-preview-btn">{form.has_page ? 'View product' : 'Card only'}</span></div>
  </div>,
  row: {
    thumb: row => ({ img: row.logo_url, text: row.name, contain: true }),
    sub: row => (row.has_page ? `/products/${row.slug}` : 'Card only'),
    group: row => (row.product_group === 'Omni Apps' ? `Omni Apps · ${row.category}` : row.product_group),
    tab: row => (row.product_group === 'Omni Apps' && row.category ? row.category : row.product_group),
    price: row => ({ kind: row.stage === 'live' ? 'free' : 'soon', label: STAGE_LABEL[row.stage] || row.stage }),
  },
  search: row => `${row.name} ${row.slug} ${row.product_group} ${row.category} ${row.kind} ${row.positioning}`,
  publicPath: row => (row.has_page ? `/products/${row.slug}` : '/products'),
};

// ---- Portfolio -----------------------------------------------------------------
// A project's services, tidied: [{ slug }] for a service on the Services page, [{ label }] for one typed in.
const cleanProjectServices = list => (Array.isArray(list) ? list : [])
  .map(item => (item?.slug ? { slug: String(item.slug).trim() } : { label: String(item?.label || '').trim() }))
  .filter(item => item.slug || item.label);
const LINK_CONFIG = { itemsLabel: 'Links', add: 'Add link', fields: [['href', 'URL', 'https://voyagemy.com'], ['label', 'Label', 'voyagemy.com']] };

// Records an uploaded image's size, which the site needs to lay it out without a jump.
function ImageSize({ url, onSize }) {
  useEffect(() => {
    if (!url) return undefined;
    let active = true;
    const img = new Image();
    img.onload = () => { if (active) onSize(img.naturalWidth, img.naturalHeight); };
    img.src = siteAsset('website', url);
    return () => { active = false; };
  }, [url]);
  return null;
}

const websitePortfolio = {
  key: 'website-portfolio', seo: 'web-projects', site: 'website', table: 'web_projects', label: 'Portfolio', singular: 'project', titleKey: 'name',
  groupHeader: 'Kind', priceHeader: 'Category',
  columns: ['slug', 'name', 'kind', 'client', 'division', 'services', 'summary', 'highlights', 'stack', 'links', 'image_url', 'image_alt', 'image_width', 'image_height', 'video_url', 'gallery', 'featured', 'status', 'sort_order'],
  blank: ctx => ({ slug: '', name: '', kind: 'client', client: '', division: ctx?.divisions?.[0]?.slug || '', services: [], summary: '', highlights: [], stack: [], links: [], image_url: '', image_alt: '', image_width: null, image_height: null, video_url: '', gallery: [], featured: false, status: 'draft', sort_order: 0 }),
  fromRow: row => ({
    video_url: row?.video_url || '',
    gallery: Array.isArray(row?.gallery) ? row.gallery : [],
    links: Array.isArray(row?.links) ? row.links : [],
    services: cleanProjectServices(row?.services),
    // Older rows saved the stack as names ("Next.js"): match them to the picker's slugs, keep the rest as typed.
    stack: [...new Set((Array.isArray(row?.stack) ? row.stack : []).map(techSlug).filter(Boolean))],
  }),
  loadContext: async () => {
    const [divisions, services] = await Promise.all([webDivisions(), supabase.from('web_services').select('slug, code, name, division').order('sort_order').order('name')]);
    return { divisions, services: services.data || [] };
  },
  validate: form => {
    const errors = commonChecks(form, 'name');
    if (!form.division) errors.division = 'Pick a category.';
    if (!form.summary.trim()) errors.summary = 'Add a summary.';
    if (form.links.some(l => l.href?.trim() && !isHttpUrl(l.href))) errors.links = 'Start every link with https://';
    return errors;
  },
  toPayload: form => ({
    ...commonPayload(form, 'name'), kind: form.kind, client: form.kind === 'client' ? form.client.trim() : '', division: form.division,
    services: cleanProjectServices(form.services), summary: form.summary.trim(), highlights: form.highlights, stack: form.stack,
    links: form.links.map(l => ({ href: String(l.href || '').trim(), label: String(l.label || '').trim() || String(l.href || '').replace(/^https?:\/\//, '') })).filter(l => l.href),
    image_url: nil(form.image_url), image_alt: form.image_url ? form.image_alt.trim() : '',
    image_width: form.image_url ? int(form.image_width) : null, image_height: form.image_url ? int(form.image_height) : null,
    video_url: nil(form.video_url), gallery: cleanShots(form.gallery),
  }),
  Form: ({ form, set, setForm, errors, ctx, setTitle, setSlug }) => <>
    <section className="adm-card">
      <h2>Details</h2>
      <TitleSlug label="Project name" placeholder="e.g. Voyage System" titleKey="name" prefix="/portfolio/" {...{ form, errors, setTitle, setSlug }} />
      <Segmented label="Kind" value={form.kind} onChange={value => set('kind', value)} options={[['client', 'Client project'], ['omni', 'In-house']]} />
      {form.kind === 'client' && <Field label="Client" hint="Registered name, shown on the card."><input value={form.client} onChange={event => set('client', event.target.value)} placeholder="e.g. Voyage Logistic (M) Sdn Bhd" maxLength={160} /></Field>}
      <Field label="Summary" error={errors.summary} hint={`${form.summary.length} characters · on the card and at the top of the project page`}><textarea rows={4} value={form.summary} onChange={event => set('summary', event.target.value)} aria-invalid={!!errors.summary} /></Field>
      <p className="adm-note">Never add a metric, client quote or outcome the client has not approved in writing.</p>
    </section>
    <section className="adm-card">
      <h2>Category and services</h2>
      <SelectField label="Main category" value={form.division} error={errors.division} onChange={value => set('division', value)}
        options={(ctx.divisions || []).map(d => [d.slug, d.name])} hint="Sets the card's colour and the portfolio filter. Add categories under Website → Service categories." />
      <ServicesPicker value={form.services} onChange={value => set('services', value)} ctx={ctx} division={form.division} />
    </section>
    <section className="adm-card">
      <h2>What was built</h2>
      <LinesField label="Scope" value={form.highlights} onChange={value => set('highlights', value)} placeholder={'Booking & Freight Tracking: MAWB/HAWB logging…\nInvoicing Engine: …'}
        hint="One per line. “Title: what it does” shows the title in bold on the project page." />
    </section>
    <section className="adm-card">
      <h2>How it is built</h2>
      <StackPicker value={form.stack} onChange={value => set('stack', value)} custom />
    </section>
    <section className="adm-card">
      <h2>Live links</h2>
      {errors.links && <p className="adm-error" role="alert">{errors.links}</p>}
      <ItemsField config={LINK_CONFIG} value={form.links} onChange={value => set('links', value)} />
      <p className="adm-note">Each link is a button at the top of the project page. The first one is the main button.</p>
    </section>
    <section className="adm-card">
      <h2>Cover image</h2>
      <p className="adm-note">The card's thumbnail and the large image at the top of the project page.</p>
      <UploadField label="Project image" bucket="covers" value={form.image_url} onChange={value => set('image_url', value)} folder={`website/portfolio/${form.slug}`} size={IMAGE_SIZES.wideCover} />
      <ImageSize url={form.image_url} onSize={(w, h) => setForm(f => (f.image_width === w && f.image_height === h ? f : { ...f, image_width: w, image_height: h }))} />
      {form.image_url && <Field label="Image description" hint="What the image shows, for screen readers and Google."><input value={form.image_alt} onChange={event => set('image_alt', event.target.value)} maxLength={200} /></Field>}
      {!form.image_url && <p className="adm-note">No image? The page shows a cover in the category's colour instead.</p>}
    </section>
    <section className="adm-card">
      <h2>Video preview</h2>
      <p className="adm-note">A short clip, silent and looping, that plays on the portfolio card while a visitor hovers over it (or presses and holds it on a phone). The cover image shows until it plays. 5 to 15 seconds of the project in use works best; it is muted, so no audio is needed.</p>
      <UploadField label="Preview clip" kind="video" bucket="videos" value={form.video_url} onChange={value => set('video_url', value)} folder={`website/portfolio/${form.slug || 'new'}`} />
      {form.video_url && !form.image_url && <p className="adm-note">Add a cover image too: the card shows it until the clip plays.</p>}
    </section>
    <section className="adm-card">
      <h2>Showcase photos</h2>
      <p className="adm-note">Screenshots of the project's pages, in a carousel on the project page in this order, each with its caption underneath. Shown whole, never cropped, so desktop and phone screens both work.</p>
      <ScreenshotsField value={form.gallery} onChange={value => set('gallery', value)} folder={`website/portfolio/${form.slug || 'new'}/gallery`}
        label="Photos" itemLabel="Photo" add="Add photo" caption="Caption" hint="What this page or screen is and what it does, e.g. “Booking form: the customer picks a service, a time and pays a deposit.” Shown under the photo and read by screen readers."
        size={IMAGE_SIZES.gallery} max={20} captionMax={240} longCaption />
    </section>
  </>,
  Preview: ({ form, ctx }) => <div className="adm-preview-card">
    <div className="adm-preview-media adm-preview-svc" style={{ background: HUE_HEX[webDivision(ctx, form.division)?.hue] }}>{form.image_url ? <SiteImg src={form.image_url} alt="" /> : <b>{(form.name || 'Project').replace(/^Nhako /, '')}</b>}<i>{form.kind === 'client' ? 'Client project' : 'In-house'}</i></div>
    <div className="adm-preview-body"><small>{form.kind === 'client' && form.client ? form.client : webDivision(ctx, form.division)?.tab}</small><b>{form.name || 'Untitled project'}</b><p>{form.summary || 'Summary appears here.'}</p></div>
    <div className="adm-preview-foot"><span className="adm-preview-btn">View project</span></div>
  </div>,
  row: {
    thumb: row => (row.image_url ? { img: row.image_url } : { text: row.name }),
    sub: row => `/portfolio/${row.slug}${row.client ? ` · ${row.client}` : ''}`,
    group: row => (row.kind === 'client' ? 'Client project' : 'In-house'),
    price: (row, ctx) => ({ kind: 'soon', label: webDivision(ctx, row.division)?.tab || row.division }),
  },
  search: row => `${row.name} ${row.slug} ${row.client} ${row.summary} ${(row.stack || []).join(' ')}`,
  publicPath: row => `/portfolio/${row.slug}`,
};

// ---- About page ----------------------------------------------------------------
const WEB_ABOUT = {
  hero: { label: 'Hero', anchor: '', hint: 'The top of the page: the big title and the intro paragraph.', body: 'Intro paragraph', eyebrow: false },
  'what-we-do': { label: 'What we do', anchor: 'what', hint: 'Cards that link to the main parts of the site.', body: null, eyebrow: true,
    config: { itemsLabel: 'Cards', add: 'Add card', max: 6, fields: [['meta', 'Tab label', 'Services'], ['title', 'Title', 'We build for clients'], ['href', 'Link', '/services'], ['text', 'Text', '', true]] } },
  principles: { label: 'Principles', anchor: 'how', hint: 'How we work: numbered principles.', body: 'Intro', eyebrow: true,
    config: { itemsLabel: 'Principles', add: 'Add principle', max: 8, fields: [['title', 'Title', 'Structure first'], ['text', 'Text', '', true]] } },
  team: { label: 'Team intro', anchor: 'team', hint: 'The heading above the team. The people are under Website → Team.', body: 'Intro', eyebrow: true },
};
const cleanWebItems = (slug, items) => {
  const keys = WEB_ABOUT[slug]?.config?.fields.map(([key]) => key) || [];
  return keys.length ? items.map(item => Object.fromEntries(keys.map(key => [key, String(item[key] || '').trim()]).filter(([, v]) => v))).filter(item => item.title) : [];
};

const websiteAbout = {
  key: 'website-about', seo: 'web-about', seoFor: f => f.slug === 'hero', site: 'website', table: 'web_about', label: 'About page', singular: 'section', titleKey: 'title',
  groupHeader: 'Section', priceHeader: 'Items',
  columns: ['slug', 'eyebrow', 'title', 'body', 'items', 'featured', 'status', 'sort_order'],
  blank: () => ({ slug: 'hero', eyebrow: '', title: '', body: '', items: [], featured: false, status: 'draft', sort_order: 0 }),
  fromRow: row => ({ items: Array.isArray(row?.items) ? row.items : [] }),
  validate: form => {
    const errors = {};
    if (!form.title.trim()) errors.title = 'Add a title.';
    if (WEB_ABOUT[form.slug]?.config && !cleanWebItems(form.slug, form.items).length) errors.items = 'Add at least one item.';
    return errors;
  },
  toPayload: form => ({
    slug: form.slug, eyebrow: WEB_ABOUT[form.slug]?.eyebrow ? form.eyebrow.trim() : '', title: form.title.trim(),
    body: WEB_ABOUT[form.slug]?.body ? form.body.trim() : '', items: cleanWebItems(form.slug, form.items),
    featured: false, status: form.status, sort_order: int(form.sort_order) || 0,
  }),
  Form: ({ form, set, errors, isNew }) => {
    const section = WEB_ABOUT[form.slug] || WEB_ABOUT.hero;
    return <>
      <section className="adm-card">
        <h2>{isNew ? 'Section' : section.label}</h2>
        {isNew && <Segmented label="Part of the page" value={form.slug} onChange={value => set('slug', value)} options={Object.entries(WEB_ABOUT).map(([value, s]) => [value, s.label])} />}
        {errors.slug && <p className="adm-error" role="alert">{errors.slug}</p>}
        <p className="adm-note">{section.hint}</p>
        {section.eyebrow && <Field label="Small label" hint="Shown above the title."><input value={form.eyebrow} onChange={event => set('eyebrow', event.target.value)} maxLength={40} /></Field>}
        <Field label="Title" error={errors.title} hint="Wrap words in *asterisks* for the italic accent."><input value={form.title} onChange={event => set('title', event.target.value)} maxLength={200} aria-invalid={!!errors.title} /></Field>
        {section.body && <Field label={section.body}><textarea rows={4} value={form.body} onChange={event => set('body', event.target.value)} /></Field>}
      </section>
      {section.config && <section className="adm-card">
        <h2>{section.config.itemsLabel}</h2>
        {errors.items && <p className="adm-error" role="alert">{errors.items}</p>}
        <ItemsField config={section.config} value={form.items} onChange={value => set('items', value)} />
      </section>}
    </>;
  },
  Preview: ({ form }) => <div className="adm-preview-card">
    <div className="adm-preview-body"><small>{form.eyebrow || WEB_ABOUT[form.slug]?.label}</small><b>{(form.title || 'Untitled section').replace(/\*/g, '')}</b><p>{form.body.split(/\n\s*\n/)[0] || `${cleanWebItems(form.slug, form.items).length} items`}</p></div>
  </div>,
  row: {
    thumb: row => ({ text: WEB_ABOUT[row.slug]?.label || row.slug }),
    sub: row => `/about${WEB_ABOUT[row.slug]?.anchor ? `#${WEB_ABOUT[row.slug].anchor}` : ''}`,
    group: row => WEB_ABOUT[row.slug]?.label || row.slug,
    price: row => ({ kind: 'soon', label: WEB_ABOUT[row.slug]?.config ? String((row.items || []).length) : '—' }),
  },
  search: row => `${row.title} ${row.slug} ${row.eyebrow} ${row.body}`,
  publicPath: row => `/about${WEB_ABOUT[row.slug]?.anchor ? `#${WEB_ABOUT[row.slug].anchor}` : ''}`,
};

// ---- Team ----------------------------------------------------------------------
// Where people can reach or follow a team member. Shown as buttons on /team/<slug> and in the page's markup (sameAs).
export const SOCIAL_PLATFORMS = [['linkedin', 'LinkedIn'], ['github', 'GitHub'], ['instagram', 'Instagram'], ['x', 'X (Twitter)'], ['facebook', 'Facebook'], ['tiktok', 'TikTok'], ['youtube', 'YouTube'], ['threads', 'Threads'], ['behance', 'Behance'], ['dribbble', 'Dribbble'], ['website', 'Website'], ['email', 'Email']];

const teamInitials = name => name.trim().split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase();

const websiteTeam = {
  key: 'website-team', seo: 'web-team', site: 'website', table: 'web_team', label: 'Team', singular: 'person', titleKey: 'name',
  groupHeader: 'Role', priceHeader: '',
  columns: ['slug', 'name', 'initials', 'role', 'bio', 'photo_url', 'links', 'featured', 'status', 'sort_order'],
  blank: () => ({ slug: '', name: '', initials: '', role: '', bio: '', photo_url: '', links: [], featured: false, status: 'draft', sort_order: 0 }),
  fromRow: row => ({ links: Array.isArray(row?.links) ? row.links : [] }),
  validate: form => {
    const errors = commonChecks(form, 'name');
    if (!form.role.trim()) errors.role = 'Add the role.';
    if (badLink(form.links)) errors.links = 'Start every link with https://, and check the email address.';
    return errors;
  },
  toPayload: form => ({ ...commonPayload(form, 'name'), initials: (form.initials.trim() || teamInitials(form.name)).slice(0, 3), role: form.role.trim(), bio: form.bio.trim(), photo_url: nil(form.photo_url), links: cleanLinks(form.links) }),
  Form: ({ form, set, errors, setTitle, setSlug }) => <>
    <section className="adm-card">
      <h2>Person</h2>
      <TitleSlug label="Name" placeholder="e.g. Hakim Zamri" titleKey="name" prefix="/about#team · " {...{ form, errors, setTitle, setSlug }} />
      <p className="adm-note">Public short name only. Never a full legal name, IC number or anything personal.</p>
      <div className="adm-two">
        <Field label="Role" error={errors.role}><input value={form.role} onChange={event => set('role', event.target.value)} placeholder="e.g. Backend Developer" maxLength={80} aria-invalid={!!errors.role} /></Field>
        <Field label="Initials" hint={`Shown when there is no photo. Empty = ${teamInitials(form.name) || 'from the name'}.`}><input value={form.initials} onChange={event => set('initials', event.target.value.toUpperCase())} maxLength={3} /></Field>
      </div>
      <Field label="Bio" hint={`${form.bio.length}/400`}><textarea rows={4} value={form.bio} onChange={event => set('bio', event.target.value)} maxLength={400} /></Field>
    </section>
    <section className="adm-card">
      <h2>Photo</h2>
      <UploadField label="Photo (optional)" kind="logo" bucket="covers" value={form.photo_url} onChange={value => set('photo_url', value)} folder={`website/team/${form.slug}`} size={IMAGE_SIZES.logo} />
    </section>
    <section className="adm-card">
      <h2>Social and contact links</h2>
      <p className="adm-note">Buttons on the person's page, so visitors can connect or get in touch. Google also uses them to tie the profiles to this person. Only public work profiles the person agreed to share.</p>
      {errors.links && <p className="adm-error" role="alert">{errors.links}</p>}
      <PlatformLinks label="Links" add="Add link" platforms={SOCIAL_PLATFORMS} value={form.links} onChange={value => set('links', value)} placeholder="https://www.linkedin.com/in/…" />
    </section>
  </>,
  Preview: ({ form }) => <div className="adm-preview-card adm-preview-app">
    <div className="adm-preview-app-top"><span className="adm-preview-logo">{form.photo_url ? <SiteImg src={form.photo_url} alt="" /> : (form.initials || teamInitials(form.name) || '?')}</span></div>
    <div className="adm-preview-body"><small>{form.role || 'Role'}</small><b>{form.name || 'Name'}</b><p>{form.bio || 'Bio appears here.'}</p></div>
  </div>,
  row: {
    thumb: row => (row.photo_url ? { img: row.photo_url } : { text: row.initials || row.name, mono: true }),
    sub: row => row.role,
    group: row => row.role,
    price: () => ({ kind: 'soon', label: 'Team' }),
  },
  search: row => `${row.name} ${row.role} ${row.bio}`,
  publicPath: () => '/about#team',
};

// ---- Reviews -------------------------------------------------------------------
// Real feedback from real clients, shown as a sliding row of review cards on the home page. A review goes live
// only with the client's agreement (consent), which the database also enforces. The section stays hidden until
// one is live. Never write a review for a client or change their words beyond fixing typos.
const PHOTO_SIZE = { ratio: [1, 1], size: [400, 400], min: 120, note: 'Square, the face in the middle. Shown small in a circle. Only with the client\'s permission.' };
const STARS = n => '★'.repeat(n) + '☆'.repeat(5 - n);

const websiteTestimonials = {
  key: 'website-testimonials', site: 'website', table: 'web_testimonials', label: 'Reviews', singular: 'review', titleKey: 'name',
  groupHeader: 'Service', priceHeader: 'Rating',
  columns: ['slug', 'name', 'role', 'company', 'service', 'rating', 'body', 'photo_url', 'reviewed_on', 'source', 'source_url', 'consent', 'featured', 'status', 'sort_order'],
  blank: () => ({ slug: '', name: '', role: '', company: '', service: '', rating: 5, body: '', photo_url: '', reviewed_on: new Date().toISOString().slice(0, 10), source: 'direct', source_url: '', consent: false, featured: false, status: 'draft', sort_order: 0 }),
  fromRow: row => ({ rating: row?.rating || 5, reviewed_on: row?.reviewed_on || '', source: row?.source || 'direct', consent: Boolean(row?.consent) }),
  validate: form => {
    const errors = commonChecks(form, 'name');
    if (!form.body.trim()) errors.body = 'Add the client\'s review, in their own words.';
    if (form.source === 'google' && form.source_url.trim() && !isHttpUrl(form.source_url.trim())) errors.source_url = 'Start the link with https://';
    if (form.status === 'published' && !form.consent) errors.consent = 'Tick this once the client has agreed, before the review goes live.';
    return errors;
  },
  toPayload: form => ({ ...commonPayload(form, 'name'), role: form.role.trim(), company: form.company.trim(), service: form.service.trim(), rating: Math.min(5, Math.max(1, int(form.rating) || 5)), body: form.body.trim(), photo_url: nil(form.photo_url), reviewed_on: nil(form.reviewed_on), source: form.source, source_url: form.source === 'google' ? nil(form.source_url) : null, consent: Boolean(form.consent) }),
  Form: ({ form, set, errors, setTitle, setSlug }) => <>
    <section className="adm-card">
      <h2>Client</h2>
      <p className="adm-note">Only real feedback from a real client, in their own words. Fix typos only.</p>
      <TitleSlug label="Name" placeholder="e.g. Aina Rahman" titleKey="name" prefix="Home · reviews · " {...{ form, errors, setTitle, setSlug }} />
      <div className="adm-two">
        <Field label="Role (optional)"><input value={form.role} onChange={event => set('role', event.target.value)} placeholder="e.g. Owner" maxLength={120} /></Field>
        <Field label="Company (optional)"><input value={form.company} onChange={event => set('company', event.target.value)} placeholder="e.g. Klinik Aina" maxLength={160} /></Field>
      </div>
      <Field label="Service (optional)" hint="What we built for them, e.g. Booking & Appointment System."><input value={form.service} onChange={event => set('service', event.target.value)} maxLength={160} /></Field>
    </section>
    <section className="adm-card">
      <h2>Review</h2>
      <Segmented label="Rating" value={String(form.rating)} onChange={value => set('rating', Number(value))} options={[5, 4, 3, 2, 1].map(n => [String(n), STARS(n)])} />
      <Field label="Review" error={errors.body} hint={`${form.body.length}/1200`}><textarea rows={7} value={form.body} onChange={event => set('body', event.target.value)} maxLength={1200} aria-invalid={!!errors.body} /></Field>
      <div className="adm-two">
        <Field label="Date of the review"><input type="date" value={form.reviewed_on || ''} onChange={event => set('reviewed_on', event.target.value)} /></Field>
        <Segmented label="Where it came from" value={form.source} onChange={value => set('source', value)} options={[['direct', 'Sent to us'], ['google', 'Google review']]} />
      </div>
      {form.source === 'google' && <Field label="Link to the review on Google (optional)" error={errors.source_url}><input value={form.source_url} onChange={event => set('source_url', event.target.value)} placeholder="https://g.co/kgs/…" aria-invalid={!!errors.source_url} /></Field>}
    </section>
    <section className="adm-card">
      <h2>Photo</h2>
      <UploadField label="Client photo (optional)" kind="logo" bucket="covers" value={form.photo_url} onChange={value => set('photo_url', value)} folder={`website/reviews/${form.slug}`} size={PHOTO_SIZE} />
      <p className="adm-note">Without a photo the card shows the client's initials.</p>
    </section>
    <section className="adm-card">
      <h2>Permission</h2>
      {errors.consent && <p className="adm-error" role="alert">{errors.consent}</p>}
      <Switch label="The client agreed to this being shown" hint="Their name, words and photo (if any), on omnisystems.my. Needed before it can go live." checked={form.consent} onChange={value => set('consent', value)} />
    </section>
  </>,
  Preview: ({ form }) => <div className="adm-preview-card adm-preview-app">
    <div className="adm-preview-app-top"><span className="adm-preview-logo">{form.photo_url ? <SiteImg src={form.photo_url} alt="" /> : (teamInitials(form.name || '?') || '?')}</span></div>
    <div className="adm-preview-body"><small>{STARS(form.rating || 5)}</small><b>{form.name || 'Name'}</b><p>{form.body || 'The review appears here.'}</p></div>
  </div>,
  row: {
    thumb: row => (row.photo_url ? { img: row.photo_url } : { text: teamInitials(row.name || '?'), mono: true }),
    sub: row => [row.role, row.company].filter(Boolean).join(', ') || (row.consent ? 'Consent given' : 'No consent yet'),
    group: row => row.service || 'Other',
    price: row => ({ kind: 'soon', label: STARS(row.rating || 5) }),
  },
  search: row => `${row.name} ${row.company} ${row.service} ${row.body}`,
  publicPath: () => '/#reviews',
};

export const GROUPS = [
  { key: 'website', label: 'Website', entities: ['website-services', 'website-categories', 'website-products', 'website-portfolio', 'website-about', 'website-team', 'website-testimonials'] },
];

export const ENTITIES = {
  'website-services': websiteServices, 'website-categories': websiteCategories, 'website-products': websiteProducts,
  'website-portfolio': websitePortfolio, 'website-about': websiteAbout, 'website-team': websiteTeam, 'website-testimonials': websiteTestimonials };

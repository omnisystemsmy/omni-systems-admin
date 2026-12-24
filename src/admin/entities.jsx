// What the admin can manage: the Omni Systems website (omnisystems.my): page sections, services, service categories, industries,
// products, portfolio, the About page, the team, reviews, the FAQ and the site settings.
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
          {long ? <textarea rows={typeof long === 'number' ? long : 2} value={item[key] || ''} onChange={event => update(index, key, event.target.value)} placeholder={placeholder} />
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
// Problem first (owner, 2026-12-23): each service opens with the customer's problem, then how it helps and what changes.
const SERVICE_PROBLEMS = { itemsLabel: 'Problems it solves', add: 'Add problem', max: 6, fields: [['problem', 'The problem, in the customer’s words', 'Orders come in by WhatsApp and get lost.', true], ['fix', 'How it helps', 'Customers order and pay in your own shop, and every order is recorded.', true]] };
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
      <TitleSlug label="Service name" placeholder="e.g. Online Shop" titleKey="name" prefix={`/solutions/${form.division || '…'}/`} {...{ form, errors, setTitle, setSlug }} />
      <div className="adm-two">
        <SelectField label="Category" value={form.division} error={errors.division} onChange={pickDivision}
          options={(ctx.divisions || []).map(d => [d.slug, d.name])} hint="Add categories under Website → Service categories." />
        <Field label="Code" error={errors.code} hint={`Shown on the card, e.g. ${nextWebCode(ctx, form.division)}.`}><input value={form.code} onChange={event => set('code', event.target.value.toUpperCase().replace(/\s+/g, ''))} aria-invalid={!!errors.code} spellCheck={false} /></Field>
      </div>
      <Field label="Catalogue name" hint="The service's name in the service catalogue, e.g. Customer Relationship Management (CRM). Shown on the page as “Also known as”. Empty = the catalogue name for this code."><input value={form.catalogue_name || ''} onChange={event => set('catalogue_name', event.target.value)} maxLength={120} /></Field>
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
      <h2>Problem first</h2>
      <Field label="Opening" hint="The customer's problem, then what this does about it, in one or two sentences. Shown at the top of the page, on the cards and in search results."><textarea rows={3} value={form.pitch || ''} onChange={event => set('pitch', event.target.value)} placeholder="Selling through chats means retyping orders and checking payment screenshots. Your own online shop lets customers order and pay in one place." /></Field>
      <ItemsField config={SERVICE_PROBLEMS} value={form.problems || []} onChange={value => set('problems', value)} />
      <LinesField label="What changes for the customer" value={form.results || []} onChange={value => set('results', value)} placeholder={'Orders arrive complete, in one list\nCustomers can buy at any hour'} hint="One per line. No figures or promised outcomes." />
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
  columns: ['code', 'slug', 'division', 'name', 'catalogue_name', 'price_from', 'price_to', 'open_ended', 'basis', 'pitch', 'problems', 'results', 'scope', 'factors', 'cover_url', 'cover_alt', ...DELIVERY_COLUMNS, 'featured', 'status', 'sort_order'],
  fromRow: row => ({ ...deliveryFromRow(row), catalogue_name: row?.catalogue_name || '', pitch: row?.pitch || '', problems: Array.isArray(row?.problems) ? row.problems : [], results: Array.isArray(row?.results) ? row.results : [] }),
  blank: ctx => {
    const division = ctx?.divisions?.[0]?.slug || '';
    return { code: nextWebCode(ctx, division), slug: '', division, name: '', catalogue_name: '', price_from: '', price_to: '', open_ended: false, basis: '', pitch: '', problems: [], results: [], scope: '', factors: '', cover_url: '', cover_alt: '', ...DELIVERY_BLANK, featured: false, status: 'draft', sort_order: 0 };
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
    ...commonPayload(form, 'name'), code: form.code.trim(), division: form.division, catalogue_name: String(form.catalogue_name || '').trim(),
    price_from: int(form.price_from) || 0, price_to: Math.max(int(form.price_to) || 0, int(form.price_from) || 0),
    open_ended: Boolean(form.open_ended), basis: form.basis.trim(),
    pitch: String(form.pitch || '').trim(), problems: cleanItems(SERVICE_PROBLEMS.fields, form.problems).filter(x => x.problem && x.fix), results: (form.results || []).map(x => String(x).trim()).filter(Boolean),
    scope: form.scope.trim(), factors: form.factors.trim(), ...coverPayload(form), ...deliveryPayload(form),
  }),
  duplicate: (copy, ctx) => ({ ...copy, code: nextWebCode(ctx, copy.division) }),
  Form: WebServiceForm,
  Preview: ({ form, ctx }) => <div className="adm-preview-card">
    <div className="adm-preview-media adm-preview-svc" style={{ background: HUE_HEX[webDivision(ctx, form.division)?.hue] }}>{form.cover_url ? <SiteImg src={form.cover_url} alt="" /> : <b>{form.code || 'CODE'}</b>}<i>{webDivision(ctx, form.division)?.tab || 'Category'}</i></div>
    <div className="adm-preview-body"><b>{form.name || 'Untitled service'}</b><p>{form.pitch || form.scope || 'The opening appears here.'}</p></div>
    <div className="adm-preview-foot"><span className="adm-price is-paid">From {rm(form.price_from)}</span><span className="adm-preview-btn">View details</span></div>
  </div>,
  row: {
    thumb: row => (row.cover_url ? { img: row.cover_url } : { text: row.code, mono: true }),
    sub: row => [row.code, row.catalogue_name, `/${row.slug}`].filter(Boolean).join(" · "),
    group: (row, ctx) => webDivisionName(ctx, row.division),
    // The short name the website's tabs use (Website, Web Apps…), for the list's tabs.
    tab: (row, ctx) => { const d = webDivision(ctx, row.division); return d?.tab || d?.name?.replace(/ Development$/, '') || row.division; },
    price: row => ({ kind: 'paid', label: `From ${rm(row.price_from)}` }),
  },
  search: (row, ctx) => `${row.name} ${row.catalogue_name || ''} ${row.code} ${row.slug} ${webDivisionName(ctx, row.division)} ${row.scope}`,
  publicPath: row => `/solutions/${row.division}/${row.slug}`,
};

// ---- Products ----------------------------------------------------------------
const PRODUCT_STAGES = [['concept', 'Concept'], ['planning', 'Planning'], ['design', 'Design'], ['development', 'In Development'], ['internal-testing', 'Internal Testing'], ['beta', 'Beta'], ['live', 'Live'], ['maintenance', 'Maintenance'], ['paused', 'Paused'], ['retired', 'Retired']];
const STAGE_LABEL = Object.fromEntries(PRODUCT_STAGES);
// A product's type is what it is, in the plural: a tab on /products. Any new one typed in the editor joins the list.
const PRODUCT_TYPES = ['Platforms', 'Omni Apps', 'Systems', 'Web apps', 'Mobile apps', 'Desktop apps', 'Ebooks', 'Templates', 'Courses'];
// The category is the filter on /products, across every type. Optional.
const PRODUCT_CATEGORIES = ['Business Management', 'Work & Organisation', 'Creative Production', 'Technical & Data', 'Information & Operations', 'Intelligence Layer', 'Personal Digital Experience', 'Business Operating Systems', 'Influence Discovery & Collaboration', 'Personal Identity & Self-Understanding'];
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
  groupHeader: 'Type', priceHeader: 'Stage',
  featuredHint: 'Shown on the home page, eight at most, in this order. Products not featured are counted in one line under them and listed on /products.',
  columns: ['slug', 'name', 'product_group', 'category', 'kind', 'positioning', 'stage', 'stage_confirmed', 'url', 'logo_url', 'shot_url', 'cover_url', 'cover_alt', 'screenshots', 'has_page', 'downloads', 'privacy_policy', 'terms', 'featured', 'status', 'sort_order'],
  blank: () => ({ slug: '', name: '', product_group: '', category: '', kind: '', positioning: '', stage: 'concept', stage_confirmed: false, url: '', logo_url: '', shot_url: '', cover_url: '', cover_alt: '', screenshots: [], has_page: false, downloads: [], privacy_policy: '', terms: '', featured: false, status: 'draft', sort_order: 0 }),
  fromRow: row => ({ downloads: Array.isArray(row?.downloads) ? row.downloads : [], screenshots: Array.isArray(row?.screenshots) ? row.screenshots : [], privacy_policy: row?.privacy_policy || '', terms: row?.terms || '' }),
  loadContext: async () => ({
    types: await distinct('web_products', 'product_group', PRODUCT_TYPES),
    categories: await distinct('web_products', 'category', PRODUCT_CATEGORIES),
  }),
  validate: form => {
    const errors = commonChecks(form, 'name');
    if (!form.product_group.trim()) errors.product_group = 'Choose a type, or type a new one (e.g. Systems, Ebooks).';
    if (!form.positioning.trim()) errors.positioning = 'Add one line on what it is for.';
    if (form.url?.trim() && !isHttpUrl(form.url)) errors.url = 'Start the link with https://';
    if (badLink(form.downloads)) errors.downloads = 'Start every download link with https://';
    if (cleanShots(form.screenshots).length && !form.has_page) errors.has_page = 'Turn on “Own product page”: the screenshots are shown on it.';
    if ((form.privacy_policy.trim() || form.terms.trim() || cleanLinks(form.downloads).length) && !form.has_page) errors.has_page = 'Turn on “Own product page”: the download buttons and legal pages live on it.';
    return errors;
  },
  toPayload: form => ({
    ...commonPayload(form, 'name'), product_group: form.product_group.trim(),
    category: form.category.trim(), kind: form.kind.trim(), positioning: form.positioning.trim(),
    stage: form.stage, stage_confirmed: Boolean(form.stage_confirmed), url: nil(form.url), logo_url: nil(form.logo_url), shot_url: nil(form.shot_url), ...coverPayload(form), screenshots: cleanShots(form.screenshots), has_page: Boolean(form.has_page),
    downloads: cleanLinks(form.downloads), privacy_policy: form.privacy_policy.trim(), terms: form.terms.trim(),
  }),
  Form: ({ form, set, errors, ctx, setTitle, setSlug }) => {
    return <>
      <section className="adm-card">
        <h2>Details</h2>
        <TitleSlug label="Product name" placeholder="e.g. Omni Docs" titleKey="name" prefix="/products/" {...{ form, errors, setTitle, setSlug }} />
        <div className="adm-two">
          <CreatableSelect label="Type" value={form.product_group} error={errors.product_group} options={asOptions([...new Set([...(ctx.types || PRODUCT_TYPES), form.product_group].filter(Boolean))])} onChange={value => set('product_group', value)} onCreate={keepNew} hint="In the plural: a tab on /products. Type a new one to add it, e.g. Systems, Ebooks." />
          <CreatableSelect label="Category" value={form.category} options={[['', 'None'], ...asOptions([...new Set([...(ctx.categories || PRODUCT_CATEGORIES), form.category].filter(Boolean))])]} onChange={value => set('category', value)} onCreate={keepNew} hint="Optional. The filter on /products, across every type." />
        </div>
        <Field label="What it is" hint="One line under the name, e.g. CRM system, Ebook, Business Operating System."><input value={form.kind} onChange={event => set('kind', event.target.value)} maxLength={120} /></Field>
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
      <CoverCard form={form} set={set} folder={`website/products/${form.slug}`} empty="No cover? The card shows the browser screenshot below, else the logo on the category’s colour." />
      <section className="adm-card">
        <h2>Browser screenshot</h2>
        <p className="adm-note">Optional. The live site or app in a browser frame: on the home page when the product is featured, and on the product page when there are no interface screenshots.</p>
        <UploadField label="Screenshot" bucket="covers" value={form.shot_url} onChange={value => set('shot_url', value)} folder={`website/products/${form.slug}`} size={SHOT_SIZE} />
      </section>
      <section className="adm-card">
        <h2>Interface screenshots</h2>
        <p className="adm-note">The product’s screens or pages, shown in a showcase on the product page in this order. Desktop and phone screenshots both work; each is shown whole. The first one leads.</p>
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
    <div className="adm-preview-body"><small>{form.category || form.product_group || 'Type'}</small><b>{form.name || 'Untitled product'}</b><p>{form.positioning || 'Positioning appears here.'}</p></div>
    <div className="adm-preview-foot"><span className="adm-preview-btn">{form.has_page ? 'View product' : 'Card only'}</span></div>
  </div>,
  row: {
    thumb: row => ({ img: row.logo_url, text: row.name, contain: true }),
    sub: row => (row.has_page ? `/products/${row.slug}` : 'Card only'),
    group: row => [row.product_group, row.category].filter(Boolean).join(' · '),
    tab: row => row.product_group,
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
  columns: ['slug', 'name', 'kind', 'client', 'division', 'services', 'summary', 'problem', 'highlights', 'stack', 'links', 'image_url', 'image_alt', 'image_width', 'image_height', 'video_url', 'gallery', 'featured', 'status', 'sort_order'],
  blank: ctx => ({ slug: '', name: '', kind: 'client', client: '', division: ctx?.divisions?.[0]?.slug || '', services: [], summary: '', problem: '', highlights: [], stack: [], links: [], image_url: '', image_alt: '', image_width: null, image_height: null, video_url: '', gallery: [], featured: false, status: 'draft', sort_order: 0 }),
  fromRow: row => ({
    problem: row?.problem || '',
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
    services: cleanProjectServices(form.services), summary: form.summary.trim(), problem: form.problem.trim(), highlights: form.highlights, stack: form.stack,
    links: form.links.map(l => ({ href: String(l.href || '').trim(), label: String(l.label || '').trim() || String(l.href || '').replace(/^https?:\/\//, '') })).filter(l => l.href),
    image_url: nil(form.image_url), image_alt: form.image_url ? form.image_alt.trim() : '',
    image_width: form.image_url ? int(form.image_width) : null, image_height: form.image_url ? int(form.image_height) : null,
    video_url: nil(form.video_url), gallery: cleanShots(form.gallery),
  }),
  Form: ({ form, set, setForm, errors, ctx, setTitle, setSlug }) => <>
    <section className="adm-card">
      <h2>Details</h2>
      <TitleSlug label="Project name" placeholder="e.g. Voyage System" titleKey="name" prefix="/portfolio/" {...{ form, errors, setTitle, setSlug }} />
      <Segmented label="Kind" value={form.kind} onChange={value => set('kind', value)} options={[['client', 'Client project'], ['omni', 'In-house'], ['lab', 'Experiment']]} />
      {form.kind === 'client' && <Field label="Client" hint="Registered name, shown on the card."><input value={form.client} onChange={event => set('client', event.target.value)} placeholder="e.g. Voyage Logistic (M) Sdn Bhd" maxLength={160} /></Field>}
      <Field label="Summary" error={errors.summary} hint={`${form.summary.length} characters · on the card and at the top of the project page`}><textarea rows={4} value={form.summary} onChange={event => set('summary', event.target.value)} aria-invalid={!!errors.summary} /></Field>
      <Field label="The problem" hint={`${form.problem.length} characters · what the client (or we) had to put up with before, in plain words. Shown first on the portfolio and the project page.`}><textarea rows={3} value={form.problem} onChange={event => set('problem', event.target.value)} placeholder="Bookings, invoices and accounts were kept in separate spreadsheets…" /></Field>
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
    <div className="adm-preview-media adm-preview-svc" style={{ background: HUE_HEX[webDivision(ctx, form.division)?.hue] }}>{form.image_url ? <SiteImg src={form.image_url} alt="" /> : <b>{(form.name || 'Project').replace(/^Nhako /, '')}</b>}<i>{form.kind === 'client' ? 'Client project' : form.kind === 'lab' ? 'Experiment' : 'In-house'}</i></div>
    <div className="adm-preview-body"><small>{form.kind === 'client' && form.client ? form.client : webDivision(ctx, form.division)?.tab}</small><b>{form.name || 'Untitled project'}</b><p>{form.summary || 'Summary appears here.'}</p></div>
    <div className="adm-preview-foot"><span className="adm-preview-btn">View project</span></div>
  </div>,
  row: {
    thumb: row => (row.image_url ? { img: row.image_url } : { text: row.name }),
    sub: row => `/portfolio/${row.slug}${row.client ? ` · ${row.client}` : ''}`,
    group: row => (row.kind === 'client' ? 'Client project' : row.kind === 'lab' ? 'Experiment' : 'In-house'),
    price: (row, ctx) => ({ kind: 'soon', label: webDivision(ctx, row.division)?.tab || row.division }),
  },
  search: row => `${row.name} ${row.slug} ${row.client} ${row.summary} ${row.problem || ''} ${(row.stack || []).join(' ')}`,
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

// ---- Page sections -------------------------------------------------------------
// The copy of every section on the home page, the Services and Industries pages and the process steps, one row
// per slug (table web_sections). The slugs are the website's (data/sections.ts there), which also keeps the text
// the table was seeded with: a section with no live row shows that text. A link field left empty keeps the default.
// Text fields: [key, label, placeholder, hint]. {services}, {divisions} and {client_industries} are filled in from
// the catalogue when the site builds, where a hint says so.
const LINK = (key, label, placeholder) => [[`${key}_label`, `${label} text`, placeholder[0]], [`${key}_href`, `${label} link`, placeholder[1], 'A page path like /services, or #quote for a part of the same page.']];
const STEPS_ITEMS = (max, label) => ({ itemsLabel: label, add: 'Add step', max, fields: [['title', 'Title', 'Brief'], ['text', 'Text', '', true]] });
const WEB_SECTIONS = {
  'home-hero': { page: 'home', label: 'Home: hero', path: '/', hint: 'The top of the home page: the headline (keep it short enough for two lines), the intro, two buttons, two facts and the picture on the right.', body: 'Intro paragraph',
    image: { label: 'Hero picture', ratio: [5, 4], size: [1500, 1200], note: 'Landscape 5:4, 1500 × 1200. Shown whole, with no frame and no cropping, so an illustration with a transparent background (PNG or WebP) sits straight on the page. A photo also works but will show as a plain rectangle. Until one is added the site shows a marked placeholder.' },
    items: { itemsLabel: 'Facts under the buttons', add: 'Add fact', max: 2, fields: [['title', 'Fact', 'SSM registered']] },
    data: [...LINK('cta', 'Main button', ['Explore our services', '/services']), ...LINK('cta2', 'Second button', ['Request a quote', '#quote']),
      ['rating_label', 'Rating line text', 'five-star client reviews', 'Above the headline, after the number of live five-star reviews (counted from Website → Reviews). Hidden while there are none.']] },
  'home-tech': { page: 'home', label: 'Home: technology strip', path: '/', hint: 'The moving row of technology logos under the hero, all in one grey.', tags: true, data: LINK('link', 'Link', ['See the full stack', '/technology']) },
  'home-company': { page: 'home', label: 'Home: about the company', path: '/', hint: 'The dark section about the company and its figures. It can have a picture or a looping video behind it; the section stays dark either way.', eyebrow: true, body: 'Paragraph',
    image: { label: 'Background picture', ratio: [16, 9], size: [1920, 1080], note: 'Optional. Shown across the whole dark section, under a dark wash that keeps the text readable, so the section stays dark. The section is wide (about 2.5:1 on a laptop) and tall on a phone, so the edges are cropped: use 16:9, 1920 × 1080, and keep what matters in the middle. A dark, quiet picture works best.' }, video: true,
    items: { itemsLabel: 'Figures', add: 'Add figure', max: 4, fields: [['value', 'Figure', '30+'], ['title', 'Label', 'Projects delivered'], ['text', 'Note', 'Accumulated project experience', true]],
      note: 'A figure ending in + shows a blue plus. Words instead of a number (e.g. Grant recipient) are set smaller, one per line. {services} and {divisions} count the catalogue; {client_industries} lists the industries with client work in the portfolio (that figure is hidden with fewer than two).' },
    data: [['location', 'Location line', 'Puchong, Selangor, Malaysia'], ...LINK('link', 'Link', ['About the company', '/about'])] },
  'home-industries': { page: 'home', label: 'Home: industries', path: '/#industries', hint: 'The heading above the industry cards. The cards are under Website → Industries.', body: 'Intro', data: [['link_label', 'Button text', 'All industries']] },
  'home-services': { page: 'home', label: 'Home: services', path: '/', hint: 'The heading above the four service categories.', body: 'Intro', data: [['link_label', 'Button text', 'All services']] },
  'home-work': { page: 'home', label: 'Home: client work', path: '/', hint: 'The heading above three portfolio projects.', body: 'Intro', data: [['link_label', 'Button text', 'Full portfolio']] },
  'home-reviews': { page: 'home', label: 'Home: reviews', path: '/#reviews', hint: 'The heading above the reviews. The reviews are under Website → Reviews.', body: 'Intro' },
  'home-products': { page: 'home', label: 'Home: products', path: '/', hint: 'The heading above the products marked Featured (Website → Products): three to a row, six at most, whatever their type. No featured product, no section.', body: 'Intro',
    data: [['link_label', 'Button text', 'All products']] },
  'home-process': { page: 'home', label: 'Home: how we work', path: '/', hint: 'The heading of the dark process section. The steps are under "Process steps". It can have a picture or a looping video behind it; the section stays dark either way.', body: 'Intro',
    image: { label: 'Background picture', ratio: [16, 9], size: [1920, 1080], note: 'Optional. Shown across the whole dark section, under a dark wash that keeps the text readable, so the section stays dark. The section is wide (about 2.5:1 on a laptop) and tall on a phone, so the edges are cropped: use 16:9, 1920 × 1080, and keep what matters in the middle. A dark, quiet picture works best.' }, video: true },
  'home-quote': { page: 'home', label: 'Home: quick quote', path: '/#quote', hint: 'Beside the quick quote form: the heading and what happens after sending it.', body: 'Intro',
    items: STEPS_ITEMS(4, 'Steps'), data: [['aside_text', 'Line under the steps', 'Have a question instead?'], ['aside_link_label', 'Its link text (to the contact form)', 'Send us a message']] },
  'home-faq': { page: 'home', label: 'Home: FAQ', path: '/', hint: 'The heading beside the first five questions. The questions are under Website → FAQ.', body: 'Intro', data: [['link_label', 'Button text', 'All questions']] },
  'nav-menus': { page: 'shared', label: 'Navigation menus', path: '/', hint: 'The menus that open under the top bar on hover (computers only). Their links come from the catalogue: services, industries, featured products, featured projects and the technology groups. Here: the short line and the link text of each.',
    data: [['services_text', 'Services: line', '', 'Under the name, on the left of the Services menu.'], ['services_link', 'Services: link text', 'All services'], ['industries_text', 'Industries: line', '', 'Under the name, on the left of the Industries menu.'], ['industries_link', 'Industries: link text', 'All industries'], ['products_text', 'Products: line', '', 'Under the name, on the left of the Products menu.'], ['products_link', 'Products: link text', 'All products'], ['portfolio_text', 'Portfolio: line', '', 'Under the name, on the left of the Portfolio menu.'], ['portfolio_link', 'Portfolio: link text', 'Full portfolio'], ['technology_text', 'Technology: line', '', 'Under the name, on the left of the Technology menu.'], ['technology_link', 'Technology: link text', 'The full stack'], ['about_text', 'About: line', '', 'Under the name, on the left of the About menu.'], ['about_link', 'About: link text', 'About the company'], ['about_company_title', 'About menu: first column title', 'The company'], ['about_help_title', 'About menu: second column title', 'Help']],
    items: { itemsLabel: 'About menu links', add: 'Add link', max: 12, note: 'The links in the About menu. Group says which column: company or help. A link is a page (/faq) or a place on a page (/about#team).', fields: [['title', 'Link text', 'Our team'], ['href', 'Link', '/about#team'], ['meta', 'Group (company or help)', 'company']] } },
  'process-steps': { page: 'shared', label: 'Process steps', path: '/', hint: 'How we work, in four steps: on the home page and every service page. Only what the Customer FAQ promises.', items: STEPS_ITEMS(4, 'Steps') },
  'process-steps-industry': { page: 'shared', label: 'Process steps, industry pages', path: '/industries', hint: 'The same process in five steps, on every industry page.', items: STEPS_ITEMS(5, 'Steps') },
  'products-hero': { page: 'products', label: 'Products: hero', path: '/products', hint: 'The top of /products. The figures count the products, their types and categories.', body: 'Intro paragraph',
    image: { label: 'Hero picture', hint: 'Landscape, 5:4, 1500 × 1200. Shown whole, with no frame and no cropping, so an illustration with a transparent background (PNG or WebP) sits straight on the page. Until one is added the site shows a marked placeholder.' },
    data: [...LINK('cta', 'Main button', ['Browse all products', '#catalogue']), ...LINK('cta2', 'Second button', ['Ask about a product', '/contact#brief'])] },
  'services-hero': { page: 'services', label: 'Services: hero', path: '/services', hint: 'The top of /services. The counts and lowest price are worked out from the catalogue.', body: 'Intro paragraph',
    image: { label: 'Hero picture', hint: 'Landscape, 5:4, 1500 × 1200. Shown whole, with no frame and no cropping, so an illustration with a transparent background (PNG or WebP) sits straight on the page. Until one is added the site shows a marked placeholder.' },
    data: [...LINK('cta', 'Main button', ['Request a quote', '/contact#brief']), ['whatsapp_label', 'WhatsApp button text', 'Ask on WhatsApp'], ['validity', 'Quotation validity', '30 days', 'Shown with the counts.'], ['validity_label', 'Its label', 'Quotation validity']] },
  'footer-credentials': { page: 'shared', label: 'Footer: credentials', path: '/', hint: 'The logos above the copyright line in the footer of every page: company registration, certificates, partners. Each shows its logo with the name beside it. Add as many as you need; the logos sit on a white panel, so a logo with a transparent background is fine.',
    items: { itemsLabel: 'Credentials', add: 'Add credential', max: 8, fields: [['title', 'Name shown beside the logo', 'Google Digital Marketing & E-commerce Certificate'], ['image', 'Logo'], ['href', 'Link (optional)', 'https://…']].map(([k, l, p], i) => i === 1 ? [k, l, '', false, 'image'] : [k, l, p]) } },
  'portfolio-hero': { page: 'portfolio', label: 'Portfolio: hero', path: '/portfolio', hint: 'The top of /portfolio: the headline, the intro and the picture on the right.', body: 'Intro paragraph', image: { label: 'Hero picture', hint: 'Landscape, 5:4, 1500 × 1200. Shown whole, with no frame and no cropping, so an illustration with a transparent background (PNG or WebP) sits straight on the page. Until one is added the site shows a marked placeholder.' } },
  'technology-hero': { page: 'technology', label: 'Technology: hero', path: '/technology', hint: 'The top of /technology: the headline, the intro and the picture on the right.', body: 'Intro paragraph', image: { label: 'Hero picture', hint: 'Landscape, 5:4, 1500 × 1200. Shown whole, with no frame and no cropping, so an illustration with a transparent background (PNG or WebP) sits straight on the page. Until one is added the site shows a marked placeholder.' } },
  'faq-hero': { page: 'faq', label: 'FAQ: hero', path: '/faq', hint: 'The top of /faq: the headline and the picture on the right.', image: { label: 'Hero picture', hint: 'Landscape, 5:4, 1500 × 1200. Shown whole, with no frame and no cropping, so an illustration with a transparent background (PNG or WebP) sits straight on the page. Until one is added the site shows a marked placeholder.' } },
  'blog-hero': { page: 'blog', label: 'Blog: hero', path: '/blog', hint: 'Only the picture is used on /blog and /ms/blog: the heading there is set per language. The title here is just a label.', image: { label: 'Hero picture', hint: 'Landscape, 5:4, 1500 × 1200. Shown whole, with no frame and no cropping, so an illustration with a transparent background (PNG or WebP) sits straight on the page. Until one is added the site shows a marked placeholder.' } },
  'services-divisions': { page: 'services', label: 'Services: by category', path: '/services#divisions', hint: 'The heading above the four categories.', body: 'Intro' },
  'services-industries': { page: 'services', label: 'Services: by industry', path: '/services', hint: 'The heading beside the industry list.', body: 'Intro' },
  'services-catalogue': { page: 'services', label: 'Services: catalogue', path: '/services#catalogue', hint: 'The heading above the full catalogue ({services} is the number of services) and the pricing note under it.', body: 'Intro',
    data: [['note', 'Pricing note', 'Prices are indicative starting prices…', 'The word FAQ links to /faq.'], ...LINK('cta', 'Button', ['Get a quotation', '/contact#brief'])] },
  'industries-hero': { page: 'industries', label: 'Industries: hero', path: '/industries', hint: 'The top of /industries.', body: 'Intro paragraph',
    image: { label: 'Hero picture', hint: 'Landscape, 5:4, 1500 × 1200. Shown whole, with no frame and no cropping, so an illustration with a transparent background (PNG or WebP) sits straight on the page. Until one is added the site shows a marked placeholder.' },
    data: [...LINK('cta', 'Main button', ['Find your industry', '#directory']), ...LINK('cta2', 'Second button', ['Tell us your problem', '/contact#brief']), ['trust', 'Small line under the buttons', 'Advice first. Your current tools checked first. Scope in writing.']] },
  'industries-trust': { page: 'industries', label: 'Industries: trust strip', path: '/industries', hint: 'Four short lines with a tick, under the hero. The title is only a label for screen readers.',
    items: { itemsLabel: 'Lines', add: 'Add line', max: 4, fields: [['title', 'Line', 'Built around how you work']] } },
  'industries-directory': { page: 'industries', label: 'Industries: directory', path: '/industries', hint: 'The heading above the list of industries.', body: 'Intro' },
  'industries-problems': { page: 'industries', label: 'Industries: start with the problem', path: '/industries', hint: 'For visitors between industries: a problem, what they may need, and the industries that fit. A point with a link shows the link instead of industries.', body: 'Intro',
    items: { itemsLabel: 'Problems', add: 'Add problem', max: 6, fields: [['value', 'Icon (chat, box, cash, users, chart, calendar, globe, file, receipt, folder, clipboard, wallet, bell, award, phone, truck, clock, link, shield, backup, help)', 'box'], ['title', 'The problem', 'Orders, stock or sales do not match'], ['meta', 'Industries that fit: slugs, comma-separated, or all', 'retail, food-beverage, logistics'], ['href', 'Link instead of industries (optional)', '/contact#brief'], ['note', 'Link text', 'Discuss your problem'], ['text', 'What they may need', '', true]] } },
  'shared-combine': { page: 'shared', label: 'Combine solutions or bring your idea', path: '/solutions', hint: 'Shown on /solutions and /industries: solutions can be combined into one system, the client picks only what they need, or brings their own idea.', body: 'Intro',
    items: { itemsLabel: 'Points', add: 'Add point', max: 3, fields: [['title', 'Title', 'Combine solutions'], ['text', 'Text', '', true]] },
    data: [...LINK('cta', 'Main button', ['Tell us what you need', '/contact#brief']), ['whatsapp_label', 'WhatsApp link text', 'Tell us on WhatsApp']] },
  'industries-approach': { page: 'industries', label: 'Industries: how we recommend', path: '/industries', hint: 'Three numbered steps: how a recommendation is made.', body: 'Intro',
    items: { itemsLabel: 'Steps', add: 'Add step', max: 3, fields: [['title', 'Title', 'Find the bottleneck'], ['text', 'Text', '', true]] },
    data: [['aside_text', 'Line under the intro (optional)', ''], ...LINK('aside_link', 'Button', ['Start with a free consultation', '/contact#brief'])] },
  'industries-why': { page: 'industries', label: 'Industries: why Omni Systems', path: '/industries', hint: 'Four reasons in a row.', body: 'Intro (optional)',
    items: { itemsLabel: 'Reasons', add: 'Add reason', max: 4, fields: [['title', 'Title', 'Your workflow comes first'], ['text', 'Text', '', true]] } },
  'industries-work': { page: 'industries', label: 'Industries: client work', path: '/industries', hint: 'The heading above client projects (shown only when an industry lists one).', body: 'Intro', data: [['link_label', 'Button text', 'Full portfolio']] },
  'industries-cta': { page: 'industries', label: 'Industries: closing call to action', path: '/industries', hint: 'The dark section at the end of /industries, also the route for an industry that is not listed.', body: 'Text', data: [...LINK('cta', 'Main button', ['Start a free consultation', '/contact#brief']), ['whatsapp_label', 'WhatsApp button text', 'Tell us on WhatsApp'], ['note', 'Small line under the buttons', 'No obligation to start. Written scope and quotation before work begins.']] },
};
const SECTION_PAGE = { home: 'Home', products: 'Products', services: 'Services', industries: 'Industries', portfolio: 'Portfolio', technology: 'Technology', faq: 'FAQ', blog: 'Blog', shared: 'Every page' };
const sectionOf = slug => WEB_SECTIONS[slug] || { label: slug, page: 'shared', path: '/', hint: '' };
const cleanItems = (fields, items) => {
  const keys = fields.map(([key]) => key);
  return (items || []).map(item => Object.fromEntries(keys.map(key => [key, String(item[key] || '').trim()]).filter(([, v]) => v))).filter(item => Object.keys(item).length);
};
const cleanData = (spec, data) => Object.fromEntries((spec || []).map(([key]) => [key, String(data?.[key] || '').trim()]).filter(([, v]) => v));

const websiteSections = {
  key: 'website-sections', site: 'website', table: 'web_sections', label: 'Page sections', singular: 'section', titleKey: 'title',
  groupHeader: 'Page', priceHeader: 'Items',
  columns: ['slug', 'page', 'eyebrow', 'title', 'body', 'image_url', 'image_alt', 'items', 'tags', 'data', 'featured', 'status', 'sort_order'],
  blank: () => ({ slug: 'home-hero', page: 'home', eyebrow: '', title: '', body: '', image_url: '', image_alt: '', items: [], tags: [], data: {}, featured: false, status: 'draft', sort_order: 0 }),
  fromRow: row => ({ items: Array.isArray(row?.items) ? row.items : [], tags: Array.isArray(row?.tags) ? row.tags : [], data: row?.data && typeof row.data === 'object' ? row.data : {} }),
  validate: form => {
    const errors = {};
    const s = WEB_SECTIONS[form.slug];
    if (!s) errors.slug = 'Pick the part of the site this text is for.';
    if (!form.title.trim()) errors.title = 'Add a title.';
    if (s?.items && !cleanItems(s.items.fields, form.items).length) errors.items = 'Add at least one.';
    if (s?.tags && !form.tags.length) errors.tags = 'Pick at least one technology.';
    return errors;
  },
  toPayload: form => {
    const s = sectionOf(form.slug);
    return {
      slug: form.slug, page: s.page, eyebrow: s.eyebrow ? form.eyebrow.trim() : '', title: form.title.trim(), body: s.body ? form.body.trim() : '',
      image_url: s.image ? nil(form.image_url) : null, image_alt: s.image && form.image_url ? String(form.image_alt || '').trim() : '',
      items: s.items ? cleanItems(s.items.fields, form.items) : [], tags: s.tags ? form.tags : [], data: { ...cleanData(s.data, form.data), ...(s.video && String(form.data?.video || '').trim() ? { video: String(form.data.video).trim() } : {}) },
      featured: false, status: form.status, sort_order: int(form.sort_order) || 0,
    };
  },
  Form: ({ form, set, errors, isNew }) => {
    const s = sectionOf(form.slug);
    const setData = (key, value) => set('data', { ...form.data, [key]: value });
    return <>
      <section className="adm-card">
        <h2>{isNew ? 'Section' : s.label}</h2>
        {isNew && <Field label="Part of the site" error={errors.slug}>
          <select value={form.slug} onChange={event => set('slug', event.target.value)}>
            {Object.entries(SECTION_PAGE).map(([page, pageLabel]) => <optgroup key={page} label={pageLabel}>
              {Object.entries(WEB_SECTIONS).filter(([, x]) => x.page === page).map(([slug, x]) => <option key={slug} value={slug}>{x.label}</option>)}
            </optgroup>)}
          </select>
        </Field>}
        {isNew && <p className="adm-note">One row per part. If this part already has a row, edit that one instead: a second is refused.</p>}
        <p className="adm-note">{s.hint}</p>
        {s.eyebrow && <Field label="Small label" hint="Shown above the title."><input value={form.eyebrow} onChange={event => set('eyebrow', event.target.value)} maxLength={60} /></Field>}
        <Field label="Title" error={errors.title} hint="Sentence case, ending with a full stop."><input value={form.title} onChange={event => set('title', event.target.value)} maxLength={200} aria-invalid={!!errors.title} /></Field>
        {s.body && <Field label={s.body}><textarea rows={4} value={form.body} onChange={event => set('body', event.target.value)} maxLength={2000} /></Field>}
      </section>
      {s.image && <section className="adm-card">
        <h2>{s.image.label}</h2>
        <UploadField label={s.image.label} bucket="covers" value={form.image_url || ''} onChange={value => set('image_url', value)} folder={`website/sections/${form.slug}`} size={s.image.ratio ? { ratio: s.image.ratio, size: s.image.size, min: 900, note: s.image.note } : { ratio: [5, 4], size: [1500, 1200], min: 1000, note: s.image.hint }} />
        {form.image_url && <Field label="Image description" hint="What the picture shows, for screen readers and Google Images."><input value={form.image_alt || ''} onChange={event => set('image_alt', event.target.value)} maxLength={200} /></Field>}
      </section>}
      {s.video && <section className="adm-card">
        <h2>Background video</h2>
        <p className="adm-note">Optional. A short silent loop (MP4 or WebM, up to 50 MB) that plays behind the section instead of the picture; the picture above shows while it loads and for visitors who ask their device for less motion. Shoot or crop it 16:9 (1920 × 1080), 8 to 20 seconds, and keep what matters in the middle: the edges are cropped. It sits under the same dark wash, so the section stays dark.</p>
        <UploadField label="Background video" kind="video" bucket="videos" value={form.data.video || ''} onChange={value => setData('video', value)} folder={`website/sections/${form.slug}`} />
      </section>}
      {s.tags && <section className="adm-card">
        <h2>Technologies</h2>
        {errors.tags && <p className="adm-error" role="alert">{errors.tags}</p>}
        <StackPicker value={form.tags} onChange={value => set('tags', value)} />
      </section>}
      {s.items && <section className="adm-card">
        <h2>{s.items.itemsLabel}</h2>
        {s.items.note && <p className="adm-note">{s.items.note}</p>}
        {errors.items && <p className="adm-error" role="alert">{errors.items}</p>}
        <ItemsField config={s.items} value={form.items} onChange={value => set('items', value)} folder={`website/sections/${form.slug}`} />
      </section>}
      {s.data && <section className="adm-card">
        <h2>Buttons and links</h2>
        <p className="adm-note">Leave a field empty to keep the website's default text (shown greyed out).</p>
        <div className="adm-two">
          {s.data.map(([key, label, placeholder, hint]) => <Field key={key} label={label} hint={hint}>
            <input value={form.data[key] || ''} onChange={event => setData(key, event.target.value)} placeholder={placeholder} />
          </Field>)}
        </div>
      </section>}
    </>;
  },
  Preview: ({ form }) => <div className="adm-preview-card">
    {form.image_url && <div className="adm-preview-media"><SiteImg src={form.image_url} alt="" /></div>}
    <div className="adm-preview-body"><small>{form.eyebrow || sectionOf(form.slug).label}</small><b>{form.title || 'Untitled section'}</b><p>{form.body.split(/\n\s*\n/)[0] || (form.items.length ? `${form.items.length} items` : '')}</p></div>
  </div>,
  row: {
    thumb: row => ({ text: (SECTION_PAGE[sectionOf(row.slug).page] || 'Page').split(' ').map(w => w[0]).join(''), mono: true }),
    sub: row => `${sectionOf(row.slug).label} · ${sectionOf(row.slug).path}`,
    group: row => SECTION_PAGE[sectionOf(row.slug).page] || 'Other',
    price: row => ({ kind: 'soon', label: sectionOf(row.slug).items ? String((row.items || []).length) : sectionOf(row.slug).tags ? String((row.tags || []).length) : '—' }),
  },
  search: row => `${row.title} ${row.slug} ${sectionOf(row.slug).label} ${row.body}`,
  publicPath: row => sectionOf(row.slug).path,
};

// ---- Industries ----------------------------------------------------------------
// The industries we build for (target markets, not a claim of past clients): /industries, a page each at
// /industries/<slug>, the home page cards and the industry filter on /services. Service codes are the catalogue's;
// a code that is not in Website → Services is skipped on the site. Client work is named by portfolio slug.
const SECTORS = [['healthcare', 'Clinic or healthcare'], ['dental', 'Dental practice'], ['food', 'Restaurant, cafe or food business'], ['retail', 'Retail, wholesale or distribution'], ['logistics', 'Logistics or field services'], ['wellness', 'Salon, spa or wellness'], ['education', 'School, tuition centre or training'], ['professional', 'Professional or corporate firm'], ['local-business', 'Small or local business'], ['other', 'Something else']];
const REQUIREMENTS = { itemsLabel: 'Common problems', add: 'Add problem', max: 12, fields: [['need', 'The problem, in the customer’s words', 'Bookings arrive by message and clash'], ['icon', 'Icon (chat, box, cash, users, chart, calendar, globe, file, receipt, folder, clipboard, wallet, bell, award, phone, truck, clock, link, shield, backup, help)', 'chat'], ['codes', 'Service codes', 'COM-10, ENT-02'], ['today', 'What happens to them', '', true], ['solution', 'How we solve it', '', true]] };
const INDUSTRY_SERVICES = { itemsLabel: 'Solutions', add: 'Add solution', max: 16, fields: [['code', 'Catalogue code', 'COM-06'], ['name', 'Name on the page (needed when the code has no public page)', 'Order Management'], ['support', 'Supporting? (type yes, else leave empty)', ''], ['tag', 'Small line under the name (optional)', 'Assessed separately'], ['use', 'Which problem it solves here', 'When bookings clash: customers book free times, with reminders.', true], ['useful', 'Useful for', 'Orders from several channels, packing slips and returns.', true]] };
const yes = value => value === true || /^(y|yes|true|1)$/i.test(String(value || '').trim());
const QUESTIONS = { itemsLabel: 'Questions', add: 'Add question', max: 8, fields: [['q', 'Question', 'Can it work with our clinic system?'], ['a', 'Answer', '', true]] };
// Three recommended plans (owner, 2026-12-24, decision D06-R). The tier is the position: 1 Foundation, 2 Growth, 3 Operations.
const PLANS = { itemsLabel: 'Plans (1 Foundation, 2 Growth, 3 Operations)', add: 'Add plan', max: 3, fields: [
  ['name', 'Plan name', 'Retail Foundation'],
  ['fit', 'For: who the plan suits (one short line under the name)', 'For one shop, or a seller just starting out.'],
  ['from', 'From price in RM (numbers only; empty = "Assessed after consultation")', '17000'],
  ['promise', 'Description: one short sentence, what the plan joins into one system', 'Counter sales, products and stock in one system you can trust.', 2],
  ['included', 'Included: one per line. A catalogue code (COM-09) shows the solution name; a code may add a note, e.g. SPE-01 (assessed separately); anything else shows as text', 'COM-09\nENT-08\nBasic sales and stock reports', 8],
  ['not_included', 'Not included by default: one per line, three or four', '', 4],
  ['provides', 'Full scope (what we provide): one per line', '', 10],
  ['upgrade', 'Next step: when to move to the next plan (empty for plan 3)', '', 2],
] };
const PLAN_LISTS = ['included', 'not_included', 'provides'];
const lines = text => String(text || '').split(/\r?\n/).map(t => t.replace(/^[-•]\s*/, '').trim()).filter(Boolean);
const planPrice = text => { const n = Number(String(text ?? '').replace(/[^\d.]/g, '')); return String(text ?? '').trim() && n > 0 ? Math.round(n) : null; };
const splitCodes = text => String(text || '').toUpperCase().split(/[\s,;]+/).map(c => c.trim()).filter(Boolean);

const websiteIndustries = {
  key: 'website-industries', site: 'website', table: 'web_industries', label: 'Industries', singular: 'industry', titleKey: 'name',
  groupHeader: 'Sector', priceHeader: 'Services',
  columns: ['slug', 'name', 'headline', 'audience', 'summary', 'sector', 'caution', 'requirements', 'services', 'starting_points', 'questions', 'projects', 'page', 'plans', 'photo_url', 'photo_alt', 'featured', 'status', 'sort_order'],
  blank: () => ({ slug: '', name: '', headline: '', audience: '', summary: '', sector: 'other', caution: '', requirements: [], services: [], starting_points: [], questions: [], projects: [], page: null, plans: [], hadPlans: false, pageText: '', photo_url: '', photo_alt: '', featured: false, status: 'draft', sort_order: 0 }),
  loadContext: async () => {
    const [services, projects] = await Promise.all([supabase.from('web_services').select('code, name').order('code'), supabase.from('web_projects').select('slug, name, kind').order('name')]);
    return { services: services.data || [], projects: projects.data || [] };
  },
  fromRow: row => ({
    requirements: (Array.isArray(row?.requirements) ? row.requirements : []).map(r => ({ ...r, codes: Array.isArray(r.codes) ? r.codes.join(', ') : r.codes || '' })),
    services: (Array.isArray(row?.services) ? row.services : []).map(s => ({ ...s, support: s.support ? 'yes' : '' })), questions: Array.isArray(row?.questions) ? row.questions : [],
    starting_points: Array.isArray(row?.starting_points) ? row.starting_points : [], projects: Array.isArray(row?.projects) ? row.projects : [],
    pageText: row?.page ? JSON.stringify(row.page, null, 2) : '',
    plans: (Array.isArray(row?.plans) ? row.plans : []).map(p => ({ ...p, from: p.from ? String(p.from) : '', ...Object.fromEntries(PLAN_LISTS.map(k => [k, (Array.isArray(p[k]) ? p[k] : []).join('\n')])) })),
    hadPlans: Array.isArray(row?.plans) && row.plans.length > 0,
  }),
  validate: form => {
    const errors = commonChecks(form, 'name');
    if (form.pageText?.trim()) { try { const page = JSON.parse(form.pageText); if (!page?.hero?.title) errors.pageText = 'The page copy needs a hero title.'; } catch { errors.pageText = 'This is not valid JSON. Check for a missing comma or quote.'; } }
    if (!form.headline.trim()) errors.headline = 'Add the bold line: what we build for them.';
    if (!form.summary.trim()) errors.summary = 'Add a short summary.';
    if (!cleanItems(INDUSTRY_SERVICES.fields, form.services).some(s => s.code)) errors.services = 'Add at least one service code.';
    const plans = cleanItems(PLANS.fields, form.plans);
    if (plans.some(p => !p.name)) errors.plans = 'Every plan needs a name.';
    else if (plans.some(p => p.from && planPrice(p.from) === null)) errors.plans = 'A price is numbers only, such as 17000. Leave it empty for "Assessed after consultation".';
    else if (plans.some(p => !lines(p.included).length)) errors.plans = 'Every plan needs at least one included solution.';
    return errors;
  },
  toPayload: form => ({
    ...commonPayload(form, 'name'), headline: form.headline.trim(), audience: form.audience.trim(), summary: form.summary.trim(), sector: form.sector || 'other', caution: form.caution.trim(),
    requirements: cleanItems(REQUIREMENTS.fields, form.requirements).filter(r => r.need).map(r => ({ need: r.need, ...(r.icon ? { icon: String(r.icon).trim().toLowerCase() } : {}), today: r.today || '', solution: r.solution || '', codes: splitCodes(r.codes) })),
    services: cleanItems(INDUSTRY_SERVICES.fields, form.services).filter(s => s.code).map(s => ({ code: s.code.toUpperCase(), ...(s.name ? { name: s.name } : {}), use: s.use || '', ...(s.useful ? { useful: s.useful } : {}), ...(yes(s.support) ? { support: true } : {}), ...(s.tag ? { tag: s.tag } : {}) })),
    // Sent only when there is page copy to save or clear, so a database without the page column still saves.
    ...(form.pageText?.trim() ? { page: JSON.parse(form.pageText) } : form.page ? { page: null } : {}),
    // Sent only when there are plans to save or clear, so a database without the plans column still saves.
    ...(cleanItems(PLANS.fields, form.plans).length || form.hadPlans ? {
      plans: cleanItems(PLANS.fields, form.plans).filter(p => p.name).map(p => ({
        name: p.name, from: planPrice(p.from), ...(p.fit ? { fit: p.fit } : {}), best_for: '', promise: p.promise || '',
        included: lines(p.included), not_included: lines(p.not_included), provides: lines(p.provides),
        ...(p.upgrade ? { upgrade: p.upgrade } : {}),
      })),
    } : {}),
    starting_points: form.starting_points.map(t => t.trim()).filter(Boolean),
    questions: cleanItems(QUESTIONS.fields, form.questions).filter(q => q.q && q.a),
    projects: form.projects, photo_url: nil(form.photo_url), photo_alt: form.photo_url ? String(form.photo_alt || '').trim() : '',
  }),
  Form: ({ form, set, errors, ctx, setTitle, setSlug }) => {
    const known = new Set((ctx.services || []).map(s => s.code));
    // A solution with no public page is fine if it has its own name; only a nameless one would be skipped.
    const used = cleanItems(INDUSTRY_SERVICES.fields, form.services).filter(s => !s.name).map(s => s.code?.toUpperCase()).filter(Boolean);
    const unknown = known.size ? [...new Set(used.filter(c => !known.has(c)))] : [];
    const clientWork = (ctx.projects || []).filter(p => p.kind === 'client');
    const toggleProject = slug => set('projects', form.projects.includes(slug) ? form.projects.filter(s => s !== slug) : [...form.projects, slug]);
    return <>
      <section className="adm-card">
        <h2>Industry</h2>
        <p className="adm-note">A market we build for. Say what businesses here need, not that we have served them: client work goes under "Client work" below, and only real portfolio projects.</p>
        <TitleSlug label="Name" placeholder="e.g. Healthcare" titleKey="name" prefix="/industries/" {...{ form, errors, setTitle, setSlug }} />
        <div className="adm-two">
          <Field label="Bold line" error={errors.headline} hint="On the home card: what we build."><input value={form.headline} onChange={event => set('headline', event.target.value)} placeholder="Clinic websites and booking systems" maxLength={120} aria-invalid={!!errors.headline} /></Field>
          <Field label="Who it is for" hint="Starts with “for”."><input value={form.audience} onChange={event => set('audience', event.target.value)} placeholder="for clinics and polyclinics" maxLength={120} /></Field>
        </div>
        <Field label="Summary" error={errors.summary} hint={`${form.summary.length}/800`}><textarea rows={4} value={form.summary} onChange={event => set('summary', event.target.value)} maxLength={800} aria-invalid={!!errors.summary} /></Field>
        <Field label="Contact form sector" hint="Preselected on the contact form when a visitor comes from this page.">
          <select value={form.sector} onChange={event => set('sector', event.target.value)}>{SECTORS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        </Field>
        <Field label="Worth knowing (optional)" hint="An honest limit worth saying before anyone asks."><textarea rows={3} value={form.caution} onChange={event => set('caution', event.target.value)} maxLength={800} /></Field>
      </section>
      <section className="adm-card">
        <h2>Photo</h2>
        <UploadField label="Photo" bucket="covers" value={form.photo_url || ''} onChange={value => set('photo_url', value)} folder={`website/industries/${form.slug}`} size={{ ratio: [3, 2], size: [1500, 1000], min: 900, note: 'A cut-out with a transparent background (PNG or WebP), such as a device mockup, 3:2, 1500 × 1000. It is shown with no frame: on the home card it is wider than the card and bleeds off its sides and bottom, so keep what matters near the middle. A normal photo works but shows as a plain rectangle.' }} />
        {form.photo_url && <Field label="Image description"><input value={form.photo_alt || ''} onChange={event => set('photo_alt', event.target.value)} maxLength={200} /></Field>}
      </section>
      <section className="adm-card">
        <h2>Services</h2>
        <p className="adm-note">This industry’s own solutions, by Service Catalogue v2.0 code. A code with a page in Website → Services links to it; any other code needs a name. Main solutions first, then the supporting ones. The first three are on the home page card. No price is shown here; prices are set per plan, under Plans.</p>
        {errors.services && <p className="adm-error" role="alert">{errors.services}</p>}
        {unknown.length > 0 && <p className="adm-error" role="alert">No public page and no name, so skipped on the site: {unknown.join(', ')}.</p>}
        <ItemsField config={INDUSTRY_SERVICES} value={form.services} onChange={value => set('services', value)} />
      </section>
      <section className="adm-card">
        <h2>Requirements</h2>
        <p className="adm-note">Common needs, what usually happens today and how it can be addressed. Service codes separated by commas.</p>
        <ItemsField config={REQUIREMENTS} value={form.requirements} onChange={value => set('requirements', value)} />
      </section>
      <section className="adm-card">
        <h2>Plans</h2>
        <p className="adm-note">Three recommended starting plans, shown on the industry page with their price, and on each included solution's page. The price is the starting price for the baseline scope; the page adds the baseline, what is quoted separately and the price disclaimer. Plan 2 is marked "Most suitable for growing businesses". Leave empty to use the plans built into the website.</p>
        {errors.plans && <p className="adm-error" role="alert">{errors.plans}</p>}
        <ItemsField config={PLANS} value={form.plans} onChange={value => set('plans', value)} />
      </section>
      <section className="adm-card">
        <h2>Where a project could start</h2>
        <LinesField label="Starting points" value={form.starting_points} onChange={value => set('starting_points', value)} placeholder="A booking page for one branch" hint="One per line. Examples, not completed work." />
      </section>
      <section className="adm-card">
        <h2>Questions</h2>
        <p className="adm-note">Questions this industry asks. Three general ones from Website → FAQ are added on the page.</p>
        <ItemsField config={QUESTIONS} value={form.questions} onChange={value => set('questions', value)} />
      </section>
      <section className="adm-card">
        <h2>Full page copy (optional)</h2>
        <p className="adm-note">The longer industry page: hero, problem, approach, honest note, scope, why us, process and closing call to action. Edit the text inside the quotes only. Leave empty to keep the shorter page.</p>
        <Field label="Page copy (JSON)" error={errors.pageText}><textarea rows={14} spellCheck={false} style={{ fontFamily: 'ui-monospace, monospace', fontSize: 13 }} value={form.pageText || ''} onChange={event => set('pageText', event.target.value)} aria-invalid={!!errors.pageText} /></Field>
      </section>
      <section className="adm-card">
        <h2>Client work</h2>
        <p className="adm-note">Client projects in this industry, from Website → Portfolio. Leave empty when there are none: the page then shows possible solutions instead.</p>
        <div className="adm-stack-picked">
          {clientWork.map(p => <button type="button" key={p.slug} className={form.projects.includes(p.slug) ? 'adm-stack-chip is-on' : 'adm-stack-chip'} aria-pressed={form.projects.includes(p.slug)} onClick={() => toggleProject(p.slug)}>{p.name}</button>)}
          {!clientWork.length && <small className="adm-hint">No client projects in the portfolio yet.</small>}
        </div>
      </section>
    </>;
  },
  Preview: ({ form }) => <div className="adm-preview-card">
    {form.photo_url && <div className="adm-preview-media"><SiteImg src={form.photo_url} alt="" /></div>}
    <div className="adm-preview-body"><small>{form.name || 'Industry'}</small><b>{form.headline || 'What we build'}</b><p>{form.audience || form.summary}</p></div>
  </div>,
  row: {
    thumb: row => (row.photo_url ? { img: row.photo_url } : { text: (row.name || '?').slice(0, 2).toUpperCase(), mono: true }),
    sub: row => `${row.headline} ${row.audience}`.trim(),
    group: row => (SECTORS.find(([v]) => v === row.sector) || [null, 'Other'])[1],
    price: row => ({ kind: 'soon', label: String((row.services || []).length) }),
  },
  search: row => `${row.name} ${row.headline} ${row.audience} ${row.summary}`,
  publicPath: row => `/industries/${row.slug}`,
};

// ---- FAQ -----------------------------------------------------------------------
// /faq, the first five on the home page, and three on every industry page. Plain text: the same words are sent to
// Google as FAQ markup. Only what the Customer FAQ and the terms already say: an answer is a promise.
const websiteFaq = {
  key: 'website-faq', site: 'website', table: 'web_faq', label: 'FAQ', singular: 'question', titleKey: 'question',
  groupHeader: 'Source', priceHeader: '',
  columns: ['slug', 'question', 'answer', 'source', 'featured', 'status', 'sort_order'],
  blank: () => ({ slug: '', question: '', answer: '', source: '', featured: false, status: 'draft', sort_order: 0 }),
  validate: form => {
    const errors = commonChecks(form, 'question');
    if (!form.answer.trim()) errors.answer = 'Add the answer.';
    return errors;
  },
  toPayload: form => ({ ...commonPayload(form, 'question'), answer: form.answer.trim(), source: form.source.trim() }),
  Form: ({ form, set, errors, setTitle, setSlug }) => <section className="adm-card">
    <h2>Question</h2>
    <p className="adm-note">The order here is the order on the site; the first five are on the home page. Plain text only. Never promise what the Customer FAQ or the terms do not.</p>
    <TitleSlug label="Question" placeholder="e.g. How long does a website take?" titleKey="question" prefix="/faq · " {...{ form, errors, setTitle, setSlug }} />
    <Field label="Answer" error={errors.answer} hint={`${form.answer.length}/3000`}><textarea rows={7} value={form.answer} onChange={event => set('answer', event.target.value)} maxLength={3000} aria-invalid={!!errors.answer} /></Field>
    <Field label="Source (not shown)" hint="Where the fact comes from, e.g. Customer FAQ 4.1, so it can be checked."><input value={form.source} onChange={event => set('source', event.target.value)} maxLength={200} /></Field>
  </section>,
  Preview: ({ form }) => <div className="adm-preview-card"><div className="adm-preview-body"><small>FAQ</small><b>{form.question || 'Question'}</b><p>{form.answer || 'The answer appears here.'}</p></div></div>,
  row: {
    thumb: () => ({ text: '?', mono: true }),
    sub: row => row.answer.slice(0, 90),
    group: row => (row.source.match(/^[A-Za-z][A-Za-z ]*?(?=\s*\d|;|$)/)?.[0] || 'Other').trim(),
    price: () => ({ kind: 'soon', label: '' }),
  },
  search: row => `${row.question} ${row.answer} ${row.source}`,
  publicPath: () => '/faq',
};

// ---- Site settings -------------------------------------------------------------
// One row: the contact details in the header, footer, contact page and markup, the WhatsApp openers and the
// social profiles. The phone is the public business number only, never a personal one.
const SITE_SOCIALS = ['LinkedIn', 'Instagram', 'TikTok', 'YouTube', 'Facebook', 'Threads'];
const SOCIAL_ITEMS = { itemsLabel: 'Profiles', add: 'Add profile', max: 6, fields: [['platform', 'Platform', 'LinkedIn'], ['handle', 'Handle', '@omnisystemsmy'], ['url', 'Link', 'https://…']] };
const websiteSettings = {
  key: 'website-settings', site: 'website', table: 'web_settings', label: 'Site settings', singular: 'settings', titleKey: 'legal_name',
  groupHeader: 'Settings', priceHeader: '',
  columns: ['slug', 'legal_name', 'registration_no', 'email', 'phone', 'phone_display', 'phone_intl', 'address', 'location', 'whatsapp_message', 'whatsapp_services_message', 'socials', 'featured', 'status', 'sort_order'],
  blank: () => ({ slug: 'site', legal_name: '', registration_no: '', email: '', phone: '', phone_display: '', phone_intl: '', address: '', location: '', whatsapp_message: '', whatsapp_services_message: '', socials: [], featured: false, status: 'published', sort_order: 0 }),
  fromRow: row => ({ slug: 'site', socials: Array.isArray(row?.socials) ? row.socials : [] }),
  validate: form => {
    const errors = {};
    if (!form.legal_name.trim()) errors.legal_name = 'Add the registered name.';
    if (form.email.trim() && !EMAIL_RE.test(form.email.trim())) errors.email = 'Check the email address.';
    if (form.phone_intl.trim() && !/^60\d{8,10}$/.test(form.phone_intl.replace(/\D/g, ''))) errors.phone_intl = 'Digits only, starting with 60, e.g. 60107945662.';
    if (cleanItems(SOCIAL_ITEMS.fields, form.socials).some(s => !SITE_SOCIALS.includes(s.platform) || !isHttpUrl(s.url || ''))) errors.socials = `Platform must be one of ${SITE_SOCIALS.join(', ')}, and every link must start with https://`;
    return errors;
  },
  toPayload: form => ({
    slug: 'site', legal_name: form.legal_name.trim(), registration_no: form.registration_no.trim(), email: form.email.trim(), phone: form.phone.trim(), phone_display: form.phone_display.trim(),
    phone_intl: form.phone_intl.replace(/\D/g, ''), address: form.address.trim(), location: form.location.trim(), whatsapp_message: form.whatsapp_message.trim(), whatsapp_services_message: form.whatsapp_services_message.trim(),
    socials: cleanItems(SOCIAL_ITEMS.fields, form.socials).filter(s => s.platform && s.url), featured: false, status: form.status, sort_order: 0,
  }),
  Form: ({ form, set, errors }) => <>
    <section className="adm-card">
      <h2>Business</h2>
      <p className="adm-note">Shown in the footer, on the contact page and in the markup Google reads. Empty fields keep the website's current value. There is only one settings row: edit it, do not add another.</p>
      <div className="adm-two">
        <Field label="Registered name" error={errors.legal_name}><input value={form.legal_name} onChange={event => set('legal_name', event.target.value)} placeholder="Omni Systems Technology" aria-invalid={!!errors.legal_name} /></Field>
        <Field label="SSM registration number"><input value={form.registration_no} onChange={event => set('registration_no', event.target.value)} placeholder="202603172822 (MA0349064-H)" /></Field>
      </div>
      <Field label="Address"><input value={form.address} onChange={event => set('address', event.target.value)} /></Field>
      <Field label="Country line" hint="e.g. Malaysia"><input value={form.location} onChange={event => set('location', event.target.value)} /></Field>
    </section>
    <section className="adm-card">
      <h2>Contact</h2>
      <p className="adm-note">The public business number only. Never a personal number.</p>
      <Field label="Email" error={errors.email}><input type="email" value={form.email} onChange={event => set('email', event.target.value)} /></Field>
      <div className="adm-two">
        <Field label="Phone, local" hint="e.g. 010-794 5662"><input value={form.phone} onChange={event => set('phone', event.target.value)} /></Field>
        <Field label="Phone, as shown" hint="e.g. +60 10-794 5662"><input value={form.phone_display} onChange={event => set('phone_display', event.target.value)} /></Field>
      </div>
      <Field label="Phone for WhatsApp and calls" error={errors.phone_intl} hint="Digits only, with 60 in front: 60107945662."><input value={form.phone_intl} onChange={event => set('phone_intl', event.target.value)} inputMode="numeric" aria-invalid={!!errors.phone_intl} /></Field>
      <Field label="WhatsApp opener" hint="The message a WhatsApp button starts with."><textarea rows={2} value={form.whatsapp_message} onChange={event => set('whatsapp_message', event.target.value)} /></Field>
      <Field label="WhatsApp opener, service pages"><textarea rows={2} value={form.whatsapp_services_message} onChange={event => set('whatsapp_services_message', event.target.value)} /></Field>
    </section>
    <section className="adm-card">
      <h2>Social profiles</h2>
      <p className="adm-note">Footer, contact page and Google's markup. Platforms with an icon: {SITE_SOCIALS.join(', ')}.</p>
      {errors.socials && <p className="adm-error" role="alert">{errors.socials}</p>}
      <ItemsField config={SOCIAL_ITEMS} value={form.socials} onChange={value => set('socials', value)} />
    </section>
  </>,
  Preview: ({ form }) => <div className="adm-preview-card"><div className="adm-preview-body"><small>{form.registration_no || 'Registration'}</small><b>{form.legal_name || 'Business name'}</b><p>{[form.phone_display, form.email, form.address].filter(Boolean).join(' · ')}</p></div></div>,
  row: {
    thumb: () => ({ text: 'Site', mono: true }),
    sub: row => [row.phone_display, row.email].filter(Boolean).join(' · '),
    group: () => 'Settings',
    price: () => ({ kind: 'soon', label: '' }),
  },
  search: row => `${row.legal_name} ${row.email} ${row.phone_display} ${row.address}`,
  publicPath: () => '/contact',
};


// ---- Ads (campaigns) -------------------------------------------------------------
// The pop-up and the thin bar above the header on omnisystems.my (table web_ads). Several can be live at once: the
// site rotates through them in the order here. Optional start and end dates let a campaign switch itself on and off.
const AD_PLACEMENTS = [['both', 'Pop-up and bar'], ['popup', 'Pop-up only'], ['bar', 'Bar only']];
const AD_IMAGE = { ratio: [16, 9], size: [1200, 675], min: 800, note: 'Shown at the top of the pop-up, 16:9, 1200 × 675. Not shown in the bar. Optional.' };
const todayMY = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
const adState = row => {
  const today = todayMY();
  if (row.status !== 'published') return 'Draft';
  if (row.starts_on && row.starts_on > today) return 'Scheduled';
  if (row.ends_on && row.ends_on < today) return 'Ended';
  return 'Running';
};
const isAdLink = href => /^(\/|#)/.test(href) || isHttpUrl(href);
const websiteAds = {
  key: 'website-ads', site: 'website', table: 'web_ads', label: 'Ads', singular: 'ad', titleKey: 'title',
  groupHeader: 'State', priceHeader: 'Dates',
  columns: ['slug', 'title', 'body', 'bar_text', 'image_url', 'image_alt', 'cta_label', 'cta_href', 'placement', 'starts_on', 'ends_on', 'featured', 'status', 'sort_order'],
  blank: () => ({ slug: '', title: '', body: '', bar_text: '', image_url: '', image_alt: '', cta_label: 'Learn more', cta_href: '', placement: 'both', starts_on: '', ends_on: '', featured: false, status: 'draft', sort_order: 0 }),
  fromRow: row => ({ placement: row?.placement || 'both', starts_on: row?.starts_on || '', ends_on: row?.ends_on || '', cta_label: row?.cta_label || 'Learn more' }),
  validate: form => {
    const errors = commonChecks(form, 'title');
    if (!form.cta_label.trim()) errors.cta_label = 'Add the button text.';
    if (!form.cta_href.trim()) errors.cta_href = 'Add where the ad leads.';
    else if (!isAdLink(form.cta_href.trim())) errors.cta_href = 'A page on the site (/services, /contact#brief) or a full link starting with https://';
    if (form.starts_on && form.ends_on && form.starts_on > form.ends_on) errors.ends_on = 'The end date is before the start date.';
    return errors;
  },
  toPayload: form => ({
    ...commonPayload(form, 'title'), body: form.body.trim(), bar_text: form.bar_text.trim(), image_url: nil(form.image_url), image_alt: form.image_url ? String(form.image_alt || '').trim() : '',
    cta_label: form.cta_label.trim(), cta_href: form.cta_href.trim(), placement: form.placement, starts_on: nil(form.starts_on), ends_on: nil(form.ends_on),
  }),
  Form: ({ form, set, errors, setTitle, setSlug }) => <>
    <section className="adm-card">
      <h2>Campaign</h2>
      <p className="adm-note">A promotion, an event or an offer. It shows in a pop-up a few seconds after a visitor arrives (once a day per visitor), in the thin bar above the menu, or both. Several live ads take turns, in the order of this list. Set it to Live to show it.</p>
      <TitleSlug label="Title" placeholder="e.g. Free website for local businesses" titleKey="title" prefix="Ad · " {...{ form, errors, setTitle, setSlug }} />
      <Field label="Description" hint={`Shown in the pop-up, under the title. ${form.body.length}/400`}><textarea rows={4} value={form.body} onChange={event => set('body', event.target.value)} maxLength={400} placeholder="One or two sentences: what it is, who it is for, until when." /></Field>
      <Field label="Bar line (optional)" hint={`In the bar, after the title, on computers. Keep it short. ${form.bar_text.length}/140`}><input value={form.bar_text} onChange={event => set('bar_text', event.target.value)} maxLength={140} placeholder="e.g. Only until 31 January." /></Field>
    </section>
    <section className="adm-card">
      <h2>Button and link</h2>
      <div className="adm-two">
        <Field label="Button text" error={errors.cta_label}><input value={form.cta_label} onChange={event => set('cta_label', event.target.value)} maxLength={40} placeholder="Learn more" aria-invalid={!!errors.cta_label} /></Field>
        <Field label="Link" error={errors.cta_href} hint="A page on the site (/services, /contact#brief) or a full https:// link, which opens in a new tab."><input value={form.cta_href} onChange={event => set('cta_href', event.target.value)} placeholder="/contact#brief" aria-invalid={!!errors.cta_href} spellCheck={false} /></Field>
      </div>
      <p className="adm-note">The whole bar line, the picture and the button all lead here.</p>
    </section>
    <section className="adm-card">
      <h2>Where and when</h2>
      <Segmented label="Show in" value={form.placement} onChange={value => set('placement', value)} options={AD_PLACEMENTS} />
      <div className="adm-two">
        <Field label="Start date (optional)" hint="Empty: from the moment it is live."><input type="date" value={form.starts_on || ''} onChange={event => set('starts_on', event.target.value)} /></Field>
        <Field label="End date (optional)" error={errors.ends_on} hint="Empty: until you set it back to draft. Shown up to and including this day."><input type="date" value={form.ends_on || ''} onChange={event => set('ends_on', event.target.value)} aria-invalid={!!errors.ends_on} /></Field>
      </div>
    </section>
    <section className="adm-card">
      <h2>Picture</h2>
      <UploadField label="Pop-up picture (optional)" bucket="covers" value={form.image_url || ''} onChange={value => set('image_url', value)} folder={`website/ads/${form.slug || 'new'}`} size={AD_IMAGE} />
      {form.image_url && <Field label="Image description" hint="What the picture shows, for screen readers."><input value={form.image_alt || ''} onChange={event => set('image_alt', event.target.value)} maxLength={200} /></Field>}
    </section>
  </>,
  Preview: ({ form }) => <div className="adm-preview-card">
    <div className="adm-preview-media" style={{ aspectRatio: '16 / 9' }}>{form.image_url ? <SiteImg src={form.image_url} alt="" /> : <b>AD</b>}<i>{(AD_PLACEMENTS.find(([v]) => v === form.placement) || AD_PLACEMENTS[0])[1]}</i></div>
    <div className="adm-preview-body"><b>{form.title || 'Title'}</b><p>{form.body || 'The description appears here.'}</p></div>
    <div className="adm-preview-foot"><span className="adm-preview-btn">{form.cta_label || 'Learn more'} →</span></div>
  </div>,
  row: {
    thumb: row => (row.image_url ? { img: row.image_url } : { text: 'Ad', mono: true }),
    sub: row => `${(AD_PLACEMENTS.find(([v]) => v === row.placement) || AD_PLACEMENTS[0])[1]} · ${row.cta_href}`,
    group: row => adState(row),
    price: row => ({ kind: 'soon', label: row.starts_on || row.ends_on ? `${row.starts_on || '…'} to ${row.ends_on || '…'}` : 'No dates' }),
  },
  search: row => `${row.title} ${row.body} ${row.bar_text} ${row.cta_href}`,
  publicPath: () => '/',
};

export const GROUPS = [
  { key: 'website', label: 'Website', entities: ['website-sections', 'website-services', 'website-categories', 'website-industries', 'website-products', 'website-portfolio', 'website-about', 'website-team', 'website-testimonials', 'website-faq', 'website-ads', 'website-settings'] },
];

export const ENTITIES = {
  'website-services': websiteServices, 'website-categories': websiteCategories, 'website-products': websiteProducts,
  'website-portfolio': websitePortfolio, 'website-about': websiteAbout, 'website-team': websiteTeam, 'website-testimonials': websiteTestimonials,
  'website-sections': websiteSections, 'website-industries': websiteIndustries, 'website-faq': websiteFaq, 'website-ads': websiteAds, 'website-settings': websiteSettings };

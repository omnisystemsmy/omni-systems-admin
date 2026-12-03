// What the admin can manage. Hub: resources, courses, apps, services. Portfolio: projects, skills, updates.
// Each entity says which columns it has, how its form looks, how it is validated and how a row is listed.
import React from 'react';
import { supabase } from '../lib/supabase';
import { productFromRow, courseFromRow } from '../lib/mappers';
import { formatPrice, getPricing } from '../ui/shared';
import { SiteImg } from '../lib/sites';
import { Field, Segmented, Switch, TagInput, LinesField, UploadField, CreatableSelect, isHttpUrl, slugify, toast } from './controls';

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
// Resources and courses: priced items
// ---------------------------------------------------------------------------
const AVAILABILITY_LABEL = { free: 'Free download', paid: 'Paid', soon: 'Coming soon' };
const availabilityOf = row => (Number(row.price) > 0 ? 'paid' : row.file_url ? 'free' : 'soon');

function pricedPayload(form, hasFile) {
  const out = { price: null, buy_url: null, currency: 'MYR' };
  if (hasFile) Object.assign(out, { file_url: null, file_type: null, download_name: null });
  // Availability decides which money and file fields survive, so a paid item never keeps a public file.
  if (form._availability === 'paid') Object.assign(out, { price: Number(form.price), buy_url: nil(form.buy_url) });
  if (form._availability === 'free' && hasFile) Object.assign(out, { file_url: nil(form.file_url), file_type: nil(form.file_type), download_name: nil(form.download_name) });
  return out;
}

function pricedChecks(form) {
  const errors = {};
  if (form._availability === 'paid' && !(Number(form.price) > 0)) errors.price = 'Enter a price above 0.';
  if (form._availability === 'paid' && form.buy_url?.trim() && !isHttpUrl(form.buy_url)) errors.buy_url = 'Start the link with https://';
  if (form._availability === 'free' && !form.file_url) errors.file_url = 'Upload the file people will download.';
  return errors;
}

function PriceCard({ form, set, setForm, errors, options, withFile }) {
  return <section className="adm-card">
    <h2>Price & access</h2>
    <Segmented label="Availability" value={form._availability} onChange={value => set('_availability', value)} options={options.map(v => [v, AVAILABILITY_LABEL[v]])} />
    {form._availability === 'paid' && <div className="adm-two">
      <Field label="Price (RM)" error={errors.price}><div className="adm-input-wrap adm-prefix"><b>RM</b><input type="number" inputMode="decimal" min="0" step="0.01" value={form.price ?? ''} onChange={event => set('price', event.target.value)} placeholder="29.90" aria-invalid={!!errors.price} /></div></Field>
      <Field label="Checkout link" error={errors.buy_url} hint="Payhip, Gumroad, ToyyibPay… Empty = WhatsApp."><input type="url" value={form.buy_url || ''} onChange={event => set('buy_url', event.target.value)} placeholder="https://" aria-invalid={!!errors.buy_url} /></Field>
    </div>}
    {form._availability === 'paid' && withFile && <p className="adm-note">Keep the paid file on your checkout platform. It is never uploaded here, so nobody can download it for free.</p>}
    {form._availability === 'free' && withFile && <>
      <UploadField label="Download file" bucket="downloads" kind="file" value={form.file_url} folder={form.slug} error={errors.file_url}
        onChange={value => set('file_url', value)}
        onFile={file => setForm(f => ({ ...f, file_type: file.type === 'application/pdf' ? 'pdf' : file.type.split('/')[1], download_name: file.name }))} />
      <Field label="Pages" hint="Optional, shown on cheat sheets."><input type="number" min="1" value={form.pages ?? ''} onChange={event => set('pages', event.target.value)} /></Field>
    </>}
    {form._availability === 'soon' && <p className="adm-note">Shown as “Coming soon” with a Notify me button.</p>}
  </section>;
}

function ProductPreview({ form, kind, label }) {
  const pricing = { paid: { kind: 'paid', label: formatPrice(Number(form.price) || 0) }, free: { kind: 'free', label: 'Free' }, soon: { kind: 'soon', label: 'Coming soon' } }[form._availability];
  return <div className="adm-preview-card">
    <div className="adm-preview-media">{form.cover_url ? <SiteImg src={form.cover_url} alt="" /> : <span>{form.mark || (form.title || 'New').slice(0, 2).toUpperCase()}</span>}<i>{label}</i></div>
    <div className="adm-preview-body"><b>{form.title || 'Untitled'}</b><p>{form.description || 'Description appears here.'}</p></div>
    <div className="adm-preview-foot"><span className={`adm-price is-${pricing.kind}`}>{pricing.label}</span><span className="adm-preview-btn">{pricing.kind === 'paid' ? 'Buy now' : pricing.kind === 'free' && kind === 'resource' ? 'Download' : 'Notify me'}</span></div>
  </div>;
}

const TYPE_OPTIONS = ['Ebook', 'Infographic', 'Cheat Sheet', 'Checklist', 'Guide', 'Template'];
const CATEGORY_OPTIONS = ['Ebooks', 'Infographics', 'Cheat Sheets'];
const LEVEL_OPTIONS = ['Beginner', 'Intermediate', 'Advanced'];

const resources = {
  key: 'resources', site: 'hub', table: 'products', label: 'Resources', singular: 'resource', titleKey: 'title',
  groupHeader: 'Category', priceHeader: 'Price',
  columns: ['title', 'slug', 'type', 'category', 'description', 'tags', 'pages', 'mark', 'cover_url', 'file_url', 'file_type', 'download_name', 'price', 'currency', 'buy_url', 'featured', 'status', 'sort_order'],
  blank: () => ({ title: '', slug: '', type: 'Ebook', category: 'Ebooks', description: '', tags: [], pages: '', mark: '', cover_url: '', file_url: '', file_type: '', download_name: '', price: '', currency: 'MYR', buy_url: '', featured: false, status: 'draft', sort_order: 0, _availability: 'free' }),
  fromRow: row => ({ _availability: availabilityOf(row) }),
  loadContext: async () => {
    const [categories, types] = await Promise.all([distinct('products', 'category', CATEGORY_OPTIONS), distinct('products', 'type', TYPE_OPTIONS)]);
    return { categories, types };
  },
  validate: form => ({ ...commonChecks(form, 'title'), ...pricedChecks(form) }),
  toPayload: form => ({
    ...commonPayload(form, 'title'), type: form.type.trim() || 'Ebook', category: form.category.trim() || 'Ebooks',
    description: form.description.trim(), tags: form.tags, pages: form._availability === 'free' ? int(form.pages) : null,
    mark: nil(form.mark), cover_url: nil(form.cover_url), ...pricedPayload(form, true),
  }),
  Form: ({ form, set, setForm, errors, ctx, setTitle, setSlug }) => <>
    <section className="adm-card">
      <h2>Details</h2>
      <TitleSlug label="Title" placeholder="e.g. AI for Beginners" titleKey="title" prefix="/resources/" {...{ form, errors, setTitle, setSlug }} />
      <Field label="Description" hint={`${form.description.length}/300 · shown on the card`}><textarea rows={3} value={form.description} onChange={event => set('description', event.target.value)} maxLength={300} /></Field>
      <div className="adm-two">
        <CreatableSelect label="Category" value={form.category} options={asOptions([...new Set([...(ctx.categories || CATEGORY_OPTIONS), form.category].filter(Boolean))])} onChange={value => set('category', value)} onCreate={keepNew} hint="Becomes a filter tab on the hub." />
        <CreatableSelect label="Type" value={form.type} options={asOptions([...new Set([...(ctx.types || TYPE_OPTIONS), form.type].filter(Boolean))])} onChange={value => set('type', value)} onCreate={keepNew} />
      </div>
      <TagInput label="Tags" value={form.tags} onChange={value => set('tags', value)} placeholder="AI, Security…" />
    </section>
    <section className="adm-card">
      <h2>Cover</h2>
      <UploadField label="Cover image" bucket="covers" value={form.cover_url} onChange={value => set('cover_url', value)} folder={form.slug} />
      <Field label="Cover initials" hint="Shown on a plain black cover when there is no image."><input value={form.mark || ''} onChange={event => set('mark', event.target.value.toUpperCase().slice(0, 4))} placeholder="AI" /></Field>
    </section>
    <PriceCard {...{ form, set, setForm, errors }} options={['free', 'paid', 'soon']} withFile />
  </>,
  Preview: ({ form }) => <ProductPreview form={form} kind="resource" label={form.category} />,
  row: {
    thumb: row => ({ img: row.cover_url, text: row.mark || row.title }),
    sub: row => `/${row.slug}`,
    group: row => row.category,
    price: row => getPricing(productFromRow(row)),
  },
  search: row => `${row.title} ${row.slug} ${row.category} ${(row.tags || []).join(' ')}`,
  publicPath: row => `/resources/${row.slug}`,
};

const courses = {
  key: 'courses', site: 'hub', table: 'courses', label: 'Courses', singular: 'course', titleKey: 'title',
  groupHeader: 'Level', priceHeader: 'Price',
  columns: ['title', 'slug', 'level', 'description', 'topics', 'cover_url', 'price', 'currency', 'buy_url', 'featured', 'status', 'sort_order'],
  blank: () => ({ title: '', slug: '', level: 'Beginner', description: '', topics: [], cover_url: '', price: '', currency: 'MYR', buy_url: '', featured: false, status: 'draft', sort_order: 0, _availability: 'soon' }),
  fromRow: row => ({ _availability: Number(row.price) > 0 ? 'paid' : 'soon' }),
  loadContext: async () => ({ levels: await distinct('courses', 'level', LEVEL_OPTIONS) }),
  validate: form => ({ ...commonChecks(form, 'title'), ...pricedChecks(form) }),
  toPayload: form => ({ ...commonPayload(form, 'title'), level: form.level, description: form.description.trim(), topics: form.topics, cover_url: nil(form.cover_url), ...pricedPayload(form, false) }),
  Form: ({ form, set, setForm, errors, ctx, setTitle, setSlug }) => <>
    <section className="adm-card">
      <h2>Details</h2>
      <TitleSlug label="Title" placeholder="e.g. AI for Everyone" titleKey="title" prefix="/courses/" {...{ form, errors, setTitle, setSlug }} />
      <Field label="Description" hint={`${form.description.length}/300`}><textarea rows={3} value={form.description} onChange={event => set('description', event.target.value)} maxLength={300} /></Field>
      <CreatableSelect label="Level" value={form.level} options={asOptions([...new Set([...(ctx.levels || LEVEL_OPTIONS), form.level].filter(Boolean))])} onChange={value => set('level', value)} onCreate={keepNew} hint="Becomes a filter tab on the Courses page." />
      <TagInput label="Topics" value={form.topics} onChange={value => set('topics', value)} placeholder="AI basics, Use cases…" />
    </section>
    <section className="adm-card">
      <h2>Cover</h2>
      <UploadField label="Cover image" bucket="covers" value={form.cover_url} onChange={value => set('cover_url', value)} folder={`courses/${form.slug}`} />
    </section>
    <PriceCard {...{ form, set, setForm, errors }} options={['paid', 'soon']} />
  </>,
  Preview: ({ form }) => <ProductPreview form={form} kind="course" label={form.level} />,
  row: {
    thumb: row => ({ img: row.cover_url, text: row.title }),
    sub: row => `/${row.slug}`,
    group: row => row.level,
    price: row => getPricing(courseFromRow(row)),
  },
  search: row => `${row.title} ${row.slug} ${row.level} ${(row.topics || []).join(' ')}`,
  publicPath: row => `/courses/${row.slug}`,
};

// ---------------------------------------------------------------------------
// Apps
// ---------------------------------------------------------------------------
const APP_CATEGORIES = ['AI and Automation', 'Business', 'Creativity and Design', 'Communication', 'Utilities', 'Data and Documents', 'Learning'];

const apps = {
  key: 'apps', site: 'hub', table: 'apps', label: 'Apps', singular: 'app', titleKey: 'name',
  groupHeader: 'Category', priceHeader: 'Availability',
  columns: ['name', 'slug', 'description', 'category', 'logo_url', 'availability', 'app_url', 'featured', 'status', 'sort_order'],
  blank: () => ({ name: '', slug: '', description: '', category: 'Utilities', logo_url: '', availability: 'coming-soon', app_url: '', featured: false, status: 'draft', sort_order: 0 }),
  loadContext: async () => ({ categories: await distinct('apps', 'category', APP_CATEGORIES) }),
  validate: form => {
    const errors = commonChecks(form, 'name');
    if (form.availability === 'available' && !form.app_url?.trim()) errors.app_url = 'Add the link people use to open or download the app.';
    else if (form.availability === 'available' && !isHttpUrl(form.app_url) && !form.app_url.trim().startsWith('/')) errors.app_url = 'Start the link with https://';
    return errors;
  },
  toPayload: form => ({
    ...commonPayload(form, 'name'), description: form.description.trim(), category: form.category.trim() || 'Utilities',
    logo_url: nil(form.logo_url), availability: form.availability, app_url: form.availability === 'available' ? nil(form.app_url) : null,
  }),
  Form: ({ form, set, errors, ctx, setTitle, setSlug }) => <>
    <section className="adm-card">
      <h2>Details</h2>
      <TitleSlug label="App name" placeholder="e.g. Omni Notes" titleKey="name" prefix="/apps/" {...{ form, errors, setTitle, setSlug }} />
      <Field label="Description" hint={`${form.description.length}/200 · shown on the card`}><textarea rows={2} value={form.description} onChange={event => set('description', event.target.value)} maxLength={200} /></Field>
      <CreatableSelect label="Category" value={form.category} options={asOptions([...new Set([...(ctx.categories || APP_CATEGORIES), form.category].filter(Boolean))])} onChange={value => set('category', value)} onCreate={keepNew} hint="Becomes a filter tab on the Apps page." />
    </section>
    <section className="adm-card">
      <h2>Logo</h2>
      <UploadField label="App icon" kind="logo" bucket="covers" value={form.logo_url} onChange={value => set('logo_url', value)} folder={`apps/${form.slug}`} />
    </section>
    <section className="adm-card">
      <h2>Access</h2>
      <Segmented label="Availability" value={form.availability} onChange={value => set('availability', value)} options={[['coming-soon', 'Coming soon'], ['available', 'Available']]} />
      {form.availability === 'available'
        ? <Field label="App link" error={errors.app_url} hint="A web app opens in a new tab. A link ending in .apk, .exe, .dmg or .zip downloads."><input type="url" value={form.app_url || ''} onChange={event => set('app_url', event.target.value)} placeholder="https://" aria-invalid={!!errors.app_url} /></Field>
        : <p className="adm-note">Shown with a disabled “Coming Soon” button.</p>}
    </section>
  </>,
  Preview: ({ form }) => <div className="adm-preview-card adm-preview-app">
    <div className="adm-preview-app-top"><span className="adm-preview-logo">{form.logo_url ? <SiteImg src={form.logo_url} alt="" /> : (form.name || 'A').slice(0, 1)}</span><i>{form.availability === 'available' ? 'Available' : 'Coming soon'}</i></div>
    <div className="adm-preview-body"><small>{form.category}</small><b>{form.name || 'Untitled app'}</b><p>{form.description || 'Description appears here.'}</p></div>
    <div className="adm-preview-foot"><span className={`adm-preview-btn ${form.availability === 'available' ? '' : 'is-disabled'}`}>{form.availability === 'available' ? (/\.(apk|exe|msi|dmg|zip|pkg)$/i.test(form.app_url || '') ? 'Download' : 'Open app') : 'Coming Soon'}</span></div>
  </div>,
  row: {
    thumb: row => ({ img: row.logo_url, text: row.name, contain: true }),
    sub: row => `/${row.slug}`,
    group: row => row.category,
    price: row => (row.availability === 'available' ? { kind: 'free', label: 'Available' } : { kind: 'soon', label: 'Coming soon' }),
  },
  search: row => `${row.name} ${row.slug} ${row.category} ${row.description}`,
  publicPath: row => `/apps/${row.slug}`,
};

// ---------------------------------------------------------------------------
// Services (categories live in the service_divisions table)
// ---------------------------------------------------------------------------
const CODE_RE = /^[A-Z]{2,5}-[0-9]{2,3}$/;
const findDivision = (ctx, id) => (ctx?.divisions || []).find(d => d.id === id);
const divisionLabel = (ctx, id) => findDivision(ctx, id)?.name || id;

function nextCode(ctx, division) {
  const prefix = findDivision(ctx, division)?.code || 'SRV';
  const numbers = (ctx?.codes || []).filter(c => c.startsWith(`${prefix}-`)).map(c => Number.parseInt(c.split('-')[1], 10)).filter(Number.isFinite);
  return `${prefix}-${String((numbers.length ? Math.max(...numbers) : 0) + 1).padStart(2, '0')}`;
}

// "Cloud Services" -> CLS, "Data" -> DAT; adds letters until it is unique.
function makePrefix(name, taken) {
  const words = name.toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  const letters = words.join('');
  let prefix = (words.length >= 2 ? words.map(w => w[0]).join('') : letters).slice(0, 3);
  if (prefix.length < 2) prefix = (letters + 'XX').slice(0, 3);
  for (let i = 0; taken.has(prefix) && i < 26 * 26; i += 1) prefix = `${prefix.slice(0, 2)}${String.fromCharCode(65 + (i % 26))}`.slice(0, 3);
  return prefix;
}

async function createDivision(name, ctx, setCtx) {
  const clean = name.trim().replace(/\s+/g, ' ');
  const divisions = ctx.divisions || [];
  let id = slugify(clean) || 'category'; let n = 2;
  while (divisions.some(d => d.id === id || d.slug === id)) id = `${slugify(clean)}-${n++}`;
  const row = { id, slug: id, name: clean, short_name: clean, code: makePrefix(clean, new Set(divisions.map(d => d.code))), description: '', sort_order: (Math.max(0, ...divisions.map(d => d.sort_order || 0)) + 10) };
  const { data, error } = await supabase.from('service_divisions').insert(row).select().single();
  if (error) throw error;
  setCtx(prev => ({ ...prev, divisions: [...(prev.divisions || []), data] }));
  toast(`Category “${clean}” created. Codes will start with ${data.code}-.`);
  return data;
}

function ServiceForm({ form, set, setForm, errors, ctx, setCtx, setTitle, setSlug, isNew }) {
  const division = findDivision(ctx, form.division);
  const otherServices = (ctx.services || []).filter(s => s.code !== form.code);
  const pickDivision = (nextDivision, nextCtx = ctx) => setForm(f => ({
    ...f, division: nextDivision,
    // Keep the suggested code in step with the category, unless it was typed by hand.
    code: isNew && (!f.code || f.code === nextCode(ctx, f.division)) ? nextCode(nextCtx, nextDivision) : f.code,
  }));
  return <>
    <section className="adm-card">
      <h2>Details</h2>
      <TitleSlug label="Service name" placeholder="e.g. Booking System Development" titleKey="name" prefix={`/services/${division?.slug || '…'}/`} {...{ form, errors, setTitle, setSlug }} />
      <div className="adm-two">
        <CreatableSelect label="Category" value={form.division} error={errors.division}
          options={(ctx.divisions || []).map(d => [d.id, d.name])}
          onChange={value => pickDivision(value)}
          onCreate={async name => { const created = await createDivision(name, ctx, setCtx); pickDivision(created.id, { ...ctx, divisions: [...(ctx.divisions || []), created] }); return null; }}
          createHint="Create category" hint="Becomes a tab on the Services page." />
        <Field label="Code" error={errors.code} hint={`Shown on the card, e.g. ${nextCode(ctx, form.division)}.`}><input value={form.code} onChange={event => set('code', event.target.value.toUpperCase().replace(/\s+/g, ''))} aria-invalid={!!errors.code} spellCheck={false} /></Field>
      </div>
      <Field label="Short description" error={errors.short_description} hint={`${form.short_description.length}/200 · shown on the card`}><textarea rows={2} value={form.short_description} onChange={event => set('short_description', event.target.value)} maxLength={200} aria-invalid={!!errors.short_description} /></Field>
      <Field label="Overview" hint="The opening paragraph on the service page."><textarea rows={4} value={form.overview} onChange={event => set('overview', event.target.value)} /></Field>
    </section>
    <section className="adm-card">
      <h2>Cover</h2>
      <UploadField label="Cover image" bucket="covers" value={form.cover_url} onChange={value => set('cover_url', value)} folder={`services/${form.slug}`} />
      <p className="adm-note">No image? The card shows the service code on a black cover instead.</p>
    </section>
    <section className="adm-card">
      <h2>Service page</h2>
      <LinesField label="What we can build" value={form.capabilities} onChange={value => set('capabilities', value)} placeholder={'Online booking calendar\nPayment integration'} />
      <LinesField label="Typical deliverables" value={form.deliverables} onChange={value => set('deliverables', value)} placeholder={'Completed system\nAdmin guide'} />
      <LinesField label="Who this is for" value={form.suitable_for} onChange={value => set('suitable_for', value)} placeholder={'Clinics\nSalons'} />
      <LinesField label="Scope considerations" value={form.scope_considerations} onChange={value => set('scope_considerations', value)} placeholder={'Payment gateway choice\nNumber of user roles'} />
      <TagInput label="Related services" value={form.related_services} onChange={value => set('related_services', value)} placeholder="Type a code, e.g. WEB-02"
        normalize={t => t.toUpperCase()} suggestions={otherServices.map(s => [s.code, s.name])} hint="Shown at the bottom of the service page. Pick from the list." />
    </section>
    <section className="adm-card">
      <h2>Price</h2>
      <Field label="Starting price (RM)" error={errors.price_from} hint="Optional. Shown as “From RM …”. Leave empty to show “By quote”.">
        <div className="adm-input-wrap adm-prefix"><b>RM</b><input type="number" inputMode="decimal" min="0" step="1" value={form.price_from ?? ''} onChange={event => set('price_from', event.target.value)} placeholder="1500" aria-invalid={!!errors.price_from} /></div>
      </Field>
    </section>
  </>;
}

const services = {
  key: 'services', site: 'hub', table: 'services', label: 'Services', singular: 'service', titleKey: 'name',
  groupHeader: 'Category', priceHeader: 'Price',
  columns: ['code', 'slug', 'division', 'name', 'short_description', 'overview', 'cover_url', 'capabilities', 'deliverables', 'suitable_for', 'scope_considerations', 'related_services', 'price_from', 'currency', 'featured', 'status', 'sort_order'],
  blank: ctx => {
    const division = ctx?.divisions?.[0]?.id || 'web';
    return { code: nextCode(ctx, division), slug: '', division, name: '', short_description: '', overview: '', cover_url: '', capabilities: [], deliverables: [], suitable_for: [], scope_considerations: [], related_services: [], price_from: '', currency: 'MYR', featured: false, status: 'draft', sort_order: 0 };
  },
  loadContext: async () => {
    const [servicesRes, divisionsRes] = await Promise.all([
      supabase.from('services').select('code, name').order('code'),
      supabase.from('service_divisions').select('*').order('sort_order').order('name'),
    ]);
    return { services: servicesRes.data || [], codes: (servicesRes.data || []).map(s => s.code), divisions: divisionsRes.data || [] };
  },
  validate: form => {
    const errors = commonChecks(form, 'name');
    if (!CODE_RE.test(form.code.trim())) errors.code = 'Use a code like WEB-11.';
    if (!form.division) errors.division = 'Pick a category.';
    if (!form.short_description.trim()) errors.short_description = 'Add a short description for the card.';
    if (form.price_from !== '' && form.price_from !== null && !(Number(form.price_from) >= 0)) errors.price_from = 'Enter a number.';
    return errors;
  },
  toPayload: form => ({
    ...commonPayload(form, 'name'), code: form.code.trim(), division: form.division,
    short_description: form.short_description.trim(), overview: form.overview.trim(), cover_url: nil(form.cover_url),
    capabilities: form.capabilities, deliverables: form.deliverables, suitable_for: form.suitable_for,
    scope_considerations: form.scope_considerations, related_services: form.related_services,
    price_from: form.price_from === '' || form.price_from === null ? null : Number(form.price_from), currency: 'MYR',
  }),
  duplicate: (copy, ctx) => ({ ...copy, code: nextCode(ctx, copy.division) }),
  Form: ServiceForm,
  Preview: ({ form, ctx }) => <div className="adm-preview-card">
    <div className="adm-preview-media adm-preview-svc">{form.cover_url ? <SiteImg src={form.cover_url} alt="" /> : <b>{form.code || 'CODE'}</b>}<i>{findDivision(ctx, form.division)?.short_name || divisionLabel(ctx, form.division)}</i></div>
    <div className="adm-preview-body"><b>{form.name || 'Untitled service'}</b><p>{form.short_description || 'Short description appears here.'}</p></div>
    <div className="adm-preview-foot"><span className={`adm-price ${Number(form.price_from) > 0 ? 'is-paid' : 'is-soon'}`}>{Number(form.price_from) > 0 ? `From ${formatPrice(Number(form.price_from))}` : 'By quote'}</span><span className="adm-preview-btn">Details</span></div>
  </div>,
  row: {
    thumb: row => (row.cover_url ? { img: row.cover_url } : { text: row.code, mono: true }),
    sub: row => `${row.code} · /${row.slug}`,
    group: (row, ctx) => divisionLabel(ctx, row.division),
    price: row => (Number(row.price_from) > 0 ? { kind: 'paid', label: `From ${formatPrice(Number(row.price_from))}` } : { kind: 'soon', label: 'By quote' }),
  },
  search: (row, ctx) => `${row.name} ${row.code} ${row.slug} ${divisionLabel(ctx, row.division)} ${row.short_description}`,
  publicPath: (row, ctx) => `/services/${findDivision(ctx, row.division)?.slug || row.division}/${row.slug}`,
};

// ---------------------------------------------------------------------------
// Portfolio (yusufaiman.me): projects, skills, updates
// ---------------------------------------------------------------------------
const PROJECT_CATEGORIES = ['Websites', 'Web applications', 'Mobile applications', 'Business systems', 'SaaS platforms', 'Academic projects'];
const SKILL_CATEGORIES = ['Programming Languages', 'Frontend Development', 'Backend Development', 'Database & Data', 'Mobile Development', 'Software Engineering', 'Cloud & Development Tools', 'UI/UX & Product Design', 'AI & Automation', 'Digital Marketing & Analytics', 'Creative & Multimedia', 'Business & Leadership'];
const VERIFICATION_LABEL = { confirmed: 'Confirmed', project_based: 'From projects', needs_verification: 'Needs checking' };
const UPDATE_KINDS = ['News', 'Milestone', 'Launch', 'Event', 'Article'];
const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time
const fmtDay = value => (value ? new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${value}T00:00:00`)) : '');
const linkCheck = (errors, key, value) => { if (value?.trim() && !isHttpUrl(value)) errors[key] = 'Start the link with https://'; return errors; };

// Every distinct value of a text[] column, for tag suggestions.
async function distinctTags(table, column) {
  const { data } = await supabase.from(table).select(column);
  return [...new Set((data || []).flatMap(r => r[column] || []))].sort((a, b) => a.localeCompare(b));
}

const projects = {
  key: 'projects', site: 'portfolio', table: 'projects', label: 'Projects', singular: 'project', titleKey: 'name',
  groupHeader: 'Category', priceHeader: 'Stage',
  columns: ['name', 'slug', 'category', 'stage', 'description', 'summary', 'technologies', 'cover_url', 'live_url', 'details_available', 'featured', 'status', 'sort_order'],
  blank: () => ({ name: '', slug: '', category: 'Websites', stage: 'In development', description: '', summary: '', technologies: [], cover_url: '', live_url: '', details_available: false, featured: false, status: 'draft', sort_order: 0 }),
  loadContext: async () => {
    const [categories, technologies] = await Promise.all([distinct('projects', 'category', PROJECT_CATEGORIES), distinctTags('projects', 'technologies')]);
    return { categories, technologies };
  },
  validate: form => linkCheck(commonChecks(form, 'name'), 'live_url', form.live_url),
  toPayload: form => ({
    ...commonPayload(form, 'name'), category: form.category.trim() || 'Websites', stage: form.stage,
    description: form.description.trim(), summary: form.summary.trim(), technologies: form.technologies,
    cover_url: nil(form.cover_url), live_url: nil(form.live_url), details_available: Boolean(form.details_available),
  }),
  Form: ({ form, set, errors, ctx, setTitle, setSlug }) => <>
    <section className="adm-card">
      <h2>Details</h2>
      <TitleSlug label="Project name" placeholder="e.g. MyMedik Mobile Application" titleKey="name" prefix="/projects/" {...{ form, errors, setTitle, setSlug }} />
      <div className="adm-two">
        <CreatableSelect label="Category" value={form.category} options={asOptions([...new Set([...(ctx.categories || PROJECT_CATEGORIES), form.category].filter(Boolean))])} onChange={value => set('category', value)} onCreate={keepNew} hint="A filter on the Projects page." />
        <Segmented label="Stage" value={form.stage} onChange={value => set('stage', value)} options={[['Completed', 'Completed'], ['In development', 'In development']]} />
      </div>
      <Field label="Short description" hint={`${form.description.length}/200 · shown on the card`}><textarea rows={2} value={form.description} onChange={event => set('description', event.target.value)} maxLength={200} /></Field>
      <Field label="Summary" hint="A few sentences for the project page."><textarea rows={4} value={form.summary} onChange={event => set('summary', event.target.value)} maxLength={1200} /></Field>
      <TagInput label="Technologies" value={form.technologies} onChange={value => set('technologies', value)} placeholder="Flutter, Supabase…" suggestions={asOptions(ctx.technologies || [])} />
    </section>
    <section className="adm-card">
      <h2>Cover</h2>
      <UploadField label="Cover image" bucket="covers" value={form.cover_url} onChange={value => set('cover_url', value)} folder={`projects/${form.slug}`} />
    </section>
    <section className="adm-card">
      <h2>Links</h2>
      <Field label="Live link" error={errors.live_url} hint="Optional: the website, store page or demo."><input type="url" value={form.live_url || ''} onChange={event => set('live_url', event.target.value)} placeholder="https://" aria-invalid={!!errors.live_url} /></Field>
      <Switch label="Case study page" hint="Turn on when the portfolio has a full case study for this project. Case studies are still written in the portfolio's code." checked={form.details_available} onChange={value => set('details_available', value)} />
    </section>
  </>,
  Preview: ({ form }) => <div className="adm-preview-card">
    <div className="adm-preview-media">{form.cover_url ? <SiteImg src={form.cover_url} alt="" /> : <span>{(form.name || 'New').split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase()}</span>}<i>{form.category}</i></div>
    <div className="adm-preview-body"><small>{form.stage}</small><b>{form.name || 'Untitled project'}</b><p>{form.description || 'Description appears here.'}</p></div>
    <div className="adm-preview-foot"><span className="adm-price is-soon">{form.technologies.slice(0, 3).join(' · ') || 'Technologies'}</span></div>
  </div>,
  row: {
    thumb: row => ({ img: row.cover_url, text: row.name }),
    sub: row => `/${row.slug}${row.details_available ? ' · case study' : ''}`,
    group: row => row.category,
    price: row => (row.stage === 'Completed' ? { kind: 'free', label: 'Completed' } : { kind: 'soon', label: 'In development' }),
  },
  search: row => `${row.name} ${row.slug} ${row.category} ${(row.technologies || []).join(' ')}`,
  publicPath: row => `/projects/${row.slug}`,
};

const skills = {
  key: 'skills', site: 'portfolio', table: 'skills', label: 'Skills', singular: 'skill', titleKey: 'name',
  groupHeader: 'Category', priceHeader: 'Verified',
  columns: ['name', 'slug', 'primary_category', 'secondary_categories', 'description', 'icon', 'verification', 'related_projects', 'keywords', 'featured', 'status', 'sort_order'],
  blank: () => ({ name: '', slug: '', primary_category: 'Programming Languages', secondary_categories: [], description: '', icon: '', verification: 'confirmed', related_projects: [], keywords: [], featured: false, status: 'draft', sort_order: 0 }),
  loadContext: async () => {
    const [categories, projectsRes] = await Promise.all([distinct('skills', 'primary_category', SKILL_CATEGORIES), supabase.from('projects').select('slug, name').order('sort_order')]);
    return { categories, projects: (projectsRes.data || []).map(p => [p.slug, p.name]) };
  },
  validate: form => {
    const errors = commonChecks(form, 'name');
    if (!form.primary_category.trim()) errors.primary_category = 'Pick a category.';
    return errors;
  },
  toPayload: form => ({
    ...commonPayload(form, 'name'), primary_category: form.primary_category.trim(), secondary_categories: form.secondary_categories.filter(c => c !== form.primary_category),
    description: form.description.trim(), icon: form.icon.trim(), verification: form.verification, related_projects: form.related_projects, keywords: form.keywords,
  }),
  Form: ({ form, set, errors, ctx, setTitle, setSlug }) => {
    const categories = [...new Set([...(ctx.categories || SKILL_CATEGORIES), form.primary_category].filter(Boolean))];
    return <>
      <section className="adm-card">
        <h2>Details</h2>
        <TitleSlug label="Skill name" placeholder="e.g. Flutter" titleKey="name" prefix="Skill ID: " {...{ form, errors, setTitle, setSlug }} />
        <CreatableSelect label="Main category" value={form.primary_category} error={errors.primary_category} options={asOptions(categories)} onChange={value => set('primary_category', value)} onCreate={keepNew} hint="The group it appears under on the Skills page." />
        <TagInput label="Also shows under" value={form.secondary_categories} onChange={value => set('secondary_categories', value)} placeholder="Pick more categories…" suggestions={asOptions(categories.filter(c => c !== form.primary_category))} hint="Optional. Pick from the list." />
        <Field label="Description" hint={`${form.description.length}/200`}><textarea rows={2} value={form.description} onChange={event => set('description', event.target.value)} maxLength={200} /></Field>
        <TagInput label="Search keywords" value={form.keywords} onChange={value => set('keywords', value)} placeholder="js, frontend…" hint="Extra words people might search for." />
      </section>
      <section className="adm-card">
        <h2>Proof</h2>
        <Segmented label="Verification" value={form.verification} onChange={value => set('verification', value)} options={Object.entries(VERIFICATION_LABEL)} />
        {form.verification === 'needs_verification' && <p className="adm-note">Hidden on the portfolio until it is confirmed or linked to a project.</p>}
        <TagInput label="Related projects" value={form.related_projects} onChange={value => set('related_projects', value)} placeholder="Pick projects…" suggestions={ctx.projects || []} hint="Projects that show this skill. Pick from the list." />
      </section>
      <section className="adm-card">
        <h2>Icon</h2>
        <Field label="Icon key" hint={`Leave empty to use “${form.slug || 'the slug'}”. The portfolio maps keys to brand icons; unknown keys get a generic icon.`}><input value={form.icon} onChange={event => set('icon', event.target.value.toLowerCase().trim())} spellCheck={false} placeholder={form.slug} /></Field>
      </section>
    </>;
  },
  Preview: ({ form }) => <div className="adm-preview-card adm-preview-skill">
    <div className="adm-preview-body"><span className="adm-skill-mark">{(form.name || 'S').replace(/[^A-Za-z0-9+#.]/g, '').slice(0, 3).toUpperCase() || 'S'}</span><small>{form.primary_category}</small><b>{form.name || 'Untitled skill'}</b><p>{form.description || 'Description appears here.'}</p></div>
    <div className="adm-preview-foot"><span className={`adm-price ${form.verification === 'needs_verification' ? 'is-soon' : 'is-free'}`}>{VERIFICATION_LABEL[form.verification]}</span><span className="adm-price is-soon">{form.related_projects.length} project{form.related_projects.length === 1 ? '' : 's'}</span></div>
  </div>,
  row: {
    thumb: row => ({ text: row.name.replace(/[^A-Za-z0-9+#.]/g, '').slice(0, 3).toUpperCase() || row.name, mono: true }),
    sub: row => `${row.slug}${(row.related_projects || []).length ? ` · ${row.related_projects.length} project${row.related_projects.length === 1 ? '' : 's'}` : ''}`,
    group: row => row.primary_category,
    price: row => ({ kind: row.verification === 'needs_verification' ? 'soon' : 'free', label: VERIFICATION_LABEL[row.verification] }),
  },
  search: row => `${row.name} ${row.slug} ${row.primary_category} ${(row.keywords || []).join(' ')}`,
  publicPath: () => '/skills',
};

const updates = {
  key: 'updates', site: 'portfolio', table: 'updates', label: 'Updates', singular: 'update', titleKey: 'title',
  groupHeader: 'Kind', priceHeader: 'Date',
  columns: ['title', 'slug', 'kind', 'summary', 'body', 'cover_url', 'link_url', 'published_on', 'tags', 'featured', 'status', 'sort_order'],
  blank: () => ({ title: '', slug: '', kind: 'News', summary: '', body: '', cover_url: '', link_url: '', published_on: today(), tags: [], featured: false, status: 'draft', sort_order: 0 }),
  loadContext: async () => ({ kinds: await distinct('updates', 'kind', UPDATE_KINDS) }),
  validate: form => {
    const errors = linkCheck(commonChecks(form, 'title'), 'link_url', form.link_url);
    if (!form.published_on) errors.published_on = 'Pick a date.';
    return errors;
  },
  toPayload: form => ({
    ...commonPayload(form, 'title'), kind: form.kind.trim() || 'News', summary: form.summary.trim(), body: form.body.trim(),
    cover_url: nil(form.cover_url), link_url: nil(form.link_url), published_on: form.published_on, tags: form.tags,
  }),
  Form: ({ form, set, errors, ctx, setTitle, setSlug }) => <>
    <section className="adm-card">
      <h2>Details</h2>
      <TitleSlug label="Title" placeholder="e.g. Launched Omni Notes" titleKey="title" prefix="/updates/" {...{ form, errors, setTitle, setSlug }} />
      <div className="adm-two">
        <CreatableSelect label="Kind" value={form.kind} options={asOptions([...new Set([...(ctx.kinds || UPDATE_KINDS), form.kind].filter(Boolean))])} onChange={value => set('kind', value)} onCreate={keepNew} />
        <Field label="Date" error={errors.published_on}><input type="date" value={form.published_on || ''} onChange={event => set('published_on', event.target.value)} aria-invalid={!!errors.published_on} /></Field>
      </div>
      <Field label="Summary" hint={`${form.summary.length}/300 · shown in lists`}><textarea rows={2} value={form.summary} onChange={event => set('summary', event.target.value)} maxLength={300} /></Field>
      <Field label="Full text" hint="Optional. Leave a blank line between paragraphs."><textarea rows={8} value={form.body} onChange={event => set('body', event.target.value)} /></Field>
      <TagInput label="Tags" value={form.tags} onChange={value => set('tags', value)} placeholder="AI, Launch…" />
    </section>
    <section className="adm-card">
      <h2>Media & link</h2>
      <UploadField label="Cover image" bucket="covers" value={form.cover_url} onChange={value => set('cover_url', value)} folder={`updates/${form.slug}`} />
      <Field label="Link" error={errors.link_url} hint="Optional: an article, post or page to read more."><input type="url" value={form.link_url || ''} onChange={event => set('link_url', event.target.value)} placeholder="https://" aria-invalid={!!errors.link_url} /></Field>
    </section>
  </>,
  Preview: ({ form }) => <div className="adm-preview-card">
    <div className="adm-preview-media">{form.cover_url ? <SiteImg src={form.cover_url} alt="" /> : <span>{form.kind.slice(0, 2).toUpperCase()}</span>}<i>{form.kind}</i></div>
    <div className="adm-preview-body"><small>{fmtDay(form.published_on)}</small><b>{form.title || 'Untitled update'}</b><p>{form.summary || 'Summary appears here.'}</p></div>
  </div>,
  row: {
    thumb: row => ({ img: row.cover_url, text: row.title }),
    sub: row => `/${row.slug}`,
    group: row => row.kind,
    price: row => ({ kind: 'soon', label: fmtDay(row.published_on) }),
  },
  search: row => `${row.title} ${row.slug} ${row.kind} ${(row.tags || []).join(' ')}`,
  publicPath: () => '', // the portfolio has no updates page yet
};

export const GROUPS = [
  { key: 'hub', label: 'Hub', entities: ['resources', 'courses', 'apps', 'services'] },
  { key: 'portfolio', label: 'Portfolio', entities: ['projects', 'skills', 'updates'] },
];

export const ENTITIES = { resources, courses, apps, services, projects, skills, updates };

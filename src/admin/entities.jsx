// What the admin can manage. Hub: resources, courses, apps, services. Portfolio: projects, experience, skills, achievements, the About page, resumes, updates.
// Each entity says which columns it has, how its form looks, how it is validated and how a row is listed.
import React from 'react';
import { supabase } from '../lib/supabase';
import { productFromRow, courseFromRow } from '../lib/mappers';
import { formatPrice, getPricing } from '../ui/shared';
import { SiteImg } from '../lib/sites';
import { Field, Segmented, Switch, TagInput, LinesField, UploadField, IMAGE_SIZES, CreatableSelect, isHttpUrl, slugify, toast } from './controls';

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
  key: 'resources', seo: 'resources', site: 'hub', table: 'products', label: 'Resources', singular: 'resource', titleKey: 'title',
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
      <UploadField label="Cover image" size={IMAGE_SIZES.resourceCover} bucket="covers" value={form.cover_url} onChange={value => set('cover_url', value)} folder={form.slug} />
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
  key: 'courses', seo: 'courses', site: 'hub', table: 'courses', label: 'Courses', singular: 'course', titleKey: 'title',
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
      <UploadField label="Cover image" bucket="covers" value={form.cover_url} onChange={value => set('cover_url', value)} folder={`courses/${form.slug}`} size={IMAGE_SIZES.cardCover} />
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
  key: 'apps', seo: 'apps', site: 'hub', table: 'apps', label: 'Apps', singular: 'app', titleKey: 'name',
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
      <UploadField label="App icon" kind="logo" bucket="covers" value={form.logo_url} onChange={value => set('logo_url', value)} folder={`apps/${form.slug}`} size={IMAGE_SIZES.logo} />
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
      <UploadField label="Cover image" bucket="covers" value={form.cover_url} onChange={value => set('cover_url', value)} folder={`services/${form.slug}`} size={IMAGE_SIZES.cardCover} />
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
  key: 'services', seo: 'services', site: 'hub', table: 'services', label: 'Services', singular: 'service', titleKey: 'name',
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

// The project page (projects.details). Repeatable parts use ItemsField; plain lists use LinesField.
const DETAIL_ITEMS = {
  challenges: { itemsLabel: 'Challenges', add: 'Add challenge', fields: [['title', 'Challenge', 'Fragmented information'], ['text', 'Description', '', true]] },
  features: { itemsLabel: 'Features', add: 'Add feature', fields: [['title', 'Feature', 'Dashboard'], ['text', 'What it does', '', true]] },
  stack: { itemsLabel: 'Technologies', add: 'Add technology', fields: [['title', 'Technology', 'Next.js'], ['meta', 'Used for', 'Frontend'], ['text', 'How it was used', '', true]] },
  architecture: { itemsLabel: 'Parts', add: 'Add part', fields: [['title', 'Part', 'Next.js + React'], ['text', 'Its role', '', true]] },
  process: { itemsLabel: 'Steps', add: 'Add step', fields: [['title', 'Step', 'Understand the operation'], ['text', 'What happened', '', true]] },
  insights: { itemsLabel: 'Insights', add: 'Add insight', fields: [['title', 'Title', 'Connected records need clear boundaries'], ['challenge', 'Challenge', '', true], ['approach', 'Approach', '', true], ['solution', 'Solution', '', true], ['learning', 'Learning', '', true]] },
  gallery: { itemsLabel: 'Images', add: 'Add image', imageSize: 'gallery', fields: [['image', 'Image', '', false, 'image'], ['title', 'Caption', 'Dashboard'], ['text', 'Note', '', true]] },
  links: { itemsLabel: 'Links', add: 'Add link', fields: [['title', 'Label', 'Repository'], ['url', 'URL', 'https://']] },
};
const DETAIL_TEXT = ['year', 'organisation', 'role', 'type', 'overview', 'background', 'solution', 'architectureSummary'];
const DETAIL_LINES = ['objectives', 'contributions', 'outcomes'];

const readDetails = raw => {
  const d = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    ...Object.fromEntries(DETAIL_TEXT.map(key => [key, typeof d[key] === 'string' ? d[key] : ''])),
    ...Object.fromEntries(DETAIL_LINES.map(key => [key, Array.isArray(d[key]) ? d[key].map(String) : []])),
    ...Object.fromEntries(Object.keys(DETAIL_ITEMS).map(key => [key, Array.isArray(d[key]) ? d[key] : []])),
  };
};
const writeDetails = d => {
  const out = {};
  for (const key of DETAIL_TEXT) if (d[key]?.trim()) out[key] = d[key].trim();
  for (const key of DETAIL_LINES) { const list = d[key].map(s => s.trim()).filter(Boolean); if (list.length) out[key] = list; }
  for (const [key, config] of Object.entries(DETAIL_ITEMS)) { const list = cleanRows(config, d[key]); if (list.length) out[key] = list; }
  return out;
};
// What a published project page must have.
const detailGaps = d => [
  !d.role?.trim() && 'role', !d.year?.trim() && 'year', !d.overview?.trim() && 'overview', !d.solution?.trim() && 'solution',
  cleanRows(DETAIL_ITEMS.features, d.features || []).length < 2 && 'features', !(d.outcomes || []).some(s => s.trim()) && 'outcomes',
].filter(Boolean);

const projects = {
  key: 'projects', seo: 'projects', site: 'portfolio', table: 'projects', label: 'Projects', singular: 'project', titleKey: 'name',
  groupHeader: 'Category', priceHeader: 'Stage',
  columns: ['name', 'slug', 'category', 'stage', 'description', 'summary', 'technologies', 'cover_url', 'live_url', 'details', 'featured', 'status', 'sort_order'],
  blank: () => ({ name: '', slug: '', category: 'Websites', stage: 'In development', description: '', summary: '', technologies: [], cover_url: '', live_url: '', details: readDetails({}), featured: false, status: 'draft', sort_order: 0 }),
  fromRow: row => ({ details: readDetails(row?.details) }),
  loadContext: async () => {
    const [categories, technologies] = await Promise.all([distinct('projects', 'category', PROJECT_CATEGORIES), distinctTags('projects', 'technologies')]);
    return { categories, technologies };
  },
  validate: form => {
    const errors = linkCheck(commonChecks(form, 'name'), 'live_url', form.live_url);
    if (!form.description.trim()) errors.description = 'Add a short description: it is the card text and the page intro.';
    const d = form.details;
    if (form.status === 'published') {
      const messages = { role: 'Add your role.', year: 'Add the year.', overview: 'Write the overview.', solution: 'Describe the solution.', features: 'Add at least two features.', outcomes: 'Add at least one outcome.' };
      for (const gap of detailGaps(d)) errors[`d_${gap}`] = messages[gap];
    }
    d.links.forEach((link, i) => { if (link.url?.trim() && !isHttpUrl(link.url)) errors.d_links = `Link ${i + 1}: start the URL with https://`; });
    return errors;
  },
  toPayload: form => ({
    ...commonPayload(form, 'name'), category: form.category.trim() || 'Websites', stage: form.stage,
    description: form.description.trim(), summary: form.summary.trim(), technologies: form.technologies,
    cover_url: nil(form.cover_url), live_url: nil(form.live_url), details: writeDetails(form.details),
  }),
  Form: ({ form, set, errors, ctx, setTitle, setSlug }) => {
    const d = form.details;
    const setD = (key, value) => set('details', { ...form.details, [key]: value });
    const text = (key, label, props = {}) => <Field label={label} error={errors[`d_${key}`]} hint={props.hint}>
      {props.rows ? <textarea rows={props.rows} value={d[key]} onChange={event => setD(key, event.target.value)} placeholder={props.placeholder} aria-invalid={!!errors[`d_${key}`]} />
        : <input value={d[key]} onChange={event => setD(key, event.target.value)} placeholder={props.placeholder} aria-invalid={!!errors[`d_${key}`]} />}
    </Field>;
    const items = (key, hint) => <>
      {hint && <p className="adm-note">{hint}</p>}
      {errors[`d_${key}`] && <p className="adm-error" role="alert">{errors[`d_${key}`]}</p>}
      <ItemsField config={DETAIL_ITEMS[key]} value={d[key]} onChange={value => setD(key, value)} folder={`projects/${form.slug || 'new'}`} />
    </>;
    const lines = (key, label, placeholder) => <>
      {errors[`d_${key}`] && <p className="adm-error" role="alert">{errors[`d_${key}`]}</p>}
      <LinesField label={label} value={d[key]} onChange={value => setD(key, value)} placeholder={placeholder} />
    </>;
    const gaps = detailGaps(d);
    return <>
      <section className="adm-card">
        <h2>Card</h2>
        <TitleSlug label="Project name" placeholder="e.g. MyMedik Mobile Application" titleKey="name" prefix="/projects/" {...{ form, errors, setTitle, setSlug }} />
        <div className="adm-two">
          <CreatableSelect label="Category" value={form.category} options={asOptions([...new Set([...(ctx.categories || PROJECT_CATEGORIES), form.category].filter(Boolean))])} onChange={value => set('category', value)} onCreate={keepNew} hint="A filter on the Projects page." />
          <Segmented label="Stage" value={form.stage} onChange={value => set('stage', value)} options={[['Completed', 'Completed'], ['In development', 'In development']]} />
        </div>
        <Field label="Short description" error={errors.description} hint={`${form.description.length}/200 · the card text and the intro at the top of the project page`}><textarea rows={2} value={form.description} onChange={event => set('description', event.target.value)} maxLength={200} aria-invalid={!!errors.description} /></Field>
        <Field label="Summary" hint="One or two sentences. Used as the overview when the overview below is empty."><textarea rows={3} value={form.summary} onChange={event => set('summary', event.target.value)} maxLength={1200} /></Field>
        <TagInput label="Technologies" value={form.technologies} onChange={value => set('technologies', value)} placeholder="Flutter, Supabase…" suggestions={asOptions(ctx.technologies || [])} hint="Shown as logo pills; names that match a skill use its logo." />
      </section>
      <section className="adm-card">
        <h2>Cover & links</h2>
        <UploadField label="Cover image" bucket="covers" value={form.cover_url} onChange={value => set('cover_url', value)} folder={`projects/${form.slug}`} size={IMAGE_SIZES.wideCover} />
        <Field label="Live link" error={errors.live_url} hint="Optional: the website, store page or demo. Shown as the main button."><input type="url" value={form.live_url || ''} onChange={event => set('live_url', event.target.value)} placeholder="https://" aria-invalid={!!errors.live_url} /></Field>
        {items('links', 'Other links (repository, related product…). Optional.')}
      </section>

      <section className="adm-card">
        <h2>Project page · basics</h2>
        <p className={gaps.length ? 'adm-note' : 'adm-note is-ok'}>{gaps.length
          ? `Required before publishing: ${gaps.map(g => ({ role: 'role', year: 'year', overview: 'overview', solution: 'solution', features: '2+ features', outcomes: '1+ outcome' }[g])).join(', ')}. Drafts can be saved without them.`
          : 'The required parts of the project page are filled in.'}</p>
        <div className="adm-two">
          {text('role', 'My role *', { placeholder: 'Founder & Full-Stack Developer' })}
          {text('year', 'Year *', { placeholder: '2026' })}
        </div>
        <div className="adm-two">
          {text('organisation', 'Organisation / client', { placeholder: 'Omni Systems Technology' })}
          {text('type', 'Project type', { placeholder: 'Internal business management platform' })}
        </div>
        {text('overview', 'Overview *', { rows: 6, hint: 'What it is and why it matters. Leave a blank line between paragraphs.' })}
        {text('background', 'Background', { rows: 4, hint: 'Optional: the context it came from.' })}
      </section>
      <section className="adm-card">
        <h2>Problem & goals</h2>
        {items('challenges', 'The problems it addresses.')}
        {lines('objectives', 'Goals', 'Centralise essential business operations.')}
      </section>
      <section className="adm-card">
        <h2>Solution & features</h2>
        {text('solution', 'Solution *', { rows: 5, hint: 'How it solves the problem. Blank line between paragraphs.' })}
        {items('features', 'At least two for a published project.')}
      </section>
      <section className="adm-card">
        <h2>Stack & architecture</h2>
        {items('stack', 'Optional: what each technology did here. The pills come from Technologies above.')}
        {text('architectureSummary', 'Architecture summary', { rows: 3 })}
        {items('architecture', 'Optional: the main parts and how they connect, in order.')}
      </section>
      <section className="adm-card">
        <h2>My role & process</h2>
        {lines('contributions', 'What I did', 'Developed the frontend and integrated the backend.')}
        {items('process', 'Optional: how it was built, step by step.')}
      </section>
      <section className="adm-card">
        <h2>Engineering insights</h2>
        {items('insights', 'Optional: a challenge, how you approached it, the solution and the lesson.')}
      </section>
      <section className="adm-card">
        <h2>Outcome & gallery</h2>
        {lines('outcomes', 'Outcomes *', 'A working platform used for daily operations.')}
        {items('gallery', 'Screenshots shown in a grid. PNG, JPG, WebP or AVIF.')}
      </section>
    </>;
  },
  Preview: ({ form }) => <div className="adm-preview-card">
    <div className="adm-preview-media">{form.cover_url ? <SiteImg src={form.cover_url} alt="" /> : <span>{(form.name || 'New').split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase()}</span>}<i>{form.category}</i></div>
    <div className="adm-preview-body"><small>{form.stage}{form.details.year ? ` · ${form.details.year}` : ''}</small><b>{form.name || 'Untitled project'}</b><p>{form.description || 'Description appears here.'}</p></div>
    <div className="adm-preview-foot"><span className={`adm-price ${detailGaps(form.details).length ? 'is-soon' : 'is-free'}`}>{detailGaps(form.details).length ? 'Page incomplete' : 'Page complete'}</span></div>
  </div>,
  row: {
    thumb: row => ({ img: row.cover_url, text: row.name }),
    sub: row => `/${row.slug} · ${detailGaps(readDetails(row.details)).length ? 'page incomplete' : 'page complete'}`,
    group: row => row.category,
    price: row => (row.stage === 'Completed' ? { kind: 'free', label: 'Completed' } : { kind: 'soon', label: 'In development' }),
  },
  search: row => `${row.name} ${row.slug} ${row.category} ${(row.technologies || []).join(' ')}`,
  publicPath: row => `/projects/${row.slug}`,
};

const skills = {
  key: 'skills', site: 'portfolio', table: 'skills', label: 'Skills', singular: 'skill', titleKey: 'name',
  groupHeader: 'Category', priceHeader: 'Verified',
  columns: ['name', 'slug', 'primary_category', 'secondary_categories', 'description', 'icon', 'logo_url', 'verification', 'related_projects', 'keywords', 'featured', 'status', 'sort_order'],
  blank: () => ({ name: '', slug: '', primary_category: 'Programming Languages', secondary_categories: [], description: '', icon: '', logo_url: '', verification: 'confirmed', related_projects: [], keywords: [], featured: false, status: 'draft', sort_order: 0 }),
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
    description: form.description.trim(), icon: form.icon.trim(), logo_url: nil(form.logo_url), verification: form.verification, related_projects: form.related_projects, keywords: form.keywords,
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
        <h2>Logo</h2>
        <UploadField label="Logo image" kind="logo" bucket="covers" value={form.logo_url} onChange={value => set('logo_url', value)} folder={`skills/${form.slug}`} size={IMAGE_SIZES.logo} />
        <p className="adm-note">Optional. A square PNG or WebP with a transparent background works best. With no logo, the portfolio uses its built-in brand icon for the icon key below, in the brand's colour.</p>
        <Field label="Icon key" hint={`Leave empty to use “${form.slug || 'the slug'}”. The portfolio maps keys to brand icons; unknown keys get a generic icon.`}><input value={form.icon} onChange={event => set('icon', event.target.value.toLowerCase().trim())} spellCheck={false} placeholder={form.slug} /></Field>
      </section>
    </>;
  },
  Preview: ({ form }) => <div className="adm-preview-card adm-preview-skill">
    <div className="adm-preview-body"><span className="adm-skill-mark">{form.logo_url ? <SiteImg src={form.logo_url} alt="" /> : ((form.name || 'S').replace(/[^A-Za-z0-9+#.]/g, '').slice(0, 3).toUpperCase() || 'S')}</span><small>{form.primary_category}</small><b>{form.name || 'Untitled skill'}</b><p>{form.description || 'Description appears here.'}</p></div>
    <div className="adm-preview-foot"><span className={`adm-price ${form.verification === 'needs_verification' ? 'is-soon' : 'is-free'}`}>{VERIFICATION_LABEL[form.verification]}</span><span className="adm-price is-soon">{form.related_projects.length} project{form.related_projects.length === 1 ? '' : 's'}</span></div>
  </div>,
  row: {
    thumb: row => (row.logo_url ? { img: row.logo_url, contain: true } : { text: row.name.replace(/[^A-Za-z0-9+#.]/g, '').slice(0, 3).toUpperCase() || row.name, mono: true }),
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
      <UploadField label="Cover image" bucket="covers" value={form.cover_url} onChange={value => set('cover_url', value)} folder={`updates/${form.slug}`} size={IMAGE_SIZES.share} />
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

const EXPERIENCE_CATEGORIES = ['Professional', 'Leadership', 'Entrepreneurship', 'Volunteering'];
const ACHIEVEMENT_CATEGORIES = ['Academic', 'Entrepreneurship', 'Leadership', 'Technology', 'Communication', 'Personal'];
const initialsOf = text => (text || 'New').split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase();

const experiences = {
  key: 'experiences', seo: 'experiences', site: 'portfolio', table: 'experiences', label: 'Experience', singular: 'experience', titleKey: 'title',
  groupHeader: 'Category', priceHeader: 'Period',
  columns: ['title', 'slug', 'organisation', 'category', 'period', 'is_current', 'description', 'skills', 'logo_url', 'link_url', 'featured', 'status', 'sort_order'],
  blank: () => ({ title: '', slug: '', organisation: '', category: 'Professional', period: '', is_current: false, description: '', skills: [], logo_url: '', link_url: '', featured: false, status: 'draft', sort_order: 0 }),
  loadContext: async () => {
    const [categories, skills] = await Promise.all([distinct('experiences', 'category', EXPERIENCE_CATEGORIES), distinctTags('experiences', 'skills')]);
    return { categories, skills };
  },
  validate: form => linkCheck(commonChecks(form, 'title'), 'link_url', form.link_url),
  toPayload: form => ({
    ...commonPayload(form, 'title'), organisation: form.organisation.trim(), category: form.category.trim() || 'Professional',
    period: form.period.trim(), is_current: Boolean(form.is_current), description: form.description.trim(), skills: form.skills,
    logo_url: nil(form.logo_url), link_url: nil(form.link_url),
  }),
  Form: ({ form, set, errors, ctx, setTitle, setSlug }) => <>
    <section className="adm-card">
      <h2>Details</h2>
      <TitleSlug label="Role" placeholder="e.g. Founder & Software Developer" titleKey="title" prefix="ID: " {...{ form, errors, setTitle, setSlug }} />
      <Field label="Organisation"><input value={form.organisation} onChange={event => set('organisation', event.target.value)} placeholder="e.g. Omni Systems Technology" /></Field>
      <div className="adm-two">
        <CreatableSelect label="Category" value={form.category} options={asOptions([...new Set([...(ctx.categories || EXPERIENCE_CATEGORIES), form.category].filter(Boolean))])} onChange={value => set('category', value)} onCreate={keepNew} hint="A filter on the Work page." />
        <Field label="Period" hint="Shown as written."><input value={form.period} onChange={event => set('period', event.target.value)} placeholder="e.g. January 2026 — Present" /></Field>
      </div>
      <Switch label="Current role" hint="Marks the card as current." checked={form.is_current} onChange={value => set('is_current', value)} />
      <Field label="Short description" hint={`${form.description.length}/240 · shown on the card`}><textarea rows={3} value={form.description} onChange={event => set('description', event.target.value)} maxLength={240} /></Field>
      <TagInput label="Skills" value={form.skills} onChange={value => set('skills', value)} placeholder="Next.js, Leadership…" suggestions={asOptions(ctx.skills || [])} hint="The first two show on the card." />
    </section>
    <section className="adm-card">
      <h2>Logo & link</h2>
      <UploadField label="Logo or image" bucket="covers" value={form.logo_url} onChange={value => set('logo_url', value)} folder={`experiences/${form.slug}`} size={IMAGE_SIZES.logo} />
      <Field label="Link" error={errors.link_url} hint="Optional: the organisation's website."><input type="url" value={form.link_url || ''} onChange={event => set('link_url', event.target.value)} placeholder="https://" aria-invalid={!!errors.link_url} /></Field>
    </section>
  </>,
  Preview: ({ form }) => <div className="adm-preview-card">
    <div className="adm-preview-media">{form.logo_url ? <SiteImg src={form.logo_url} alt="" /> : <span>{initialsOf(form.organisation || form.title)}</span>}<i>{form.category}</i></div>
    <div className="adm-preview-body"><small>{form.organisation || 'Organisation'}</small><b>{form.title || 'Untitled role'}</b><p>{form.description || 'Description appears here.'}</p></div>
    <div className="adm-preview-foot"><span className={`adm-price ${form.is_current ? 'is-free' : 'is-soon'}`}>{form.period || (form.is_current ? 'Current' : 'Period')}</span></div>
  </div>,
  row: {
    thumb: row => ({ img: row.logo_url, text: row.organisation || row.title }),
    sub: row => row.organisation || row.slug,
    group: row => row.category,
    price: row => ({ kind: row.is_current ? 'free' : 'soon', label: row.period || (row.is_current ? 'Current' : '—') }),
  },
  search: row => `${row.title} ${row.slug} ${row.organisation} ${row.category} ${(row.skills || []).join(' ')}`,
  publicPath: row => `/experience/${row.slug}`,
};

const achievements = {
  key: 'achievements', seo: 'achievements', site: 'portfolio', table: 'achievements', label: 'Achievements', singular: 'achievement', titleKey: 'title',
  groupHeader: 'Category', priceHeader: 'Year',
  columns: ['title', 'slug', 'organisation', 'category', 'year', 'description', 'cover_url', 'link_url', 'featured', 'status', 'sort_order'],
  blank: () => ({ title: '', slug: '', organisation: '', category: 'Academic', year: '', description: '', cover_url: '', link_url: '', featured: false, status: 'draft', sort_order: 0 }),
  loadContext: async () => ({ categories: await distinct('achievements', 'category', ACHIEVEMENT_CATEGORIES) }),
  validate: form => {
    const errors = linkCheck(commonChecks(form, 'title'), 'link_url', form.link_url);
    if (form.year.trim() && !/^\d{4}$/.test(form.year.trim())) errors.year = 'Use a four-digit year, or leave it empty.';
    return errors;
  },
  toPayload: form => ({
    ...commonPayload(form, 'title'), organisation: form.organisation.trim(), category: form.category.trim() || 'Academic',
    year: form.year.trim(), description: form.description.trim(), cover_url: nil(form.cover_url), link_url: nil(form.link_url),
  }),
  Form: ({ form, set, errors, ctx, setTitle, setSlug }) => <>
    <section className="adm-card">
      <h2>Details</h2>
      <TitleSlug label="Title" placeholder="e.g. Dean's List" titleKey="title" prefix="ID: " {...{ form, errors, setTitle, setSlug }} />
      <Field label="Awarded by" hint="Organisation, school or context."><input value={form.organisation} onChange={event => set('organisation', event.target.value)} placeholder="e.g. Multimedia University" /></Field>
      <div className="adm-two">
        <CreatableSelect label="Category" value={form.category} options={asOptions([...new Set([...(ctx.categories || ACHIEVEMENT_CATEGORIES), form.category].filter(Boolean))])} onChange={value => set('category', value)} onCreate={keepNew} hint="A filter on the Work page." />
        <Field label="Year" error={errors.year} hint="Optional."><input inputMode="numeric" value={form.year} onChange={event => set('year', event.target.value)} placeholder="2026" maxLength={4} aria-invalid={!!errors.year} /></Field>
      </div>
      <Field label="Short description" hint={`${form.description.length}/240 · shown on the card`}><textarea rows={3} value={form.description} onChange={event => set('description', event.target.value)} maxLength={240} /></Field>
    </section>
    <section className="adm-card">
      <h2>Image & link</h2>
      <UploadField label="Image (certificate, photo…)" bucket="covers" value={form.cover_url} onChange={value => set('cover_url', value)} folder={`achievements/${form.slug}`} size={IMAGE_SIZES.wideCover} />
      <Field label="Link" error={errors.link_url} hint="Optional: a post or page about it."><input type="url" value={form.link_url || ''} onChange={event => set('link_url', event.target.value)} placeholder="https://" aria-invalid={!!errors.link_url} /></Field>
    </section>
  </>,
  Preview: ({ form }) => <div className="adm-preview-card">
    <div className="adm-preview-media">{form.cover_url ? <SiteImg src={form.cover_url} alt="" /> : <span>{form.year || initialsOf(form.title)}</span>}<i>{form.category}</i></div>
    <div className="adm-preview-body"><small>{form.organisation || 'Awarded by'}</small><b>{form.title || 'Untitled achievement'}</b><p>{form.description || 'Description appears here.'}</p></div>
  </div>,
  row: {
    thumb: row => ({ img: row.cover_url, text: row.title }),
    sub: row => row.organisation || row.slug,
    group: row => row.category,
    price: row => ({ kind: 'soon', label: row.year || '—' }),
  },
  search: row => `${row.title} ${row.slug} ${row.organisation} ${row.category} ${row.year}`,
  publicPath: row => `/achievements/${row.slug}`,
};

// ---------------------------------------------------------------------------
// Portfolio About page: one row per section. The kind decides which fields show.
// ---------------------------------------------------------------------------
const ABOUT_KINDS = {
  hero: { label: 'Hero', hint: 'The top of the page: title, one paragraph and up to four stats.', body: 'Intro paragraph', itemsLabel: 'Stats',
    fields: [['title', 'Value', '12+'], ['meta', 'Label', 'Ventures explored']], add: 'Add stat', max: 4 },
  text: { label: 'Text', hint: 'A heading and a few paragraphs.', body: 'Paragraphs', bodyHint: 'Leave a blank line between paragraphs.', fields: null },
  facts: { label: 'Facts', hint: 'Short label and value rows, e.g. Based in — Cyberjaya.', body: 'Intro (optional)', itemsLabel: 'Facts',
    fields: [['title', 'Label', 'Based in'], ['text', 'Value', 'Cyberjaya, Selangor, Malaysia']], add: 'Add fact' },
  timeline: { label: 'Timeline', hint: 'Dated steps: education, roles, milestones.', body: 'Intro (optional)', itemsLabel: 'Steps',
    fields: [['meta', 'Period', '2024 — Present'], ['title', 'Title', 'Multimedia University (MMU)'], ['subtitle', 'Subtitle', 'Bachelor of Information Technology'], ['text', 'Description', '', true]], add: 'Add step' },
  list: { label: 'List', hint: 'Numbered points with a short description: skills areas, principles…', body: 'Intro (optional)', itemsLabel: 'Points',
    fields: [['title', 'Title', 'Clarity over complexity'], ['text', 'Description', '', true]], add: 'Add point' },
};

// Repeatable rows for a section's items, with move and remove.
// A field is [key, label, placeholder, long, type]; type 'image' gives an upload (stored in covers/<folder>).
function ItemsField({ kind, config: given, value, onChange, folder = 'items' }) {
  const config = given || ABOUT_KINDS[kind];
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

const cleanItems = (kind, items) => {
  const keys = ABOUT_KINDS[kind]?.fields?.map(([key]) => key) || [];
  return items.map(item => Object.fromEntries(keys.map(key => [key, String(item[key] || '').trim()]).filter(([, v]) => v))).filter(item => item.title || item.text);
};

const about = {
  key: 'about', site: 'portfolio', table: 'about_sections', label: 'About page', singular: 'section', titleKey: 'title',
  groupHeader: 'Kind', priceHeader: 'Items',
  columns: ['title', 'slug', 'kind', 'eyebrow', 'body', 'items', 'featured', 'status', 'sort_order'],
  blank: () => ({ title: '', slug: '', kind: 'text', eyebrow: '', body: '', items: [], featured: false, status: 'draft', sort_order: 0 }),
  fromRow: row => ({ items: Array.isArray(row?.items) ? row.items : [] }),
  validate: form => {
    const errors = commonChecks(form, 'title');
    if (ABOUT_KINDS[form.kind]?.fields && form.kind !== 'hero' && !cleanItems(form.kind, form.items).length) errors.items = 'Add at least one item.';
    return errors;
  },
  toPayload: form => ({
    title: form.title.trim(), slug: form.slug.trim(), kind: form.kind, eyebrow: form.eyebrow.trim(), body: form.body.trim(),
    items: cleanItems(form.kind, form.items), featured: Boolean(form.featured), status: form.status, sort_order: int(form.sort_order) || 0,
  }),
  Form: ({ form, set, errors, setTitle, setSlug }) => {
    const config = ABOUT_KINDS[form.kind] || ABOUT_KINDS.text;
    return <>
      <section className="adm-card">
        <h2>Section</h2>
        <Segmented label="Kind" value={form.kind} onChange={value => set('kind', value)} options={Object.entries(ABOUT_KINDS).map(([value, k]) => [value, k.label])} />
        <p className="adm-note">{config.hint}</p>
        <Field label="Small label" hint="Shown above the title and as the section's tab, e.g. Journey."><input value={form.eyebrow} onChange={event => set('eyebrow', event.target.value)} placeholder="e.g. Journey" maxLength={40} /></Field>
        <TitleSlug label="Title" placeholder="e.g. An unconventional path into *technology.*" titleKey="title" prefix="#" {...{ form, errors, setTitle, setSlug }} />
        <p className="adm-note">Wrap words in *asterisks* for the italic accent.</p>
        <Field label={config.body} hint={config.bodyHint}><textarea rows={form.kind === 'text' ? 8 : 3} value={form.body} onChange={event => set('body', event.target.value)} /></Field>
      </section>
      {config.fields && <section className="adm-card">
        <h2>{config.itemsLabel}</h2>
        {errors.items && <p className="adm-error" role="alert">{errors.items}</p>}
        <ItemsField kind={form.kind} value={form.items} onChange={value => set('items', value)} />
      </section>}
    </>;
  },
  Preview: ({ form }) => <div className="adm-preview-card">
    <div className="adm-preview-body"><small>{form.eyebrow || 'Label'}</small><b>{(form.title || 'Untitled section').replace(/\*/g, '')}</b><p>{form.body.split(/\n\s*\n/)[0] || `${cleanItems(form.kind, form.items).length} items`}</p></div>
    <div className="adm-preview-foot"><span className="adm-price is-soon">{ABOUT_KINDS[form.kind]?.label}</span></div>
  </div>,
  row: {
    thumb: row => ({ text: row.eyebrow || row.title }),
    sub: row => `#${row.slug}${row.eyebrow ? ` · ${row.eyebrow}` : ''}`,
    group: row => ABOUT_KINDS[row.kind]?.label || row.kind,
    price: row => ({ kind: 'soon', label: ABOUT_KINDS[row.kind]?.fields ? String((row.items || []).length) : '—' }),
  },
  search: row => `${row.title} ${row.slug} ${row.eyebrow} ${row.kind} ${row.body}`,
  publicPath: row => `/about#${row.slug}`,
};

// ---------------------------------------------------------------------------
// Portfolio resume builder. Contact details and summary are typed in; experience, projects,
// achievements and skills are picked from the site's own content. The featured published resume is shown at /resume.
// ---------------------------------------------------------------------------
const EDUCATION_CONFIG = { itemsLabel: 'Education', add: 'Add education',
  fields: [['meta', 'Period', '2024 — Present'], ['title', 'Qualification', 'Bachelor of Information Technology'], ['subtitle', 'Institution', 'Multimedia University (MMU)'], ['text', 'Details (one per line)', "Dean's List", true]] };
const ADDITIONAL_CONFIG = { itemsLabel: 'Rows', add: 'Add row',
  fields: [['title', 'Label', 'Languages'], ['text', 'Value', 'Malay (native), English']] };

// Picks items from a table in a chosen order. With bullets, each picked item gets its own resume bullet points.
function PickField({ label, hint, options, value, onChange, bullets = false }) {
  const byKey = new Map(options.map(option => [option.slug, option]));
  const picked = value.map(entry => (typeof entry === 'string' ? { slug: entry } : entry));
  const emit = next => onChange(bullets ? next : next.map(entry => entry.slug));
  const move = (index, step) => { const next = [...picked]; const [item] = next.splice(index, 1); next.splice(index + step, 0, item); emit(next); };
  const remaining = options.filter(option => !picked.some(entry => entry.slug === option.slug));
  return <div className="adm-items">
    <div className="adm-items-head"><span>{label}</span><small>{picked.length} picked</small></div>
    {hint && <p className="adm-hint">{hint}</p>}
    {picked.map((entry, index) => {
      const option = byKey.get(entry.slug);
      return <div className="adm-item" key={entry.slug}>
        <div className="adm-item-bar">
          <b>{String(index + 1).padStart(2, '0')}</b>
          <span className="adm-pick-name">{option ? option.label : `${entry.slug} (not found)`}{option?.draft && <em> · draft, hidden on the site</em>}</span>
          <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Move up">↑</button>
          <button type="button" onClick={() => move(index, 1)} disabled={index === picked.length - 1} aria-label="Move down">↓</button>
          <button type="button" onClick={() => emit(picked.filter((_, i) => i !== index))} aria-label="Remove">Remove</button>
        </div>
        {option?.sub && <small className="adm-pick-sub">{option.sub}</small>}
        {bullets && <LinesField label="Bullet points for this resume" value={entry.bullets || []} onChange={lines => emit(picked.map((e, i) => (i === index ? { ...e, bullets: lines } : e)))}
          placeholder={option?.description || 'What you did and achieved, one point per line.'} hint="One point per line. Empty: the short description is used." />}
      </div>;
    })}
    {remaining.length > 0 && <select className="adm-pick-add" value="" onChange={event => { if (event.target.value) emit([...picked, bullets ? { slug: event.target.value, bullets: [] } : { slug: event.target.value }]); }}>
      <option value="">+ Add {label.toLowerCase()}…</option>
      {remaining.map(option => <option key={option.slug} value={option.slug}>{option.label}{option.draft ? ' (draft)' : ''}</option>)}
    </select>}
  </div>;
}

// Skills as toggles, grouped by category like the resume shows them.
function SkillPicker({ options, value, onChange }) {
  const groups = new Map();
  for (const option of options) groups.set(option.group, [...(groups.get(option.group) || []), option]);
  const toggle = slug => onChange(value.includes(slug) ? value.filter(s => s !== slug) : [...value, slug]);
  return <div className="adm-items">
    <div className="adm-items-head"><span>Skills</span><small>{value.length} picked</small></div>
    <p className="adm-hint">Click to add or remove. The resume groups them by category.</p>
    {[...groups].map(([group, list]) => <div className="adm-skill-group" key={group}>
      <small>{group}</small>
      <div>{list.map(option => <button type="button" key={option.slug} className={value.includes(option.slug) ? 'is-on' : ''} aria-pressed={value.includes(option.slug)} onClick={() => toggle(option.slug)}>{option.label}</button>)}</div>
    </div>)}
  </div>;
}

async function resumeOptions() {
  const [exp, proj, ach, skill] = await Promise.all([
    supabase.from('experiences').select('slug,title,organisation,period,description,status').order('sort_order'),
    supabase.from('projects').select('slug,name,category,description,status').order('sort_order'),
    supabase.from('achievements').select('slug,title,organisation,year,status').order('sort_order'),
    supabase.from('skills').select('slug,name,primary_category,status').order('primary_category').order('sort_order'),
  ]);
  const draft = row => row.status !== 'published';
  return {
    experiences: (exp.data || []).map(r => ({ slug: r.slug, label: `${r.title} — ${r.organisation}`, sub: r.period, description: r.description, draft: draft(r) })),
    projects: (proj.data || []).map(r => ({ slug: r.slug, label: r.name, sub: r.category, description: r.description, draft: draft(r) })),
    achievements: (ach.data || []).map(r => ({ slug: r.slug, label: `${r.title} — ${r.organisation}${r.year ? `, ${r.year}` : ''}`, draft: draft(r) })),
    skills: (skill.data || []).map(r => ({ slug: r.slug, label: r.name, group: r.primary_category, draft: draft(r) })),
  };
}

const cleanEntries = list => list.map(entry => ({ slug: entry.slug, bullets: (entry.bullets || []).map(b => b.trim()).filter(Boolean) }));
const cleanRows = (config, list) => {
  const keys = config.fields.map(([key]) => key);
  return list.map(item => Object.fromEntries(keys.map(key => [key, String(item[key] || '').trim()]).filter(([, v]) => v))).filter(item => Object.keys(item).length > 0);
};

const resumes = {
  key: 'resumes', site: 'portfolio', table: 'resumes', label: 'Resume', singular: 'resume', titleKey: 'title',
  groupHeader: 'Contents', priceHeader: 'Shown',
  columns: ['title', 'slug', 'full_name', 'headline', 'location', 'email', 'phone', 'website', 'linkedin', 'github', 'summary', 'experiences', 'projects', 'achievements', 'skills', 'education', 'additional', 'pdf_url', 'featured', 'status', 'sort_order'],
  blank: () => ({ title: '', slug: '', full_name: '', headline: '', location: '', email: '', phone: '', website: '', linkedin: '', github: '', summary: '',
    experiences: [], projects: [], achievements: [], skills: [], education: [], additional: [], pdf_url: '', featured: false, status: 'draft', sort_order: 0 }),
  fromRow: row => ({
    experiences: Array.isArray(row?.experiences) ? row.experiences : [], projects: Array.isArray(row?.projects) ? row.projects : [],
    education: Array.isArray(row?.education) ? row.education : [], additional: Array.isArray(row?.additional) ? row.additional : [],
  }),
  loadContext: resumeOptions,
  validate: form => {
    const errors = commonChecks(form, 'title');
    if (!form.full_name.trim()) errors.full_name = 'Add the name shown on the resume.';
    for (const key of ['website', 'linkedin', 'github']) linkCheck(errors, key, form[key]);
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = 'Check the email address.';
    return errors;
  },
  toPayload: form => ({
    ...commonPayload(form, 'title'), full_name: form.full_name.trim(), headline: form.headline.trim(), location: form.location.trim(),
    email: form.email.trim(), phone: form.phone.trim(), website: nil(form.website), linkedin: nil(form.linkedin), github: nil(form.github),
    summary: form.summary.trim(), experiences: cleanEntries(form.experiences), projects: cleanEntries(form.projects),
    achievements: form.achievements, skills: form.skills, education: cleanRows(EDUCATION_CONFIG, form.education),
    additional: cleanRows(ADDITIONAL_CONFIG, form.additional), pdf_url: nil(form.pdf_url),
  }),
  Form: ({ form, set, errors, ctx, setTitle, setSlug }) => <>
    <section className="adm-card">
      <h2>Resume</h2>
      <p className="adm-note">Fill in the details, then pick what to include from your projects, experience, achievements and skills. Switch on <b>Featured</b> (right) to show this resume at /resume; if several are featured, the one with the lowest position wins.</p>
      <TitleSlug label="Name of this resume" placeholder="e.g. Software Developer — October 2026" titleKey="title" prefix="ID: " {...{ form, errors, setTitle, setSlug }} />
    </section>
    <section className="adm-card">
      <h2>Header</h2>
      <Field label="Full name" error={errors.full_name}><input value={form.full_name} onChange={event => set('full_name', event.target.value)} placeholder="Muhammad Yusuf Aiman bin Mohamad Salleh" aria-invalid={!!errors.full_name} /></Field>
      <Field label="Headline" hint="The line under your name."><input value={form.headline} onChange={event => set('headline', event.target.value)} placeholder="Full-Stack Developer · Software Engineer" /></Field>
      <div className="adm-two">
        <Field label="Location"><input value={form.location} onChange={event => set('location', event.target.value)} placeholder="Cyberjaya, Selangor, Malaysia" /></Field>
        <Field label="Email" error={errors.email}><input type="email" value={form.email} onChange={event => set('email', event.target.value)} aria-invalid={!!errors.email} /></Field>
      </div>
      <div className="adm-two">
        <Field label="Phone" hint="Optional. Shown publicly."><input type="tel" value={form.phone} onChange={event => set('phone', event.target.value)} /></Field>
        <Field label="Website" error={errors.website}><input type="url" value={form.website || ''} onChange={event => set('website', event.target.value)} placeholder="https://yusufaiman.me" aria-invalid={!!errors.website} /></Field>
      </div>
      <div className="adm-two">
        <Field label="LinkedIn" error={errors.linkedin}><input type="url" value={form.linkedin || ''} onChange={event => set('linkedin', event.target.value)} placeholder="https://www.linkedin.com/in/…" aria-invalid={!!errors.linkedin} /></Field>
        <Field label="GitHub" error={errors.github}><input type="url" value={form.github || ''} onChange={event => set('github', event.target.value)} placeholder="https://github.com/…" aria-invalid={!!errors.github} /></Field>
      </div>
      <Field label="Summary" hint={`${form.summary.length} characters · 3–5 sentences reads best`}><textarea rows={5} value={form.summary} onChange={event => set('summary', event.target.value)} /></Field>
    </section>
    <section className="adm-card">
      <h2>Experience</h2>
      <PickField label="Experience" bullets options={ctx.experiences || []} value={form.experiences} onChange={value => set('experiences', value)} hint="From Portfolio → Experience. Add bullet points written for this resume." />
    </section>
    <section className="adm-card">
      <h2>Projects</h2>
      <PickField label="Projects" bullets options={ctx.projects || []} value={form.projects} onChange={value => set('projects', value)} hint="From Portfolio → Projects. Each links to its case study on the site." />
    </section>
    <section className="adm-card">
      <h2>Education</h2>
      <ItemsField config={EDUCATION_CONFIG} value={form.education} onChange={value => set('education', value)} />
    </section>
    <section className="adm-card">
      <h2>Skills</h2>
      <SkillPicker options={ctx.skills || []} value={form.skills} onChange={value => set('skills', value)} />
    </section>
    <section className="adm-card">
      <h2>Achievements</h2>
      <PickField label="Achievements" options={ctx.achievements || []} value={form.achievements} onChange={value => set('achievements', value)} hint="From Portfolio → Achievements." />
    </section>
    <section className="adm-card">
      <h2>Additional</h2>
      <ItemsField config={ADDITIONAL_CONFIG} value={form.additional} onChange={value => set('additional', value)} />
    </section>
    <section className="adm-card">
      <h2>PDF</h2>
      <UploadField label="Your own PDF (optional)" bucket="downloads" kind="file" value={form.pdf_url} onChange={value => set('pdf_url', value)} folder={`resumes/${form.slug}`} />
      <p className="adm-note">Leave empty and the Download button saves the page itself as a clean A4 PDF.</p>
    </section>
  </>,
  Preview: ({ form }) => <div className="adm-preview-card">
    <div className="adm-preview-body"><small>{form.headline || 'Headline'}</small><b>{form.full_name || 'Your name'}</b><p>{form.summary || 'Summary appears here.'}</p></div>
    <div className="adm-preview-foot"><span className="adm-price is-soon">{form.experiences.length} roles · {form.projects.length} projects · {form.skills.length} skills</span></div>
  </div>,
  row: {
    thumb: row => ({ text: row.full_name || row.title }),
    sub: row => row.headline || row.slug,
    group: row => `${(row.experiences || []).length} roles · ${(row.projects || []).length} projects`,
    price: row => ({ kind: row.featured && row.status === 'published' ? 'free' : 'soon', label: row.featured && row.status === 'published' ? 'On /resume' : '—' }),
  },
  search: row => `${row.title} ${row.slug} ${row.full_name} ${row.headline}`,
  publicPath: () => '/resume',
};

export const GROUPS = [
  { key: 'hub', label: 'Hub', entities: ['resources', 'courses', 'apps', 'services'] },
  { key: 'portfolio', label: 'Portfolio', entities: ['projects', 'experiences', 'skills', 'achievements', 'about', 'resumes', 'updates'] },
];

export const ENTITIES = { resources, courses, apps, services, projects, experiences, skills, achievements, about, resumes, updates };

/** What a project row's page is still missing (empty when the page is complete). Used by the dashboard. */
export const projectPageGaps = row => detailGaps(readDetails(row.details));

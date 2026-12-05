// Hub items an article can sell: resources (ebooks…), courses, apps and services, in one shape.
// The portfolio builds the same cards from the same tables (WEBSITE-YUSUF-AIMAN/src/lib/blog.ts).
import { supabase } from '../../lib/supabase';
import { SITES } from '../../lib/sites';

export const PRODUCT_TYPES = {
  resource: { label: 'Resource', table: 'products', path: slug => `/resources/${slug}` },
  course: { label: 'Course', table: 'courses', path: slug => `/courses/${slug}` },
  app: { label: 'App', table: 'apps', path: slug => `/apps/${slug}` },
  service: { label: 'Service', table: 'services', path: (slug, row) => `/services/${DIVISION_SLUG[row?.division] || row?.division || 'website-development'}/${slug}` },
};
const DIVISION_SLUG = { web: 'website-development', 'web-applications': 'web-applications', desktop: 'desktop-software', mobile: 'mobile-applications' };

const money = (value, currency = 'MYR') => (Number(value) > 0 ? `${currency === 'MYR' ? 'RM' : `${currency} `}${Number(value).toLocaleString('en-MY', { maximumFractionDigits: 2 })}` : '');

function shape(type, row) {
  const base = { type, slug: row.slug, key: `${type}:${row.slug}`, status: row.status };
  switch (type) {
    case 'resource': return { ...base, title: row.title, kind: row.type || 'Resource', text: row.description, image: row.cover_url, price: Number(row.price) > 0 ? money(row.price, row.currency) : row.file_url ? 'Free' : 'Coming soon', url: SITES.hub.url + PRODUCT_TYPES.resource.path(row.slug) };
    case 'course': return { ...base, title: row.title, kind: `${row.level || ''} course`.trim(), text: row.description, image: row.cover_url, price: money(row.price, row.currency) || 'Free', url: SITES.hub.url + PRODUCT_TYPES.course.path(row.slug) };
    case 'app': return { ...base, title: row.name, kind: `${row.category || 'App'}`, text: row.description, image: row.logo_url, price: row.availability === 'available' ? 'Available' : 'Coming soon', url: SITES.hub.url + PRODUCT_TYPES.app.path(row.slug) };
    case 'service': return { ...base, title: row.name, kind: 'Service', text: row.short_description || row.overview, image: row.cover_url, price: Number(row.price_from) > 0 ? `From ${money(row.price_from, row.currency)}` : 'Get a quote', url: SITES.hub.url + PRODUCT_TYPES.service.path(row.slug, row) };
    default: return base;
  }
}

let cache = null;
/** Every hub item, published first. Cached for the session; pass fresh to reload. */
export async function loadCatalog(fresh = false) {
  if (cache && !fresh) return cache;
  cache = (async () => {
    const lists = await Promise.all(Object.entries(PRODUCT_TYPES).map(async ([type, def]) => {
      const { data, error } = await supabase.from(def.table).select('*').order('sort_order').limit(500);
      return error ? [] : data.map(row => shape(type, row));
    }));
    return lists.flat().sort((a, b) => (a.status === b.status ? 0 : a.status === 'published' ? -1 : 1));
  })();
  return cache;
}

export const findItem = (items, type, slug) => items?.find(item => item.type === type && item.slug === slug) || null;

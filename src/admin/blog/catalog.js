// What an article, newsletter or item page can point readers to: the website's products, services and portfolio
// projects (Website group, tables web_products, web_services and web_projects), in one shape. The website draws the same cards from the same rows
// (components/content/Markdown.tsx there): `:::product {type="product" slug="…"} :::`.
import { supabase } from '../../lib/supabase';
import { SITES } from '../../lib/sites';

export const PRODUCT_TYPES = {
  product: { label: 'Product', table: 'web_products' },
  service: { label: 'Service', table: 'web_services' },
  project: { label: 'Portfolio', table: 'web_projects' },
};

const rm = n => `RM${Number(n || 0).toLocaleString('en-MY')}`;
const STAGE = { concept: 'Concept', planning: 'Planning', design: 'Design', development: 'In development', 'internal-testing': 'Internal testing', beta: 'Beta', live: 'Live' };

function shape(type, row) {
  const base = { type, slug: row.slug, key: `${type}:${row.slug}`, status: row.status };
  if (type === 'project') {
    return { ...base, title: row.name, kind: row.client || (row.kind === 'omni' ? 'In-house project' : 'Client project'), text: row.summary, image: row.image_url || null,
      price: 'Case study', url: `${SITES.website.url}/portfolio/${row.slug}` };
  }
  if (type === 'service') {
    return { ...base, title: row.name, kind: row.code ? `Service · ${row.code}` : 'Service', text: row.scope, image: row.cover_url || null,
      price: `From ${rm(row.price_from)}`, url: `${SITES.website.url}/services/${row.division}/${row.slug}` };
  }
  return { ...base, title: row.name, kind: row.kind || 'Product', text: row.positioning, image: row.logo_url || null,
    price: STAGE[row.stage] || row.stage || '', url: row.has_page ? `${SITES.website.url}/products/${row.slug}` : row.url || `${SITES.website.url}/products` };
}

let cache = null;
/** Every product, service and project, published first. Cached for the session; pass fresh to reload. */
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

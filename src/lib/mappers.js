// Database row → UI shape, shared with the hub (src/lib/catalog.js there). Used by the live previews.
const num = value => (value === null || value === undefined ? undefined : Number(value));
const opt = value => (value === null ? undefined : value);

export function productFromRow(row) {
  return {
    id: row.id, slug: row.slug, title: row.title, type: row.type, category: row.category,
    description: row.description, mark: opt(row.mark), tone: opt(row.tone), tags: row.tags || [],
    coverImage: opt(row.cover_url), fileUrl: opt(row.file_url), fileType: opt(row.file_type),
    downloadName: opt(row.download_name), pages: opt(row.pages), price: num(row.price),
    currency: row.currency || 'MYR', buyUrl: opt(row.buy_url), featured: Boolean(row.featured),
    status: row.status, sortOrder: row.sort_order,
  };
}

export function courseFromRow(row) {
  return {
    id: row.id, slug: row.slug, title: row.title, level: row.level, description: row.description,
    topics: row.topics || [], coverImage: opt(row.cover_url), price: num(row.price),
    currency: row.currency || 'MYR', buyUrl: opt(row.buy_url), featured: Boolean(row.featured),
    status: row.status, sortOrder: row.sort_order,
  };
}

export function appFromRow(row) {
  return {
    id: row.id, slug: row.slug, name: row.name, description: row.description, category: row.category,
    logo: opt(row.logo_url), status: row.availability, downloadUrl: opt(row.app_url),
    featured: Boolean(row.featured), publishStatus: row.status, sortOrder: row.sort_order,
  };
}

export function serviceFromRow(row) {
  return {
    id: row.id, code: row.code, slug: row.slug, division: row.division, name: row.name,
    shortDescription: row.short_description, overview: row.overview,
    capabilities: row.capabilities || [], deliverables: row.deliverables || [],
    suitableFor: row.suitable_for || [], scopeConsiderations: row.scope_considerations || [],
    relatedServices: row.related_services || [], coverImage: opt(row.cover_url), priceFrom: num(row.price_from), currency: row.currency || 'MYR',
    featured: Boolean(row.featured), status: row.status, sortOrder: row.sort_order,
  };
}

export function divisionFromRow(row) {
  return { id: row.id, code: row.code, name: row.name, shortName: row.short_name || row.name, slug: row.slug, description: row.description, sortOrder: row.sort_order };
}

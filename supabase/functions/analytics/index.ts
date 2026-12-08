// Google Analytics 4 for omnisystems.my, read-only, for the admin's Audience page. Admins only.
//   POST { action: 'report', days } → users (and the period before), new vs returning, age, gender, interests,
//                                    countries, cities, channels, sources, devices, languages and key events
//   POST { action: 'status' }       → whether it is set up
//
// GA4 only counts visitors who accepted the cookie banner on the site. Age, gender and interests come from Google
// signals (turned on in the GA4 property) and only for visitors Google knows; small groups are withheld.
// Set up once (see the Audience page for the steps):
//   GA4_PROPERTY_ID       the numeric property id (Admin → Property details), not the G- measurement id
//   GA_SERVICE_ACCOUNT    a service-account JSON key, added in GA4 → Admin → Property access management as Viewer.
//                         Falls back to GSC_SERVICE_ACCOUNT, so the Search Console key can do both.
import { env, json, cors, requireAdmin, serviceClient } from '../_shared/util.ts';
import { readServiceKey, serviceToken } from '../_shared/service-account.ts';

const SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';

class SetupError extends Error {
  setup: string;
  constructor(message: string, setup: string) { super(message); this.setup = setup; }
}

interface Report { dimensionHeaders?: { name: string }[]; metricHeaders?: { name: string }[]; rows?: { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] }[] }

async function call(token: string, property: string, method: 'runReport' | 'runRealtimeReport', body: Record<string, unknown>): Promise<Report> {
  const res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${property}:${method}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message: string = data.error?.message || `Google Analytics answered ${res.status}.`;
    const reason = (data.error?.details || []).map((d: any) => d?.reason).find(Boolean);
    if (reason === 'SERVICE_DISABLED' || /has not been used in project|is disabled/i.test(message)) throw new SetupError('The Google Analytics Data API is not enabled in the Google Cloud project.', 'api');
    if (res.status === 403) throw new SetupError(message, 'permission');
    if (res.status === 404 || /property/i.test(message) && res.status === 400) throw new SetupError(message, 'property');
    throw new Error(message);
  }
  return data;
}

// One row per dimension value: { key, ...metrics }, for the first date range only.
function rows(report: Report, key: string) {
  const metrics = (report.metricHeaders || []).map(m => m.name);
  const dims = (report.dimensionHeaders || []).map(d => d.name);
  const rangeAt = dims.indexOf('dateRange');
  return (report.rows || [])
    .filter(r => rangeAt < 0 || r.dimensionValues?.[rangeAt]?.value === 'date_range_0')
    .map(r => {
      const out: Record<string, string | number> = { [key]: r.dimensionValues?.[0]?.value ?? '' };
      metrics.forEach((m, i) => { out[m] = Number(r.metricValues?.[i]?.value || 0); });
      return out;
    });
}

// Totals for the two date ranges: { now, before }.
function totals(report: Report) {
  const metrics = (report.metricHeaders || []).map(m => m.name);
  const pick = (range: string) => {
    const row = (report.rows || []).find(r => (r.dimensionValues?.[0]?.value ?? 'date_range_0') === range);
    return Object.fromEntries(metrics.map((m, i) => [m, Number(row?.metricValues?.[i]?.value || 0)]));
  };
  return { now: pick('date_range_0'), before: pick('date_range_1') };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { ok: false, error: 'Use POST.' }, 405);
  if (!(await requireAdmin(req, serviceClient()))) return json(req, { ok: false, error: 'Admins only.' }, 401);

  const body = await req.json().catch(() => ({}));
  const key = readServiceKey('GA_SERVICE_ACCOUNT', 'GSC_SERVICE_ACCOUNT');
  const property = env('GA4_PROPERTY_ID').replace(/^properties\//, '');
  if (!key) return json(req, { ok: false, setup: 'key', error: 'No service-account key is set.' });
  if (!/^\d+$/.test(property)) return json(req, { ok: false, setup: 'property', email: key.client_email, error: 'GA4_PROPERTY_ID is not set.' });
  if (body.action === 'status') return json(req, { ok: true, property, email: key.client_email });

  const days = Math.max(1, Math.min(365, Number(body.days) || 28));
  const range = { startDate: `${days - 1}daysAgo`, endDate: 'today' };
  const before = { startDate: `${2 * days - 1}daysAgo`, endDate: `${days}daysAgo` };
  const users = [{ name: 'activeUsers' }];
  const top = (dimension: string, limit: number, metric = 'activeUsers') => ({
    dateRanges: [range], dimensions: [{ name: dimension }], metrics: [{ name: metric }],
    orderBys: [{ metric: { metricName: metric }, desc: true }], limit,
  });

  try {
    const token = await serviceToken(key, SCOPE);
    const run = (b: Record<string, unknown>) => call(token, property, 'runReport', b);
    const [sum, daily, kind, age, gender, interests, countries, cities, channels, sources, devices, languages, events, live] = await Promise.all([
      run({ dateRanges: [range, before], metrics: [{ name: 'activeUsers' }, { name: 'newUsers' }, { name: 'sessions' }, { name: 'screenPageViews' }, { name: 'engagementRate' }, { name: 'averageSessionDuration' }] }),
      run({ dateRanges: [range], dimensions: [{ name: 'date' }], metrics: [...users, { name: 'newUsers' }], orderBys: [{ dimension: { dimensionName: 'date' } }], limit: 400 }),
      run(top('newVsReturning', 5)),
      run(top('userAgeBracket', 10)),
      run(top('userGender', 5)),
      run(top('brandingInterest', 15)),
      run(top('country', 15)),
      run(top('city', 15)),
      run(top('sessionDefaultChannelGroup', 10, 'sessions')),
      run(top('sessionSource', 12, 'sessions')),
      run(top('deviceCategory', 5)),
      run(top('language', 8)),
      run({ dateRanges: [range], dimensions: [{ name: 'eventName' }], metrics: [{ name: 'eventCount' }], dimensionFilter: { filter: { fieldName: 'eventName', inListFilter: { values: ['enquiry_click', 'contact_submit', 'buy_click', 'outbound_click', 'article_read', 'newsletter_signup'] } } }, limit: 10 }),
      call(token, property, 'runRealtimeReport', { metrics: users }).catch(() => ({} as Report)),
    ]);
    return json(req, {
      ok: true, property, email: key.client_email, days,
      totals: totals(sum),
      daily: rows(daily, 'date'),
      kind: rows(kind, 'kind'), age: rows(age, 'age'), gender: rows(gender, 'gender'), interests: rows(interests, 'interest'),
      countries: rows(countries, 'country'), cities: rows(cities, 'city'), channels: rows(channels, 'channel'),
      sources: rows(sources, 'source'), devices: rows(devices, 'device'), languages: rows(languages, 'language'),
      events: rows(events, 'event'), live: Number(live.rows?.[0]?.metricValues?.[0]?.value || 0),
    });
  } catch (error) {
    if (error instanceof SetupError) return json(req, { ok: false, setup: error.setup, property, email: key.client_email, error: error.message });
    return json(req, { ok: false, error: error instanceof Error ? error.message : 'Google Analytics could not be reached.' }, 502);
  }
});

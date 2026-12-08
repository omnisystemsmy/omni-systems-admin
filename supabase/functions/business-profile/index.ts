// Google Business Profile for the admin's Business page. Admins only. POST { action, ... }:
//   status                      → whether the OAuth client is set, and the connection (no tokens)
//   connect                     → { url } of Google's sign-in page (returns to business-callback)
//   places / select {location}  → the locations the Google account manages / the one to manage
//   disconnect                  → revokes the token at Google and forgets it
//   overview {days, months}     → views on Search and Maps, calls, website clicks, directions and chats per day
//                                 (and the period before), plus the words people searched on Google for the profile
//   reviews                     → reviews with the rating summary;   reply {review, comment} / unreply {review}
//   posts                       → updates on the profile;            post {summary, language, cta, url, photo} / unpost {name}
//   photos                      → photos on the profile;             photo {url, category} / unphoto {name}
// Every Google error comes back as { ok: false, setup, error } so the page can say what to do (see _shared/gbp.ts).
import { API, type Connection, GbpError, REDIRECT_URI, SCOPE, accessToken, client, google, listPlaces, loadConnection } from '../_shared/gbp.ts';
import { ADMIN_URL, cors, json, randomToken, requireAdmin, serviceClient } from '../_shared/util.ts';

const RETURN_ORIGINS = [ADMIN_URL, 'http://localhost:5180', 'http://127.0.0.1:5180'];
const CTA = ['LEARN_MORE', 'BOOK', 'ORDER', 'SHOP', 'SIGN_UP', 'CALL'];
const CATEGORIES = ['ADDITIONAL', 'COVER', 'PROFILE', 'LOGO', 'EXTERIOR', 'INTERIOR', 'PRODUCT', 'AT_WORK', 'TEAMS'];
const METRICS = {
  search_mobile: 'BUSINESS_IMPRESSIONS_MOBILE_SEARCH',
  search_desktop: 'BUSINESS_IMPRESSIONS_DESKTOP_SEARCH',
  maps_mobile: 'BUSINESS_IMPRESSIONS_MOBILE_MAPS',
  maps_desktop: 'BUSINESS_IMPRESSIONS_DESKTOP_MAPS',
  calls: 'CALL_CLICKS',
  website: 'WEBSITE_CLICKS',
  directions: 'BUSINESS_DIRECTION_REQUESTS',
  chats: 'BUSINESS_CONVERSATIONS',
} as const;
type MetricKey = keyof typeof METRICS;

// Dates in Malaysia time.
const myDate = (offset: number) => new Date(Date.now() + 8 * 3600_000 - offset * 86400_000);
const iso = (d: Date) => d.toISOString().slice(0, 10);

function publicConnection(c: Connection | null) {
  if (!c) return null;
  return {
    email: c.email, account_name: c.account_name, location: c.location, title: c.location_title,
    address: (c.location_meta as any)?.address || '', maps: (c.location_meta as any)?.maps || null,
    status: c.status, detail: c.status_detail, connected_at: c.connected_at,
  };
}

async function daily(token: string, location: string, start: Date, end: Date) {
  const q = new URLSearchParams();
  for (const m of Object.values(METRICS)) q.append('dailyMetrics', m);
  q.set('dailyRange.startDate.year', String(start.getUTCFullYear()));
  q.set('dailyRange.startDate.month', String(start.getUTCMonth() + 1));
  q.set('dailyRange.startDate.day', String(start.getUTCDate()));
  q.set('dailyRange.endDate.year', String(end.getUTCFullYear()));
  q.set('dailyRange.endDate.month', String(end.getUTCMonth() + 1));
  q.set('dailyRange.endDate.day', String(end.getUTCDate()));
  const data = await google(`${API.performance}/${location}:fetchMultiDailyMetricsTimeSeries?${q}`, token, {}, 'Performance');
  const byDate = new Map<string, Record<string, number | string>>();
  for (let d = new Date(start); d <= end; d = new Date(d.getTime() + 86400_000)) {
    const blank: Record<string, number | string> = { date: iso(d) };
    for (const k of Object.keys(METRICS)) blank[k] = 0;
    byDate.set(iso(d), blank);
  }
  const keyOf = Object.fromEntries(Object.entries(METRICS).map(([k, v]) => [v, k]));
  for (const group of data.multiDailyMetricTimeSeries || []) {
    for (const series of group.dailyMetricTimeSeries || []) {
      const key = keyOf[series.dailyMetric];
      for (const v of series.timeSeries?.datedValues || []) {
        const d = v.date;
        const day = `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
        const row = byDate.get(day);
        if (row && key) row[key] = Number(v.value || 0);
      }
    }
  }
  const rows = [...byDate.values()];
  const totals = Object.fromEntries(Object.keys(METRICS).map(k => [k, rows.reduce((s, r) => s + Number(r[k] || 0), 0)])) as Record<MetricKey, number>;
  return { rows, totals };
}

// The words people searched on Google Search or Maps before the profile showed, per month (Google rounds small
// counts to "fewer than N", returned as `below`).
async function keywords(token: string, location: string, months: number) {
  const end = myDate(0);
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() - 1); // the last complete month
  const start = new Date(end);
  start.setUTCMonth(start.getUTCMonth() - (months - 1));
  const list: { keyword: string; value: number | null; below: number | null }[] = [];
  let pageToken = '';
  for (let page = 0; page < 5; page++) {
    const q = new URLSearchParams({
      'monthlyRange.startMonth.year': String(start.getUTCFullYear()), 'monthlyRange.startMonth.month': String(start.getUTCMonth() + 1),
      'monthlyRange.endMonth.year': String(end.getUTCFullYear()), 'monthlyRange.endMonth.month': String(end.getUTCMonth() + 1),
      pageSize: '100',
    });
    if (pageToken) q.set('pageToken', pageToken);
    const data = await google(`${API.performance}/${location}/searchkeywords/impressions/monthly?${q}`, token, {}, 'Search keywords');
    for (const k of data.searchKeywordsCounts || []) {
      const v = k.insightsValue || {};
      list.push({ keyword: k.searchKeyword, value: v.value != null ? Number(v.value) : null, below: v.threshold != null ? Number(v.threshold) : null });
    }
    pageToken = data.nextPageToken || '';
    if (!pageToken) break;
  }
  return { from: `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, '0')}`, to: `${end.getUTCFullYear()}-${String(end.getUTCMonth() + 1).padStart(2, '0')}`, list };
}

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { ok: false, error: 'Use POST.' }, 405);
  const db = serviceClient();
  if (!(await requireAdmin(req, db))) return json(req, { ok: false, error: 'Admins only.' }, 401);

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || 'status');
  const configured = Boolean(client().id && client().secret);

  try {
    if (action === 'connect') {
      if (!configured) return json(req, { ok: false, setup: 'client', redirect_uri: REDIRECT_URI, error: 'The Google OAuth client is not set up yet.' });
      const origin = req.headers.get('origin') || '';
      const state = randomToken();
      const { error } = await db.from('gbp_oauth_states').insert({ state, return_to: RETURN_ORIGINS.includes(origin) ? origin : ADMIN_URL });
      if (error) throw error;
      const url = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
        client_id: client().id, redirect_uri: REDIRECT_URI, response_type: 'code', state, scope: SCOPE,
        access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true',
      })}`;
      return json(req, { ok: true, url });
    }

    let c = await loadConnection(db);

    if (action === 'status') {
      // Waiting on Google: check again, so the page moves on by itself once the project is approved.
      if (c && configured && (c.status === 'pending_access' || (c.status === 'error' && !c.location))) {
        try {
          const places = await listPlaces(await accessToken(db, c));
          const patch: Record<string, unknown> = places.length === 1
            ? { account: places[0].account, account_name: places[0].account_name, location: places[0].location, location_title: places[0].title, location_meta: { address: places[0].address, maps: places[0].maps }, status: 'connected', status_detail: null }
            : { status: places.length ? 'choose_location' : 'error', status_detail: places.length ? null : 'This Google account manages no Business Profile. Connect the account that owns it.' };
          await db.from('gbp_connection').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', 1);
          c = await loadConnection(db);
        } catch (error) {
          if (error instanceof GbpError && error.setup === 'reconnect') throw error;
          if (error instanceof GbpError) await db.from('gbp_connection').update({ status_detail: error.message }).eq('id', 1);
          c = await loadConnection(db);
        }
      }
      return json(req, { ok: true, configured, redirect_uri: REDIRECT_URI, connection: publicConnection(c) });
    }

    if (action === 'disconnect') {
      if (c) {
        await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(c.refresh_token)}`, { method: 'POST' }).catch(() => null);
        await db.from('gbp_connection').delete().eq('id', 1);
      }
      return json(req, { ok: true });
    }

    if (!c) return json(req, { ok: false, setup: configured ? 'connect' : 'client', redirect_uri: REDIRECT_URI, error: 'Google Business Profile is not connected.' });
    const token = await accessToken(db, c);

    if (action === 'places') return json(req, { ok: true, places: await listPlaces(token) });

    if (action === 'select') {
      const p = (await listPlaces(token)).find(x => x.location === body.location);
      if (!p) return json(req, { ok: false, error: 'That location is not managed by this Google account.' }, 400);
      await db.from('gbp_connection').update({ account: p.account, account_name: p.account_name, location: p.location, location_title: p.title, location_meta: { address: p.address, maps: p.maps }, status: 'connected', status_detail: null, updated_at: new Date().toISOString() }).eq('id', 1);
      return json(req, { ok: true, connection: publicConnection(await loadConnection(db)) });
    }

    if (!c.account || !c.location) return json(req, { ok: false, setup: 'location', error: 'Choose which Business Profile to manage.' });
    const v4 = `${API.v4}/${c.account}/${c.location}`;
    const ours = (name: unknown) => typeof name === 'string' && name.startsWith(`${c!.account}/${c!.location}/`) && !name.includes('..');

    switch (action) {
      case 'overview': {
        const days = Math.max(7, Math.min(180, Number(body.days) || 28));
        const months = Math.max(1, Math.min(12, Number(body.months) || 3));
        // Google publishes these a few days late; the range ends yesterday.
        const end = myDate(1);
        const start = new Date(end.getTime() - (days - 1) * 86400_000);
        const prevEnd = new Date(start.getTime() - 86400_000);
        const prevStart = new Date(prevEnd.getTime() - (days - 1) * 86400_000);
        const [now, before, words] = await Promise.all([
          daily(token, c.location, start, end),
          daily(token, c.location, prevStart, prevEnd),
          keywords(token, c.location, months),
        ]);
        return json(req, { ok: true, range: { start: iso(start), end: iso(end) }, daily: now.rows, totals: now.totals, previous: before.totals, keywords: words });
      }

      case 'reviews': {
        const all: any[] = [];
        let pageToken = '';
        let summary = { average: 0, total: 0 };
        for (let page = 0; page < 6; page++) {
          const q = new URLSearchParams({ pageSize: '50', orderBy: 'updateTime desc' });
          if (pageToken) q.set('pageToken', pageToken);
          const data = await google(`${v4}/reviews?${q}`, token, {}, 'Reviews');
          summary = { average: Number(data.averageRating || 0), total: Number(data.totalReviewCount || 0) };
          all.push(...(data.reviews || []));
          pageToken = data.nextPageToken || '';
          if (!pageToken) break;
        }
        return json(req, {
          ok: true, ...summary,
          reviews: all.map(r => ({
            name: r.name, stars: STARS[r.starRating] || 0, comment: r.comment || '', created: r.createTime, updated: r.updateTime,
            reviewer: r.reviewer?.isAnonymous ? 'A Google user' : r.reviewer?.displayName || 'A Google user', photo: r.reviewer?.profilePhotoUrl || null,
            reply: r.reviewReply ? { comment: r.reviewReply.comment, updated: r.reviewReply.updateTime } : null,
          })),
        });
      }
      case 'reply': {
        const comment = String(body.comment || '').trim();
        if (!ours(body.review)) return json(req, { ok: false, error: 'Unknown review.' }, 400);
        if (!comment || comment.length > 4000) return json(req, { ok: false, error: 'Write a reply of up to 4,000 characters.' }, 400);
        const data = await google(`${API.v4}/${body.review}/reply`, token, { method: 'PUT', body: JSON.stringify({ comment }) }, 'Reply');
        return json(req, { ok: true, reply: { comment: data.comment, updated: data.updateTime } });
      }
      case 'unreply': {
        if (!ours(body.review)) return json(req, { ok: false, error: 'Unknown review.' }, 400);
        await google(`${API.v4}/${body.review}/reply`, token, { method: 'DELETE' }, 'Delete reply');
        return json(req, { ok: true });
      }

      case 'posts': {
        const data = await google(`${v4}/localPosts?pageSize=100`, token, {}, 'Posts');
        return json(req, {
          ok: true,
          posts: (data.localPosts || []).map((p: any) => ({
            name: p.name, summary: p.summary || '', type: p.topicType, state: p.state, created: p.createTime, updated: p.updateTime,
            language: p.languageCode, cta: p.callToAction ? { type: p.callToAction.actionType, url: p.callToAction.url || null } : null,
            photo: p.media?.[0]?.googleUrl || null, link: p.searchUrl || null,
          })),
        });
      }
      case 'post': {
        const summary = String(body.summary || '').trim();
        if (!summary || summary.length > 1500) return json(req, { ok: false, error: 'Write the update in up to 1,500 characters.' }, 400);
        const post: Record<string, unknown> = { languageCode: body.language === 'ms' ? 'ms' : 'en', summary, topicType: 'STANDARD' };
        if (body.cta) {
          if (!CTA.includes(body.cta)) return json(req, { ok: false, error: 'Unknown button.' }, 400);
          if (body.cta !== 'CALL' && !/^https:\/\/\S+$/i.test(String(body.url || ''))) return json(req, { ok: false, error: 'The button needs a link starting with https://.' }, 400);
          post.callToAction = body.cta === 'CALL' ? { actionType: 'CALL' } : { actionType: body.cta, url: String(body.url) };
        }
        if (body.photo) {
          if (!/^https:\/\/\S+$/i.test(String(body.photo))) return json(req, { ok: false, error: 'The photo must be a public https:// link.' }, 400);
          post.media = [{ mediaFormat: 'PHOTO', sourceUrl: String(body.photo) }];
        }
        const data = await google(`${v4}/localPosts`, token, { method: 'POST', body: JSON.stringify(post) }, 'New post');
        return json(req, { ok: true, name: data.name, state: data.state, link: data.searchUrl || null });
      }
      case 'unpost': {
        if (!ours(body.name)) return json(req, { ok: false, error: 'Unknown post.' }, 400);
        await google(`${API.v4}/${body.name}`, token, { method: 'DELETE' }, 'Delete post');
        return json(req, { ok: true });
      }

      case 'photos': {
        const data = await google(`${v4}/media?pageSize=100`, token, {}, 'Photos');
        return json(req, {
          ok: true, total: Number(data.totalMediaItemCount || 0),
          photos: (data.mediaItems || []).filter((m: any) => m.mediaFormat === 'PHOTO').map((m: any) => ({
            name: m.name, url: m.googleUrl, thumb: m.thumbnailUrl || m.googleUrl, category: m.locationAssociation?.category || 'ADDITIONAL',
            created: m.createTime, views: m.insights?.viewCount != null ? Number(m.insights.viewCount) : null,
            width: m.dimensions?.widthPixels || null, height: m.dimensions?.heightPixels || null,
          })),
        });
      }
      case 'photo': {
        const category = CATEGORIES.includes(body.category) ? body.category : 'ADDITIONAL';
        if (!/^https:\/\/\S+$/i.test(String(body.url || ''))) return json(req, { ok: false, error: 'Upload the photo first.' }, 400);
        const data = await google(`${v4}/media`, token, { method: 'POST', body: JSON.stringify({ mediaFormat: 'PHOTO', locationAssociation: { category }, sourceUrl: String(body.url) }) }, 'Add photo');
        return json(req, { ok: true, name: data.name });
      }
      case 'unphoto': {
        if (!ours(body.name)) return json(req, { ok: false, error: 'Unknown photo.' }, 400);
        await google(`${API.v4}/${body.name}`, token, { method: 'DELETE' }, 'Delete photo');
        return json(req, { ok: true });
      }
    }
    return json(req, { ok: false, error: 'Unknown action.' }, 400);
  } catch (error) {
    if (error instanceof GbpError) {
      if (error.setup === 'reconnect') await db.from('gbp_connection').update({ status: 'error', status_detail: error.message }).eq('id', 1);
      return json(req, { ok: false, setup: error.setup || undefined, service: error.service || undefined, error: error.message });
    }
    console.error('business-profile', action, error);
    return json(req, { ok: false, error: (error as Error).message || 'Google Business Profile could not be reached.' }, 500);
  }
});

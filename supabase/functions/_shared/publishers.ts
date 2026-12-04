// One publisher per platform. Each call does the next step of a post and returns either
//   { done, external_id, external_url }  – live on the platform, or
//   { wait }                              – the platform is still processing; call again in `wait` seconds.
// Progress lives in ctx.state (saved on the target row), so a step that was cut off resumes, never repeats an upload.
import { linkedinHeaders } from './providers.ts';
import { GRAPH_VERSION, PlatformError, call, form } from './util.ts';

export type Media = {
  url: string; type: 'image' | 'video'; mime?: string; size?: number; width?: number; height?: number; duration?: number; alt?: string;
  cover_url?: string;   // video cover (JPEG made in the admin)
  cover_time?: number;  // seconds into the video the cover was taken from
};

export type Ctx = {
  account: { external_id: string; name: string; handle?: string | null; profile_url?: string | null; meta: Record<string, any> };
  token: string;
  body: string;
  media: Media[];
  options: Record<string, any>;
  state: Record<string, any>;
  save: () => Promise<void>;
};

export type Step = { done: true; external_id: string; external_url?: string | null } | { done?: false; wait: number };

const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;
const GRAPH_VIDEO = `https://graph-video.facebook.com/${GRAPH_VERSION}`;
const THREADS = 'https://graph.threads.net/v1.0';

const images = (ctx: Ctx) => ctx.media.filter(m => m.type === 'image');
const videos = (ctx: Ctx) => ctx.media.filter(m => m.type === 'video');
const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(v => String(v).trim().replace(/^[@#]/, '')).filter(Boolean) : []);

async function bytesOf(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const res = await fetch(url);
  if (!res.ok) throw new PlatformError(`Could not read the media file (${res.status}). Was it deleted?`);
  return new Uint8Array(await res.arrayBuffer());
}

// ---------------------------------------------------------------------------
// Facebook Page
// ---------------------------------------------------------------------------
async function facebook(ctx: Ctx): Promise<Step> {
  const page = ctx.account.external_id;
  const access_token = ctx.token;
  const vids = videos(ctx);
  const pics = images(ctx);

  if (vids.length) {
    const { data } = await call(`${GRAPH_VIDEO}/${page}/videos`, {
      method: 'POST', body: form({ file_url: vids[0].url, description: ctx.body, title: ctx.options.title || undefined, access_token }),
    }, 'Facebook video');
    return { done: true, external_id: data.id, external_url: `https://www.facebook.com/${page}/videos/${data.id}` };
  }
  if (pics.length === 1) {
    const { data } = await call(`${GRAPH}/${page}/photos`, { method: 'POST', body: form({ url: pics[0].url, message: ctx.body, access_token }) }, 'Facebook photo');
    const id = data.post_id || data.id;
    return { done: true, external_id: id, external_url: `https://www.facebook.com/${id}` };
  }
  if (pics.length > 1) {
    ctx.state.photo_ids ||= [];
    for (let i = ctx.state.photo_ids.length; i < pics.length; i++) {
      const { data } = await call(`${GRAPH}/${page}/photos`, { method: 'POST', body: form({ url: pics[i].url, published: false, access_token }) }, 'Facebook photo');
      ctx.state.photo_ids.push(data.id);
      await ctx.save();
    }
    const body = form({ message: ctx.body, access_token });
    ctx.state.photo_ids.forEach((id: string, i: number) => body.set(`attached_media[${i}]`, JSON.stringify({ media_fbid: id })));
    const { data } = await call(`${GRAPH}/${page}/feed`, { method: 'POST', body }, 'Facebook post');
    return { done: true, external_id: data.id, external_url: `https://www.facebook.com/${data.id}` };
  }
  const link = typeof ctx.options.link === 'string' && /^https?:\/\//.test(ctx.options.link) ? ctx.options.link : undefined;
  const { data } = await call(`${GRAPH}/${page}/feed`, { method: 'POST', body: form({ message: ctx.body, link, access_token }) }, 'Facebook post');
  return { done: true, external_id: data.id, external_url: `https://www.facebook.com/${data.id}` };
}

// ---------------------------------------------------------------------------
// Instagram and Threads: create media containers, wait until they are FINISHED, then publish.
// ---------------------------------------------------------------------------
type ContainerApi = {
  label: string;
  create: string;      // POST url for containers
  publish: string;     // POST url for publishing
  base: string;        // GET {base}/{id}
  statusField: string;
  single: (m: Media | null) => Record<string, unknown>;
  child: (m: Media) => Record<string, unknown>;
  parent: (children: string[]) => Record<string, unknown>;
};

async function containerStatus(api: ContainerApi, id: string, token: string): Promise<string> {
  const { data } = await call(`${api.base}/${id}?${new URLSearchParams({ fields: `${api.statusField},error_message`, access_token: token })}`, {}, `${api.label} status`);
  const status = data[api.statusField] || data.status || '';
  if (status === 'ERROR' || status === 'EXPIRED') throw new PlatformError(`${api.label} could not process the media: ${data.error_message || data.status || status}`);
  return status;
}

async function createContainer(api: ContainerApi, params: Record<string, unknown>, token: string): Promise<string> {
  const body = form({ ...(params as Record<string, string>), access_token: token });
  const { data } = await call(api.create, { method: 'POST', body }, `${api.label} upload`);
  return data.id;
}

/** Create the container(s) for one post, wait until they are processed, publish. Progress lives in `s`. */
async function publishContainer(ctx: Ctx, api: ContainerApi, media: Media[], s: Record<string, any>): Promise<{ wait: number } | { id: string }> {
  const token = ctx.token;
  if (!s.container) {
    if (media.length > 1) {
      s.children ||= [];
      for (let i = s.children.length; i < media.length; i++) {
        s.children.push(await createContainer(api, api.child(media[i]), token));
        await ctx.save();
      }
      for (const child of s.children) if ((await containerStatus(api, child, token)) !== 'FINISHED') return { wait: 15 };
      s.container = await createContainer(api, api.parent(s.children), token);
    } else {
      s.container = await createContainer(api, api.single(media[0] || null), token);
    }
    await ctx.save();
  }
  if (!s.published_id) {
    const status = await containerStatus(api, s.container, token);
    if (status !== 'FINISHED' && status !== 'PUBLISHED') return { wait: media.some(m => m.type === 'video') ? 20 : 8 };
    const { data } = await call(api.publish, { method: 'POST', body: form({ creation_id: s.container, access_token: token }) }, `${api.label} publish`);
    s.published_id = data.id;
    await ctx.save();
  }
  return { id: s.published_id };
}

async function permalink(api: ContainerApi, id: string, token: string): Promise<string | null> {
  try {
    const { data } = await call(`${api.base}/${id}?${new URLSearchParams({ fields: 'permalink', access_token: token })}`, {}, `${api.label} link`);
    return data.permalink || null;
  } catch { return null; } // the post is live; the link is a nice-to-have
}

async function instagram(ctx: Ctx): Promise<Step> {
  if (!ctx.media.length) throw new PlatformError('Instagram needs at least one photo or video.');
  const ig = ctx.account.external_id;
  const caption = ctx.body;
  const shareToFeed = ctx.options.share_to_feed !== false;
  const collaborators = list(ctx.options.collaborators).slice(0, 3);
  const collab = collaborators.length ? { collaborators: JSON.stringify(collaborators) } : {};
  const cover = (m: Media) => (m.cover_url ? { cover_url: m.cover_url } : m.cover_time ? { thumb_offset: Math.round(m.cover_time * 1000) } : {});
  const api: ContainerApi = {
    label: 'Instagram',
    create: `${GRAPH}/${ig}/media`,
    publish: `${GRAPH}/${ig}/media_publish`,
    base: GRAPH,
    statusField: 'status_code',
    single: m => (m!.type === 'video'
      ? { media_type: 'REELS', video_url: m!.url, caption, share_to_feed: shareToFeed, ...collab, ...cover(m!) }
      : { image_url: m!.url, caption, ...collab, ...(m!.alt ? { alt_text: m!.alt } : {}) }),
    child: m => (m.type === 'video'
      ? { media_type: 'VIDEO', video_url: m.url, is_carousel_item: true }
      : { image_url: m.url, is_carousel_item: true, ...(m.alt ? { alt_text: m.alt } : {}) }),
    parent: children => ({ media_type: 'CAROUSEL', children: children.join(','), caption, ...collab }),
  };
  const step = await publishContainer(ctx, api, ctx.media, ctx.state);
  if ('wait' in step) return step;
  return { done: true, external_id: step.id, external_url: await permalink(api, step.id, ctx.token) };
}

function threadsApi(text: string, replyTo?: string): ContainerApi {
  const reply = replyTo ? { reply_to_id: replyTo } : {};
  return {
    label: 'Threads',
    create: `${THREADS}/me/threads`,
    publish: `${THREADS}/me/threads_publish`,
    base: THREADS,
    statusField: 'status',
    single: m => (!m ? { media_type: 'TEXT', text, ...reply }
      : m.type === 'video' ? { media_type: 'VIDEO', video_url: m.url, text, ...reply }
      : { media_type: 'IMAGE', image_url: m.url, text, ...reply, ...(m.alt ? { alt_text: m.alt } : {}) }),
    child: m => (m.type === 'video'
      ? { media_type: 'VIDEO', video_url: m.url, is_carousel_item: true }
      : { media_type: 'IMAGE', image_url: m.url, is_carousel_item: true, ...(m.alt ? { alt_text: m.alt } : {}) }),
    parent: children => ({ media_type: 'CAROUSEL', children: children.join(','), text, ...reply }),
  };
}

/**
 * Threads: the first post, then each extra part (options.thread) as a reply to the one before, so they read as one thread.
 * Replies need the threads_manage_replies permission.
 */
async function threads(ctx: Ctx): Promise<Step> {
  const s = ctx.state;
  const first = threadsApi(ctx.body);
  const main = await publishContainer(ctx, first, ctx.media, s);
  if ('wait' in main) return main;

  const parts = (Array.isArray(ctx.options.thread) ? ctx.options.thread : [])
    .filter((p: any) => String(p?.text || '').trim() || p?.media?.length);
  s.parts ||= [];
  let previous: string = main.id;
  for (let i = 0; i < parts.length; i++) {
    if (!s.parts[i]) { s.parts[i] = {}; await ctx.save(); }
    try {
      const step = await publishContainer(ctx, threadsApi(String(parts[i].text || ''), previous), Array.isArray(parts[i].media) ? parts[i].media : [], s.parts[i]);
      if ('wait' in step) return step;
      previous = step.id;
    } catch (error) {
      if (error instanceof PlatformError && !error.retry && /permission|reply|OAuth|scope/i.test(error.message)) {
        throw new PlatformError(`The first post is live, but part ${i + 2} of the thread failed: ${error.message}. Reconnect Threads after adding threads_manage_replies to the app.`);
      }
      throw error;
    }
  }
  return { done: true, external_id: main.id, external_url: await permalink(first, main.id, ctx.token) };
}

// ---------------------------------------------------------------------------
// LinkedIn (profile or Company Page): upload images/video, then create the post.
// ---------------------------------------------------------------------------
// LinkedIn "little text": reserved characters need a backslash; #word becomes a real hashtag.
export function littleText(text: string): string {
  const escape = (part: string) => part.replace(/[\\|{}@\[\]()<>*_~#]/g, ch => `\\${ch}`);
  let out = '';
  let last = 0;
  for (const match of text.matchAll(/#([\p{L}\p{N}_]+)/gu)) {
    out += escape(text.slice(last, match.index)) + `{hashtag|\\#|${match[1]}}`;
    last = (match.index || 0) + match[0].length;
  }
  return out + escape(text.slice(last));
}

async function linkedin(ctx: Ctx): Promise<Step> {
  const author = ctx.account.meta.urn as string;
  if (!author) throw new PlatformError('This LinkedIn account has no author id. Reconnect it.');
  const headers = { ...linkedinHeaders(ctx.token), 'Content-Type': 'application/json' };
  const s = ctx.state;
  const pics = images(ctx);
  const vid = videos(ctx)[0];

  if (vid && !s.video) {
    const bytes = await bytesOf(vid.url);
    const { data } = await call('https://api.linkedin.com/rest/videos?action=initializeUpload', {
      method: 'POST', headers,
      body: JSON.stringify({ initializeUploadRequest: { owner: author, fileSizeBytes: bytes.byteLength, uploadCaptions: false, uploadThumbnail: !!vid.cover_url } }),
    }, 'LinkedIn video upload');
    const value = data.value;
    const etags: string[] = [];
    for (const part of value.uploadInstructions) {
      const { res } = await call(part.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: bytes.slice(part.firstByte, part.lastByte + 1) }, 'LinkedIn video upload');
      etags.push(res.headers.get('etag') || '');
    }
    if (vid.cover_url && value.thumbnailUploadUrl) {
      try {
        await call(value.thumbnailUploadUrl, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: await bytesOf(vid.cover_url) }, 'LinkedIn thumbnail');
      } catch { /* the video still posts with LinkedIn's own frame */ }
    }
    await call('https://api.linkedin.com/rest/videos?action=finalizeUpload', {
      method: 'POST', headers,
      body: JSON.stringify({ finalizeUploadRequest: { video: value.video, uploadToken: value.uploadToken || '', uploadedPartIds: etags } }),
    }, 'LinkedIn video upload');
    s.video = value.video;
    await ctx.save();
    return { wait: 15 };
  }
  if (vid && !s.video_ready) {
    const { data } = await call(`https://api.linkedin.com/rest/videos/${encodeURIComponent(s.video)}`, { headers }, 'LinkedIn video status');
    if (data.status === 'PROCESSING_FAILED') throw new PlatformError(`LinkedIn could not process the video: ${data.processingFailureReason || 'unknown reason'}`);
    if (data.status !== 'AVAILABLE') return { wait: 20 };
    s.video_ready = true;
  }

  if (!vid && pics.length) {
    s.images ||= [];
    for (let i = s.images.length; i < pics.length; i++) {
      const { data } = await call('https://api.linkedin.com/rest/images?action=initializeUpload', {
        method: 'POST', headers, body: JSON.stringify({ initializeUploadRequest: { owner: author } }),
      }, 'LinkedIn image upload');
      await call(data.value.uploadUrl, { method: 'PUT', headers: { Authorization: `Bearer ${ctx.token}` }, body: await bytesOf(pics[i].url) }, 'LinkedIn image upload');
      s.images.push(data.value.image);
      await ctx.save();
    }
  }

  const post: Record<string, unknown> = {
    author,
    commentary: littleText(ctx.body),
    visibility: ctx.options.visibility === 'CONNECTIONS' && ctx.account.meta.urn?.startsWith('urn:li:person') ? 'CONNECTIONS' : 'PUBLIC',
    distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: ctx.options.no_reshare === true,
  };
  if (vid) post.content = { media: { id: s.video, ...(ctx.options.title ? { title: String(ctx.options.title).slice(0, 200) } : {}) } };
  else if (s.images?.length === 1) post.content = { media: { id: s.images[0], ...(pics[0].alt ? { altText: pics[0].alt } : {}) } };
  else if (s.images?.length > 1) post.content = { multiImage: { images: s.images.map((id: string, i: number) => ({ id, ...(pics[i]?.alt ? { altText: pics[i].alt } : {}) })) } };

  const { res } = await call('https://api.linkedin.com/rest/posts', { method: 'POST', headers, body: JSON.stringify(post) }, 'LinkedIn post');
  const urn = res.headers.get('x-restli-id') || res.headers.get('x-linkedin-id') || '';
  return { done: true, external_id: urn, external_url: urn ? `https://www.linkedin.com/feed/update/${urn}/` : null };
}

// ---------------------------------------------------------------------------
// YouTube: resumable upload (one request for the whole file; the free plan caps files at 50 MB),
// then the custom thumbnail if there is one.
// ---------------------------------------------------------------------------
const noAngles = (text: string) => text.replace(/[<>]/g, '');

/** YouTube tags: no < >, at most 500 characters in all (a tag with a space counts its quotes). */
function youtubeTags(value: unknown): string[] {
  const out: string[] = [];
  let used = 0;
  for (const raw of list(value)) {
    const tag = noAngles(raw).slice(0, 100);
    const cost = tag.length + (tag.includes(' ') ? 2 : 0) + (out.length ? 1 : 0);
    if (!tag || used + cost > 500) continue;
    out.push(tag);
    used += cost;
  }
  return out;
}

async function youtube(ctx: Ctx): Promise<Step> {
  const vid = videos(ctx)[0];
  if (!vid) throw new PlatformError('YouTube needs a video.');
  const s = ctx.state;
  const short = (vid.height || 0) > (vid.width || 0) && (vid.duration || 0) <= 180;

  if (!s.video_id) {
    const title = noAngles(String(ctx.options.title || ctx.body.split('\n')[0] || 'Untitled')).trim().slice(0, 100) || 'Untitled';
    const tags = youtubeTags(ctx.options.tags);
    const metadata = {
      snippet: { title, description: noAngles(ctx.body).slice(0, 5000), categoryId: String(ctx.options.category || '22'), ...(tags.length ? { tags } : {}) },
      status: { privacyStatus: ctx.options.privacy || 'public', selfDeclaredMadeForKids: ctx.options.made_for_kids === true },
    };
    const bytes = await bytesOf(vid.url);
    const mime = vid.mime || 'video/mp4';
    const notify = ctx.options.notify_subscribers === false ? '&notifySubscribers=false' : '';
    const { res } = await call(`https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status${notify}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ctx.token}`, 'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(bytes.byteLength), 'X-Upload-Content-Type': mime,
      },
      body: JSON.stringify(metadata),
    }, 'YouTube upload');
    const location = res.headers.get('location');
    if (!location) throw new PlatformError('YouTube did not return an upload address.', { retry: true });
    const { data } = await call(location, { method: 'PUT', headers: { 'Content-Type': mime }, body: bytes }, 'YouTube upload');
    s.video_id = data.id;
    await ctx.save();
  }

  // Custom thumbnails need a verified channel; if YouTube refuses, the video is still live with its own frame.
  if (vid.cover_url && !short && !s.thumb_done) {
    try {
      await call(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(s.video_id)}`, {
        method: 'POST', headers: { Authorization: `Bearer ${ctx.token}`, 'Content-Type': 'image/jpeg' }, body: await bytesOf(vid.cover_url),
      }, 'YouTube thumbnail');
    } catch (error) {
      s.thumb_error = (error as Error).message.slice(0, 300);
    }
    s.thumb_done = true;
    await ctx.save();
  }
  return { done: true, external_id: s.video_id, external_url: short ? `https://www.youtube.com/shorts/${s.video_id}` : `https://www.youtube.com/watch?v=${s.video_id}` };
}

// ---------------------------------------------------------------------------
// TikTok: upload the file, then wait for TikTok to finish. Until the app passes TikTok's audit,
// only "Only me" (SELF_ONLY) is allowed.
// ---------------------------------------------------------------------------
async function tiktokCall(path: string, token: string, body: unknown, label: string) {
  const { data } = await call(`https://open.tiktokapis.com${path}`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(body),
  }, label);
  if (data?.error?.code && data.error.code !== 'ok') {
    throw new PlatformError(`${label} failed: ${data.error.message || data.error.code}`, {
      auth: /token/i.test(data.error.code), retry: data.error.code === 'rate_limit_exceeded',
    });
  }
  return data.data || {};
}

async function tiktok(ctx: Ctx): Promise<Step> {
  const s = ctx.state;
  if (!s.publish_id) {
    const vid = videos(ctx)[0];
    if (!vid) throw new PlatformError('TikTok needs a video.');
    const creator = await tiktokCall('/v2/post/publish/creator_info/query/', ctx.token, {}, 'TikTok creator info');
    const allowed: string[] = creator.privacy_level_options || [];
    const privacy = ctx.options.privacy;
    if (!privacy || !allowed.includes(privacy)) {
      throw new PlatformError(`Pick who can see it on TikTok. Allowed for this account: ${allowed.join(', ') || 'none'}.`);
    }
    if (creator.max_video_post_duration_sec && vid.duration && vid.duration > creator.max_video_post_duration_sec) {
      throw new PlatformError(`This video is longer than TikTok allows for this account (${creator.max_video_post_duration_sec}s).`);
    }
    const bytes = await bytesOf(vid.url);
    const init = await tiktokCall('/v2/post/publish/video/init/', ctx.token, {
      post_info: {
        title: ctx.body.slice(0, 2200),
        privacy_level: privacy,
        disable_comment: ctx.options.allow_comment === false || !!creator.comment_disabled,
        disable_duet: ctx.options.allow_duet === false || !!creator.duet_disabled,
        disable_stitch: ctx.options.allow_stitch === false || !!creator.stitch_disabled,
        ...(vid.cover_time ? { video_cover_timestamp_ms: Math.round(vid.cover_time * 1000) } : {}),
        ...(ctx.options.brand_organic ? { brand_organic_toggle: true } : {}),
        ...(ctx.options.brand_content ? { brand_content_toggle: true } : {}),
        ...(ctx.options.ai_generated ? { is_aigc: true } : {}),
      },
      source_info: { source: 'FILE_UPLOAD', video_size: bytes.byteLength, chunk_size: bytes.byteLength, total_chunk_count: 1 },
    }, 'TikTok upload');
    await call(init.upload_url, {
      method: 'PUT',
      headers: { 'Content-Type': vid.mime || 'video/mp4', 'Content-Range': `bytes 0-${bytes.byteLength - 1}/${bytes.byteLength}` },
      body: bytes,
    }, 'TikTok upload');
    s.publish_id = init.publish_id;
    await ctx.save();
    return { wait: 15 };
  }
  const status = await tiktokCall('/v2/post/publish/status/fetch/', ctx.token, { publish_id: s.publish_id }, 'TikTok status');
  if (status.status === 'FAILED') throw new PlatformError(`TikTok could not publish it: ${status.fail_reason || 'unknown reason'}`);
  if (status.status !== 'PUBLISH_COMPLETE') return { wait: 20 };
  const id = (status.publicaly_available_post_id || [])[0];
  const handle = ctx.account.handle?.replace(/^@/, '');
  return { done: true, external_id: id ? String(id) : s.publish_id, external_url: id && handle ? `https://www.tiktok.com/@${handle}/video/${id}` : null };
}

export const PUBLISHERS: Record<string, (ctx: Ctx) => Promise<Step>> = {
  facebook, instagram, threads, linkedin, linkedin_org: linkedin, youtube, tiktok,
};

// ---------------------------------------------------------------------------
// Deleting a live post. Only Facebook Pages, Threads and LinkedIn let apps delete posts;
// Instagram and TikTok have no delete API, and YouTube's would need a wider sign-in than upload.
// Something already gone (404 / "does not exist") counts as deleted.
// ---------------------------------------------------------------------------
export type RemoveCtx = { token: string; external_id: string; state: Record<string, any> };

async function gone(run: () => Promise<unknown>) {
  try { await run(); } catch (error) {
    if (/\(404\)|does not exist|not found|Unsupported delete request|cannot be loaded/i.test((error as Error).message)) return;
    throw error;
  }
}

export const REMOVERS: Record<string, (ctx: RemoveCtx) => Promise<void>> = {
  facebook: ({ token, external_id }) => gone(() => call(`${GRAPH}/${external_id}?${new URLSearchParams({ access_token: token })}`, { method: 'DELETE' }, 'Facebook delete')),
  threads: async ({ token, external_id, state }) => {
    // Replies first (newest first), then the first post.
    const ids = [...(state.parts || []).map((p: any) => p?.published_id).filter(Boolean).reverse(), external_id];
    for (const id of ids) {
      await gone(() => call(`${THREADS}/${id}?${new URLSearchParams({ access_token: token })}`, { method: 'DELETE' }, 'Threads delete'));
    }
  },
  linkedin: ({ token, external_id }) => gone(() => call(`https://api.linkedin.com/rest/posts/${encodeURIComponent(external_id)}`, {
    method: 'DELETE', headers: { ...linkedinHeaders(token) },
  }, 'LinkedIn delete')),
};
REMOVERS.linkedin_org = REMOVERS.linkedin;

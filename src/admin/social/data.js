// Reading and writing social posts. RLS lets only admins in; tokens are never readable from here.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { friendlyError } from '../controls';

const MISSING = ['PGRST205', '42P01', 'PGRST202', '42883'];
const ACCOUNT_FIELDS = 'id, platform, external_id, name, handle, avatar_url, profile_url, status, status_detail, token_expires_at, created_at';
const TARGET_FIELDS = 'id, account_id, platform, body, options, status, error, external_url, published_at, state, attempts, next_attempt_at, updated_at';

export function postState(post) {
  if (post.status === 'draft') return 'draft';
  const targets = post.targets || [];
  const published = targets.filter(t => t.status === 'published').length;
  const failed = targets.filter(t => t.status === 'failed').length;
  if (targets.length - published - failed > 0) return new Date(post.scheduled_at) > Date.now() ? 'scheduled' : 'publishing';
  if (!targets.length) return 'scheduled';
  if (!failed) return 'published';
  return published ? 'partial' : 'failed';
}

export const STATE_LABEL = {
  draft: 'Draft', scheduled: 'Scheduled', publishing: 'Posting', published: 'Published', partial: 'Partly posted', failed: 'Failed',
};

/** A post can still be changed when nothing has gone out and nothing is mid-upload. */
export const isEditable = post => !(post.targets || []).some(t => t.status === 'published' || t.status === 'running' || (t.status === 'pending' && Object.keys(t.state || {}).length));

export function useSocial() {
  const [data, setData] = useState({ loading: true, accounts: [], posts: [], missing: false, error: '' });
  const reload = useCallback(async () => {
    const [accounts, posts] = await Promise.all([
      supabase.from('social_accounts').select(ACCOUNT_FIELDS).order('platform').order('name'),
      supabase.from('social_posts').select(`*, targets:social_post_targets(${TARGET_FIELDS})`).order('scheduled_at', { ascending: false, nullsFirst: true }).order('updated_at', { ascending: false }).limit(500),
    ]);
    const error = accounts.error || posts.error;
    if (error) setData({ loading: false, accounts: [], posts: [], missing: MISSING.includes(error.code), error: friendlyError(error) });
    else setData({ loading: false, accounts: accounts.data, posts: posts.data, missing: false, error: '' });
  }, []);
  useEffect(() => { reload(); }, [reload]);

  // While something is posting, check every few seconds.
  const busy = data.posts.some(post => postState(post) === 'publishing');
  useEffect(() => {
    if (!busy) return undefined;
    const timer = setInterval(reload, 6000);
    return () => clearInterval(timer);
  }, [busy, reload]);
  return { ...data, reload };
}

/** Turn an Edge Function failure into one readable line. */
export async function functionError(error) {
  if (!error) return '';
  if (error.name === 'FunctionsFetchError' || error.context?.status === 404) return 'The social Edge Functions are not deployed yet (see docs/social-setup.md).';
  try {
    const body = await error.context?.json?.();
    if (body?.error) return body.error;
  } catch { /* not JSON */ }
  return error.message || 'Something went wrong.';
}

/** Ask social-publish to work on this post now. It keeps going in the background; the list refreshes itself. */
export async function publishNow(postId) {
  const { error } = await supabase.functions.invoke('social-publish', { body: { post_id: postId } });
  if (error) throw new Error(await functionError(error));
}

export async function retryFailed(post) {
  const failed = (post.targets || []).filter(t => t.status === 'failed').map(t => t.id);
  if (!failed.length) return;
  const reset = await supabase.from('social_post_targets').update({ status: 'pending', error: null, attempts: 0, state: {}, next_attempt_at: null, locked_until: null }).in('id', failed);
  if (reset.error) throw reset.error;
  const when = post.scheduled_at && new Date(post.scheduled_at) > Date.now() ? post.scheduled_at : new Date().toISOString();
  const up = await supabase.from('social_posts').update({ status: 'scheduled', scheduled_at: when }).eq('id', post.id);
  if (up.error) throw up.error;
}

// ---------------------------------------------------------------------------
// Media: photos become JPEG (Instagram accepts only JPEG), at most 2160 px on the long side.
// Videos go up as they are (MP4 or MOV, up to 50 MB on the free plan).
// ---------------------------------------------------------------------------
export const MEDIA_LIMIT = 50 * 1024 * 1024;
const VIDEO_TYPES = ['video/mp4', 'video/quicktime'];

async function toJpeg(file) {
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error(`${file.name}: this browser cannot read that image. Use JPG, PNG or WebP.`); }
  const scale = Math.min(1, 2160 / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
  return { blob, width, height };
}

function videoInfo(file) {
  return new Promise(resolve => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    const done = info => { URL.revokeObjectURL(url); resolve(info); };
    video.preload = 'metadata';
    video.onloadedmetadata = () => done({ width: video.videoWidth, height: video.videoHeight, duration: Math.round(video.duration * 10) / 10 });
    video.onerror = () => done({});
    video.src = url;
  });
}

export async function uploadMedia(file) {
  let blob = file;
  let item;
  if (file.type.startsWith('image/')) {
    const jpeg = await toJpeg(file);
    blob = jpeg.blob;
    item = { type: 'image', mime: 'image/jpeg', width: jpeg.width, height: jpeg.height };
  } else if (VIDEO_TYPES.includes(file.type)) {
    item = { type: 'video', mime: file.type, ...(await videoInfo(file)) };
  } else {
    throw new Error(`${file.name}: use a photo, or an MP4 / MOV video.`);
  }
  if (blob.size > MEDIA_LIMIT) throw new Error(`${file.name} is ${(blob.size / 1048576).toFixed(0)} MB. The limit is 50 MB.`);
  const ext = item.type === 'image' ? 'jpg' : file.type === 'video/quicktime' ? 'mov' : 'mp4';
  const path = `posts/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from('social').upload(path, blob, { contentType: item.mime, cacheControl: '31536000', upsert: false });
  if (error) throw error;
  return { ...item, path, size: blob.size, name: file.name, url: supabase.storage.from('social').getPublicUrl(path).data.publicUrl };
}

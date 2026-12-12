// Compose once, post everywhere: pick accounts by brand, write, add media and covers, tune each platform,
// see real-looking previews, then schedule, post now, or keep a draft.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Icon } from '../../ui/shared';
import { Field, Segmented, Switch, TagInput, friendlyError, toast } from '../controls';
import { PLATFORMS, PLATFORM_ORDER, PlatformIcon, TIKTOK_PRIVACY, YOUTUBE_CATEGORIES, YOUTUBE_PRIVACY, checkTarget } from './platforms';
import { STATE_LABEL, captureFrame, isEditable, postState, publishNow, retryFailed, uploadCover, uploadMedia } from './data';
import AccountPicker, { AccountAvatar } from './AccountPicker';
import Preview from './Previews';
import WhenPicker from './WhenPicker';
import DeleteDialog from './DeleteDialog';

export { AccountAvatar as Avatar };

const pad = n => String(n).padStart(2, '0');
const toLocalInput = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
const fmtWhen = value => new Intl.DateTimeFormat('en-MY', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
const count = text => [...(text || '')].length;
const fmtDur = s => { const n = Math.round(s || 0); return `${Math.floor(n / 60)}:${pad(n % 60)}`; };

function defaultWhen() {
  const day = new URLSearchParams(window.location.search).get('date');
  if (/^\d{4}-\d{2}-\d{2}$/.test(day || '')) {
    const date = new Date(`${day}T09:00`);
    if (date > Date.now()) return toLocalInput(date);
  }
  const date = new Date(Date.now() + 60 * 60 * 1000);
  date.setMinutes(Math.ceil(date.getMinutes() / 15) * 15, 0, 0);
  return toLocalInput(date);
}


const EMOJI = ['😀', '😂', '🥹', '😍', '🤩', '😎', '🤔', '🙌', '👏', '🙏', '💪', '👉', '👇', '✅', '❌', '⚡', '🔥', '✨', '🎉', '🚀', '💡', '📌', '📣', '📈', '💼', '💻', '📱', '🤖', '🧠', '🛠️', '❤️', '💙', '⭐', '🎯', '⏰', '📅', '🇲🇾', '🤝', '👀', '💬'];
const SETS_KEY = 'ya-social-hashtag-sets';
const readSets = () => { try { return JSON.parse(localStorage.getItem(SETS_KEY)) || []; } catch { return []; } };
const hashtagsIn = text => [...new Set(String(text || '').match(/#[\p{L}\p{N}_]+/gu) || [])];

/** Split text into parts of at most `limit` characters, at paragraph, then sentence, then word breaks. */
export function splitThread(text, limit = 500) {
  const parts = [];
  let rest = text.trim();
  while (count(rest) > limit) {
    const chars = [...rest];
    const head = chars.slice(0, limit).join('');
    let cut = Math.max(head.lastIndexOf('\n\n'), head.lastIndexOf('\n'));
    if (cut < limit * 0.4) cut = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? ')) + 1;
    if (cut < limit * 0.4) cut = head.lastIndexOf(' ');
    if (cut < limit * 0.4) cut = head.length;
    parts.push(head.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

function Thumb({ item }) {
  if (item.type === 'video') return item.cover_url ? <img src={item.cover_url} alt="" /> : <video src={`${item.url}#t=${item.cover_time || 0.5}`} muted playsInline preload="metadata" />;
  return <img src={item.url} alt={item.alt || ''} />;
}

function Popover({ label, icon, children, className = '' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = event => { if (!ref.current?.contains(event.target)) setOpen(false); };
    const esc = event => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  return <div className={`soc-pop ${className}`} ref={ref}>
    <button type="button" className="soc-tool" aria-expanded={open} onClick={() => setOpen(!open)} title={label}>{icon}<span>{label}</span></button>
    {open && <div className="soc-pop-panel" role="dialog" aria-label={label}>{children(() => setOpen(false))}</div>}
  </div>;
}

// ---------------------------------------------------------------------------
// Cover / thumbnail: pick a frame from the video, or upload an image.
// ---------------------------------------------------------------------------
function CoverEditor({ item, onSave, onClose }) {
  const videoRef = useRef(null);
  const fileRef = useRef(null);
  const [time, setTime] = useState(item.cover_time ?? 0.5);
  const [duration, setDuration] = useState(item.duration || 0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const esc = event => { if (event.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [busy, onClose]);

  const seek = value => { setTime(value); if (videoRef.current) videoRef.current.currentTime = value; };
  const useFrame = async () => {
    setBusy(true);
    try {
      const url = await uploadCover(await captureFrame(item.url, time));
      onSave({ cover_url: url, cover_time: Math.round(time * 10) / 10 });
    } catch (error) { toast(friendlyError(error), 'error'); setBusy(false); }
  };
  const useImage = async file => {
    if (!file) return;
    setBusy(true);
    try { onSave({ cover_url: await uploadCover(file), cover_time: null }); } catch (error) { toast(friendlyError(error), 'error'); setBusy(false); }
  };

  return <div className="adm-dialog-backdrop" onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div className="adm-dialog soc-cover" role="dialog" aria-modal="true" aria-labelledby="soc-cover-title">
      <h2 id="soc-cover-title">Cover</h2>
      <p className="soc-muted">Used as the Reel cover on Instagram, the TikTok cover, the YouTube thumbnail and the LinkedIn video thumbnail.</p>
      <div className="soc-cover-stage" style={{ aspectRatio: item.width && item.height ? `${item.width} / ${item.height}` : '16 / 9' }}>
        <video ref={videoRef} src={item.url} crossOrigin="anonymous" muted playsInline preload="auto"
          onLoadedMetadata={event => { setDuration(event.currentTarget.duration); event.currentTarget.currentTime = time; }} />
      </div>
      <label className="soc-cover-scrub"><span>Frame at {fmtDur(time)}</span>
        <input type="range" min={0} max={Math.max(0.1, duration - 0.05)} step={0.1} value={time} onChange={event => seek(Number(event.target.value))} disabled={busy} />
      </label>
      <div className="adm-dialog-actions">
        <button type="button" className="button button-secondary" onClick={() => fileRef.current?.click()} disabled={busy}><Icon name="image" /> Upload image</button>
        {item.cover_url && <button type="button" className="button button-secondary" onClick={() => onSave({ cover_url: null, cover_time: null })} disabled={busy}>Remove cover</button>}
        <span className="soc-spacer" />
        <button type="button" className="button button-secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="button button-primary" onClick={useFrame} disabled={busy}>{busy ? 'Saving…' : 'Use this frame'}</button>
      </div>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={event => { useImage(event.target.files[0]); event.target.value = ''; }} />
    </div>
  </div>;
}

// ---------------------------------------------------------------------------
// Per-platform settings, shared by every account of that platform.
// ---------------------------------------------------------------------------
function PlatformSettings({ platform, options, onChange, media, accounts }) {
  const set = (key, value) => onChange({ ...options, [key]: value });
  const singleVideo = media.length === 1 && media[0].type === 'video';
  switch (platform) {
    case 'facebook':
      return <Field label="Link" hint={media.length ? 'Ignored: Facebook shows a link preview only on posts without photos or video.' : 'Shows a link preview card under the text.'}>
        <input type="url" inputMode="url" placeholder="https://" value={options.link || ''} onChange={event => set('link', event.target.value)} />
      </Field>;
    case 'instagram':
      return <>
        <TagInput label="Collaborators" value={options.collaborators || []} onChange={value => set('collaborators', value.slice(0, 3))} placeholder="@username"
          normalize={t => t.replace(/^@/, '').toLowerCase()} hint="Up to 3 public Instagram accounts. They get an invite to appear as co-authors." />
        {singleVideo && <Switch label="Show the Reel in the feed too" checked={options.share_to_feed !== false} onChange={value => set('share_to_feed', value)} />}
      </>;
    case 'linkedin':
    case 'linkedin_org':
      return <>
        {platform === 'linkedin' && <Segmented label="Who can see it" value={options.visibility || 'PUBLIC'} options={[['PUBLIC', 'Anyone'], ['CONNECTIONS', 'Connections only']]} onChange={value => set('visibility', value)} />}
        <Switch label="Turn off reposts" checked={options.no_reshare === true} onChange={value => set('no_reshare', value)} />
      </>;
    case 'youtube':
      return <>
        <Field label="Title" hint={`${count(options.title)}/100. Empty uses the first line of the text.`}>
          <input value={options.title || ''} maxLength={100} onChange={event => set('title', event.target.value)} placeholder="Video title" />
        </Field>
        <TagInput label="Tags" value={options.tags || []} onChange={value => set('tags', value)} placeholder="tutorial, tech" normalize={t => t.replace(/^#/, '').replace(/[<>]/g, '')} hint="Helps search. 500 characters in all." />
        <div className="soc-row2">
          <Field label="Category"><select value={options.category || '22'} onChange={event => set('category', event.target.value)}>{YOUTUBE_CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          <Field label="Visibility"><select value={options.privacy || 'public'} onChange={event => set('privacy', event.target.value)}>{YOUTUBE_PRIVACY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        </div>
        <Switch label="Made for kids" checked={options.made_for_kids === true} onChange={value => set('made_for_kids', value)} />
        <Switch label="Notify subscribers" checked={options.notify_subscribers !== false} onChange={value => set('notify_subscribers', value)} />
        <p className="soc-muted">Until Google approves the app (free audit), uploads stay private whatever you pick.</p>
      </>;
    case 'tiktok':
      return <>
        <Field label="Who can see this video" hint="Before TikTok approves the app, only “Only me” works.">
          <select value={options.privacy || ''} onChange={event => set('privacy', event.target.value)} aria-invalid={!options.privacy}>
            <option value="" disabled>Choose…</option>
            {TIKTOK_PRIVACY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <div className="soc-switches">
          <Switch label="Allow comments" checked={options.allow_comment !== false} onChange={value => set('allow_comment', value)} />
          <Switch label="Allow Duet" checked={options.allow_duet !== false} onChange={value => set('allow_duet', value)} />
          <Switch label="Allow Stitch" checked={options.allow_stitch !== false} onChange={value => set('allow_stitch', value)} />
          <Switch label="Promotes my own brand" hint="Shows “Promotional content”." checked={options.brand_organic === true} onChange={value => set('brand_organic', value)} />
          <Switch label="Paid partnership" hint="Shows “Paid partnership”. Can’t be “Only me”." checked={options.brand_content === true} onChange={value => set('brand_content', value)} />
          <Switch label="AI-generated content" checked={options.ai_generated === true} onChange={value => set('ai_generated', value)} />
        </div>
        <p className="soc-muted">By posting, you agree to TikTok’s <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noopener noreferrer">Music Usage Confirmation</a>.</p>
      </>;
    case 'threads':
      return <p className="soc-muted">{accounts.length > 1 ? 'Both accounts' : 'This account'} get the same thread. Add more parts under <b>Thread</b> above.</p>;
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
export default function Composer({ id, accounts, posts, reload, Link, navigate }) {
  const isNew = id === 'new';
  const post = isNew ? null : posts.find(p => p.id === id);
  const copyId = isNew ? new URLSearchParams(window.location.search).get('copy') : null;
  const seed = post || copyFrom(posts.find(p => p.id === copyId));
  const editable = !post || isEditable(post);
  const usable = accounts.filter(a => a.status !== 'expired' || post?.targets?.some(t => t.account_id === a.id));

  const [body, setBody] = useState(seed?.body || '');
  const [media, setMedia] = useState(seed?.media || []);
  const [selected, setSelected] = useState(() => seed?.targets?.map(t => t.account_id).filter(Boolean) || []);
  const [custom, setCustom] = useState(() => Object.fromEntries((seed?.targets || []).filter(t => t.account_id && t.body != null).map(t => [t.account_id, t.body])));
  const [settings, setSettings] = useState(() => {
    const out = {};
    for (const t of seed?.targets || []) if (!out[t.platform]) { const { thread, ...rest } = t.options || {}; out[t.platform] = rest; }
    return out;
  });
  const [thread, setThread] = useState(() => seed?.targets?.find(t => t.platform === 'threads')?.options?.thread || []);
  const [labels, setLabels] = useState(seed?.labels || []);
  const [when, setWhen] = useState(() => (post?.scheduled_at ? toLocalInput(new Date(post.scheduled_at)) : defaultWhen()));
  const [tab, setTab] = useState('all');
  const [previewId, setPreviewId] = useState(null);
  const [uploading, setUploading] = useState(0);
  const [busy, setBusy] = useState('');
  const [over, setOver] = useState(false);
  const [coverIndex, setCoverIndex] = useState(-1);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [tried, setTried] = useState(false);
  const [sets, setSets] = useState(readSets);
  const [setName, setSetName] = useState('');
  const fileRef = useRef(null);
  const textRef = useRef(null);
  const checksRef = useRef(null);
  const dirty = useRef(false);
  const touch = fn => (...args) => { dirty.current = true; fn(...args); };

  useEffect(() => {
    const onLeave = event => { if (dirty.current) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, []);

  const chosen = selected.map(accountId => accounts.find(a => a.id === accountId)).filter(Boolean);
  const chosenPlatforms = PLATFORM_ORDER.filter(p => chosen.some(a => a.platform === p));
  const hasThreads = chosenPlatforms.includes('threads');
  const textFor = account => custom[account.id] ?? body;
  const optionsFor = account => {
    const base = { ...(settings[account.platform] || {}) };
    if (account.platform === 'threads' && thread.length) base.thread = thread;
    return base;
  };
  const checks = useMemo(() => chosen.map(account => ({ account, ...checkTarget(account.platform, textFor(account), media, optionsFor(account)) })), [chosen, body, media, custom, settings, thread]); // eslint-disable-line react-hooks/exhaustive-deps
  const blocking = checks.filter(c => c.errors.length);
  const tabAccount = chosen.find(a => a.id === tab);
  const previewAccount = chosen.find(a => a.id === previewId) || tabAccount || chosen[0];
  const allLabels = useMemo(() => [...new Set(posts.flatMap(p => p.labels || []))].sort().map(l => [l, l]), [posts]);
  const editingText = tabAccount && custom[tabAccount.id] != null ? custom[tabAccount.id] : body;

  // Keyboard: Ctrl/⌘ + S saves a draft.
  const saveRef = useRef(null);
  useEffect(() => {
    const onKey = event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); saveRef.current?.('draft'); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!isNew && !post) return <div className="adm-empty"><h2>This post was not found.</h2><Link to="/social" className="button button-secondary">Back to posts</Link></div>;

  const setSelection = touch(ids => {
    setSelected(ids);
    if (tab !== 'all' && !ids.includes(tab)) setTab('all');
  });
  const setEditingText = touch(value => {
    if (tabAccount && custom[tabAccount.id] != null) setCustom(all => ({ ...all, [tabAccount.id]: value }));
    else setBody(value);
  });
  const insert = snippet => {
    const el = textRef.current;
    const current = editingText;
    const start = el ? el.selectionStart : current.length;
    const end = el ? el.selectionEnd : current.length;
    const before = current.slice(0, start);
    const glue = snippet.startsWith('#') && before && !/\s$/.test(before) ? ' ' : '';
    const next = before + glue + snippet + current.slice(end);
    setEditingText(next);
    requestAnimationFrame(() => { if (el) { el.focus(); const pos = start + glue.length + snippet.length; el.setSelectionRange(pos, pos); } });
  };
  const saveSets = next => { setSets(next); localStorage.setItem(SETS_KEY, JSON.stringify(next)); };

  async function addFiles(files, onItem = item => setMedia(current => [...current, item])) {
    const list = [...files];
    if (!list.length) return;
    dirty.current = true;
    setUploading(n => n + list.length);
    for (const file of list) {
      try { onItem(await uploadMedia(file)); } catch (error) { toast(friendlyError(error), 'error'); } finally { setUploading(n => n - 1); }
    }
  }
  const moveMedia = touch((index, delta) => setMedia(list => {
    const next = [...list];
    const [item] = next.splice(index, 1);
    next.splice(Math.max(0, Math.min(next.length, index + delta)), 0, item);
    return next;
  }));
  const patchMedia = touch((index, patch) => setMedia(list => list.map((m, i) => (i === index ? { ...m, ...patch } : m))));

  const setPart = touch((index, patch) => setThread(list => list.map((p, i) => (i === index ? { ...p, ...patch } : p))));
  const splitIntoThread = touch(() => {
    const source = editingText;
    const parts = splitThread(source, PLATFORMS.threads.limit);
    if (parts.length < 2) return;
    const threadsAccounts = chosen.filter(a => a.platform === 'threads');
    setCustom(all => ({ ...all, ...Object.fromEntries(threadsAccounts.map(a => [a.id, parts[0]])) }));
    setThread(list => [...parts.slice(1).map(text => ({ text, media: [] })), ...list]);
    toast(`Threads gets a thread of ${parts.length}. Other platforms keep the full text.`);
  });

  async function save(mode) {
    setTried(true);
    if (mode !== 'draft') {
      if (!chosen.length) { toast('Pick at least one account.', 'error'); return; }
      if (blocking.length) { toast('Fix the issues listed under Checks first.', 'error'); checksRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (mode === 'schedule' && (!when || Number.isNaN(new Date(when).getTime()))) { toast('Pick a date and time.', 'error'); return; }
      if (mode === 'schedule' && new Date(when) < Date.now() - 60000) { toast('That time has passed. Pick a later time, or use Post now.', 'error'); return; }
    }
    if (uploading) { toast('Wait for the uploads to finish.', 'error'); return; }
    setBusy(mode);
    try {
      const row = {
        body, media,
        status: mode === 'draft' ? 'draft' : 'scheduled',
        scheduled_at: mode === 'now' ? new Date().toISOString() : when ? new Date(when).toISOString() : null,
        // labels needs migration 800; send it only when there is something to store or the column exists.
        ...(labels.length || (post && 'labels' in post) ? { labels } : {}),
      };
      let postId = post?.id;
      if (postId) {
        const { error } = await supabase.from('social_posts').update(row).eq('id', postId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from('social_posts').insert(row).select('id').single();
        if (error) throw error;
        postId = data.id;
      }
      const existing = post?.targets || [];
      const drop = existing.filter(t => !selected.includes(t.account_id) && t.status !== 'published').map(t => t.id);
      if (drop.length) {
        const { error } = await supabase.from('social_post_targets').delete().in('id', drop);
        if (error) throw error;
      }
      const rows = chosen.map(account => {
        const before = existing.find(t => t.account_id === account.id);
        const own = custom[account.id];
        return {
          ...(before ? { id: before.id } : {}),
          post_id: postId, account_id: account.id, platform: account.platform,
          body: own == null || own === body ? null : own,
          options: optionsFor(account),
          status: 'pending', error: null, attempts: 0, state: {}, next_attempt_at: null,
        };
      });
      if (rows.length) {
        const { error } = await supabase.from('social_post_targets').upsert(rows, { onConflict: 'id' });
        if (error) throw error;
      }
      dirty.current = false;
      if (mode === 'now') {
        toast('Posting now…');
        publishNow(postId).then(reload, error => toast(error.message, 'error'));
      } else {
        toast(mode === 'draft' ? 'Draft saved.' : `Scheduled for ${fmtWhen(row.scheduled_at)}.`);
      }
      await reload();
      navigate('/social');
    } catch (error) {
      const message = friendlyError(error);
      toast(/labels/.test(message) ? 'Labels need the latest database update (migration 800). Remove the labels or apply it.' : message, 'error');
    } finally {
      setBusy('');
    }
  }
  saveRef.current = mode => { if (!busy && editable) save(mode); };

  async function afterDelete() {
    setConfirmDelete(false);
    dirty.current = false;
    await reload();
    navigate('/social');
  }

  // Read-only view once something has gone out (or is mid-upload).
  if (post && !editable) {
    const state = postState(post);
    return <>
      <div className="adm-head">
        <div><Link back to="/social" className="adm-back">← Posts</Link><h1>Post</h1></div>
        <div className="adm-head-actions">
          {post.targets.some(t => t.status === 'failed') && <button type="button" className="button button-secondary" disabled={!!busy} onClick={async () => {
            setBusy('retry');
            try { await retryFailed(post); toast('Trying again…'); publishNow(post.id).then(reload, e => toast(e.message, 'error')); await reload(); } catch (e) { toast(friendlyError(e), 'error'); } finally { setBusy(''); }
          }}><Icon name="activity" /> Retry failed</button>}
          {state !== 'publishing' && <button type="button" className="adm-delete-link" onClick={() => setConfirmDelete(true)}><Icon name="trash" /> Delete</button>}
          <Link to={`/social/new?copy=${post.id}`} className="button button-primary"><Icon name="copy" /> Duplicate</Link>
        </div>
      </div>
      {confirmDelete && <DeleteDialog post={post} onClose={() => setConfirmDelete(false)} onDeleted={afterDelete} />}
      <div className="adm-form-grid">
        <div className="adm-card">
          <h2>{STATE_LABEL[state]}{post.scheduled_at ? ` · ${fmtWhen(post.scheduled_at)}` : ''}</h2>
          {post.labels?.length > 0 && <div className="soc-labels">{post.labels.map(l => <span key={l} className="soc-label">{l}</span>)}</div>}
          {post.body && <p className="soc-pv-text">{post.body}</p>}
          {post.media.length > 0 && <div className="soc-media-grid">{post.media.map((m, i) => <div className="soc-media" key={i}><Thumb item={m} /></div>)}</div>}
        </div>
        <div className="adm-card">
          <h2>Results</h2>
          <ul className="soc-results">{post.targets.map(t => {
            const account = accounts.find(a => a.id === t.account_id);
            const parts = t.options?.thread?.length || 0;
            const done = (t.state?.parts || []).filter(p => p?.published_id).length;
            return <li key={t.id}>
              <AccountAvatar account={account || { platform: t.platform, name: PLATFORMS[t.platform]?.label }} />
              <span><b>{account?.name || `${PLATFORMS[t.platform]?.label} (disconnected)`}</b>
                <small>{t.status === 'published' ? `Published ${t.published_at ? fmtWhen(t.published_at) : ''}` : t.status === 'failed' ? 'Failed' : 'Posting…'}{parts > 0 && ` · thread ${Math.min(done + (t.state?.published_id ? 1 : 0), parts + 1)}/${parts + 1}`}</small>
                {t.error && <em className="soc-error">{t.error}</em>}
                {t.state?.thumb_error && <em className="soc-muted">Thumbnail not set: {t.state.thumb_error}</em>}
              </span>
              {t.external_url && <a className="adm-icon-btn" href={t.external_url} target="_blank" rel="noopener noreferrer" title="Open the live post"><Icon name="external" /><span className="sr-only">Open</span></a>}
            </li>;
          })}</ul>
        </div>
      </div>
    </>;
  }

  const editingLimitPlatforms = tabAccount ? [tabAccount.platform] : [...new Set(chosen.filter(a => custom[a.id] == null).map(a => a.platform))];
  const tags = hashtagsIn(editingText);
  // Offer to split when a Threads account would get this text and it is over 500.
  const canSplit = count(editingText) > PLATFORMS.threads.limit && chosen.some(a => a.platform === 'threads' && (tabAccount ? a.id === tabAccount.id : custom[a.id] == null));
  const scheduleLabel = when && !Number.isNaN(new Date(when).getTime()) ? fmtWhen(new Date(when)) : '';

  return <div className="soc-composer">
    <div className="adm-head">
      <div><Link back to="/social" className="adm-back">← Posts</Link><h1>{isNew ? 'New post' : 'Edit post'}</h1></div>
      {post && <div className="adm-head-actions"><button type="button" className="adm-delete-link" onClick={() => setConfirmDelete(true)}><Icon name="trash" /> Delete</button></div>}
    </div>

    <div className="soc-compose-grid">
      <div className="soc-compose-main">
        {/* 1. Accounts */}
        <section className="adm-card soc-step">
          <h2><span className="soc-step-n">1</span> Accounts</h2>
          <AccountPicker accounts={usable} selected={selected} onChange={setSelection} Link={Link} />
          {tried && !chosen.length && <em className="adm-field-error">Pick at least one account.</em>}
        </section>

        {/* 2. Text */}
        <section className="adm-card soc-step">
          <h2><span className="soc-step-n">2</span> Text</h2>
          {chosen.length > 0 && <div className="soc-tabs" role="tablist" aria-label="Text for">
            <button type="button" role="tab" aria-selected={tab === 'all'} className={tab === 'all' ? 'active' : ''} onClick={() => setTab('all')}><Icon name="users" /> All accounts</button>
            {chosen.map(account => <button key={account.id} type="button" role="tab" aria-selected={tab === account.id} className={tab === account.id ? 'active' : ''}
              onClick={() => { setTab(account.id); setPreviewId(account.id); }} title={`${account.name} · ${PLATFORMS[account.platform].label}`}>
              <span className={`soc-tab-icon is-${account.platform}`}><PlatformIcon platform={account.platform} /></span>
              <span className="soc-tab-name">{account.name.split('|')[0].trim()}</span>
              {custom[account.id] != null && <i className="soc-dot" title="Own text" />}
            </button>)}
          </div>}

          {tabAccount && <Switch label={`Own text for ${tabAccount.name} (${PLATFORMS[tabAccount.platform].label})`} hint="Off: uses the text from All accounts."
            checked={custom[tabAccount.id] != null} onChange={touch(on => setCustom(all => { const next = { ...all }; if (on) next[tabAccount.id] = body; else delete next[tabAccount.id]; return next; }))} />}

          {(!tabAccount || custom[tabAccount.id] != null) && <div className="soc-editor">
            <textarea ref={textRef} rows={9} value={editingText} onChange={event => setEditingText(event.target.value)}
              placeholder={tabAccount ? `Text for ${PLATFORMS[tabAccount.platform].label}` : 'What do you want to share?'} aria-label="Post text" />
            <div className="soc-toolbar">
              <Popover label="Emoji" icon={<span aria-hidden="true">🙂</span>}>{close => <div className="soc-emoji">
                {EMOJI.map(e => <button key={e} type="button" onClick={() => { insert(e); close(); }}>{e}</button>)}
              </div>}</Popover>
              <Popover label="Hashtags" icon={<Icon name="tag" />}>{close => <div className="soc-sets">
                {sets.length ? <ul>{sets.map(s => <li key={s.name}>
                  <button type="button" className="soc-set" onClick={() => { insert(`\n\n${s.tags.join(' ')}`); close(); }}><b>{s.name}</b><small>{s.tags.join(' ')}</small></button>
                  <button type="button" className="adm-icon-btn" onClick={() => saveSets(sets.filter(x => x.name !== s.name))} aria-label={`Delete ${s.name}`}><Icon name="trash" /></button>
                </li>)}</ul> : <p className="soc-muted">No saved hashtag sets yet.</p>}
                <form onSubmit={event => { event.preventDefault(); if (!setName.trim() || !tags.length) return; saveSets([...sets.filter(s => s.name !== setName.trim()), { name: setName.trim(), tags }]); setSetName(''); }}>
                  <input value={setName} onChange={event => setSetName(event.target.value)} placeholder={tags.length ? `Save ${tags.length} hashtags as…` : 'Write #hashtags first'} disabled={!tags.length} aria-label="Hashtag set name" />
                  <button type="submit" className="button button-secondary" disabled={!tags.length || !setName.trim()}>Save</button>
                </form>
              </div>}</Popover>
              {canSplit && <button type="button" className="soc-tool is-accent" onClick={splitIntoThread}><Icon name="layers" /><span>Split into Threads thread</span></button>}
              <span className="soc-spacer" />
              {tags.length > 0 && <span className="soc-count-chip" title={tags.join(' ')}># {tags.length}</span>}
              {editingLimitPlatforms.map(p => {
                const n = count(editingText);
                const limit = PLATFORMS[p].limit;
                const pct = Math.min(1, n / limit);
                return <span key={p} className={`soc-count-chip${n > limit ? ' is-over' : pct > 0.9 ? ' is-near' : ''}`} title={`${PLATFORMS[p].label}: ${n} of ${limit}`}>
                  <svg viewBox="0 0 20 20" className="soc-ring" aria-hidden="true"><circle cx="10" cy="10" r="8" /><circle cx="10" cy="10" r="8" style={{ strokeDasharray: `${pct * 50.3} 50.3` }} /></svg>
                  <PlatformIcon platform={p} /> {limit - n < 100 || n > limit ? limit - n : n}
                </span>;
              })}
            </div>
          </div>}
        </section>

        {/* Threads: more parts */}
        {hasThreads && <section className="adm-card soc-step">
          <h2><span className={`soc-step-n is-threads`}><PlatformIcon platform="threads" /></span> Thread <small className="soc-h-note">Threads only · each part up to 500 characters</small></h2>
          <ol className="soc-thread">
            <li className="is-first"><span className="soc-thread-dot" /><p className="soc-muted">Part 1 is the text above{chosen.some(a => a.platform === 'threads' && custom[a.id] != null) ? ' (Threads’ own text)' : ''}.</p></li>
            {thread.map((part, index) => <li key={index}>
              <span className="soc-thread-dot" />
              <div className="soc-thread-body">
                <div className="soc-thread-head"><b>Part {index + 2}</b>
                  <span className={`soc-count-chip${count(part.text) > 500 ? ' is-over' : ''}`}>{count(part.text)}/500</span>
                  <span className="soc-spacer" />
                  <button type="button" className="adm-icon-btn" disabled={index === 0} onClick={touch(() => setThread(list => { const n = [...list]; [n[index - 1], n[index]] = [n[index], n[index - 1]]; return n; }))} aria-label="Move up">↑</button>
                  <button type="button" className="adm-icon-btn" disabled={index === thread.length - 1} onClick={touch(() => setThread(list => { const n = [...list]; [n[index + 1], n[index]] = [n[index], n[index + 1]]; return n; }))} aria-label="Move down">↓</button>
                  <button type="button" className="adm-icon-btn" onClick={touch(() => setThread(list => list.filter((_, i) => i !== index)))} aria-label={`Remove part ${index + 2}`}><Icon name="trash" /></button>
                </div>
                <textarea rows={3} value={part.text || ''} onChange={event => setPart(index, { text: event.target.value })} placeholder="Continue the thread…" aria-label={`Thread part ${index + 2}`} />
                <div className="soc-thread-media">
                  {(part.media || []).map((m, mi) => <span key={mi} className="soc-thread-thumb"><Thumb item={m} />
                    <button type="button" onClick={() => setPart(index, { media: part.media.filter((_, i) => i !== mi) })} aria-label="Remove"><Icon name="close" /></button></span>)}
                  <label className="soc-link-btn"><Icon name="image" /> Add media
                    <input type="file" hidden multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
                      onChange={event => { addFiles(event.target.files, item => setThread(list => list.map((p, i) => (i === index ? { ...p, media: [...(p.media || []), item] } : p)))); event.target.value = ''; }} />
                  </label>
                </div>
              </div>
            </li>)}
          </ol>
          <button type="button" className="button button-secondary" onClick={touch(() => setThread(list => [...list, { text: '', media: [] }]))}><Icon name="plus" /> Add to thread</button>
        </section>}

        {/* 3. Media */}
        <section className="adm-card soc-step">
          <h2><span className="soc-step-n">3</span> Media <small className="soc-h-note">{media.length ? `${media.length} file${media.length === 1 ? '' : 's'} · drag to reorder` : 'Photos or one video'}</small></h2>
          <div className={`adm-drop soc-drop${over ? ' is-over' : ''}`}
            onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
            onDrop={event => { if (!event.dataTransfer.files.length) return; event.preventDefault(); setOver(false); addFiles(event.dataTransfer.files); }}>
            {media.length > 0 && <div className="soc-media-grid">{media.map((item, index) => <div className="soc-media" key={item.url} draggable
              onDragStart={event => { event.dataTransfer.setData('text/x-soc-media', String(index)); event.dataTransfer.effectAllowed = 'move'; }}
              onDragOver={event => { if (event.dataTransfer.types.includes('text/x-soc-media')) event.preventDefault(); }}
              onDrop={event => { const from = Number(event.dataTransfer.getData('text/x-soc-media')); if (Number.isNaN(from) || event.dataTransfer.files.length) return; event.preventDefault(); event.stopPropagation(); moveMedia(from, index - from); }}>
              <Thumb item={item} />
              <span className="soc-media-n">{index + 1}</span>
              {item.type === 'video' && <span className="soc-media-badge"><Icon name="play" /> {item.duration ? fmtDur(item.duration) : 'Video'}</span>}
              <div className="soc-media-actions">
                <button type="button" onClick={() => moveMedia(index, -1)} disabled={index === 0} aria-label="Move earlier">‹</button>
                <button type="button" onClick={() => moveMedia(index, 1)} disabled={index === media.length - 1} aria-label="Move later">›</button>
                <button type="button" onClick={touch(() => setMedia(list => list.filter((_, i) => i !== index)))} aria-label="Remove"><Icon name="close" /></button>
              </div>
              {item.type === 'video'
                ? <button type="button" className="soc-cover-btn" onClick={() => setCoverIndex(index)}><Icon name="image" /> {item.cover_url ? 'Change cover' : 'Set cover'}</button>
                : <input className="soc-alt" placeholder="Alt text" aria-label={`Alt text for photo ${index + 1}`} value={item.alt || ''} onChange={event => patchMedia(index, { alt: event.target.value })} />}
            </div>)}</div>}
            <button type="button" className="adm-drop-empty soc-drop-add" onClick={() => fileRef.current?.click()} disabled={uploading > 0}>
              <Icon name="upload" /><b>{uploading ? `Uploading ${uploading}…` : media.length ? 'Add more' : 'Add photos or a video'}</b>
              <small>Drop files here. Photos become JPEG; videos MP4 or MOV, up to 50 MB.</small>
            </button>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" multiple hidden onChange={event => { addFiles(event.target.files); event.target.value = ''; }} />
          </div>
        </section>

        {/* 4. Platform settings */}
        {chosenPlatforms.some(p => p !== 'threads') && <section className="adm-card soc-step">
          <h2><span className="soc-step-n">4</span> Platform settings</h2>
          <div className="soc-settings">
            {chosenPlatforms.filter(p => p !== 'threads').map(p => <details key={p} className="soc-setting" open={['youtube', 'tiktok'].includes(p)}>
              <summary><span className={`soc-tab-icon is-${p}`}><PlatformIcon platform={p} /></span><b>{PLATFORMS[p].label}</b>
                <small>{chosen.filter(a => a.platform === p).map(a => a.name.split('|')[0].trim()).join(', ')}</small><Icon name="chevron" /></summary>
              <div className="soc-setting-body">
                <PlatformSettings platform={p} options={settings[p] || {}} media={media} accounts={chosen.filter(a => a.platform === p)}
                  onChange={touch(value => setSettings(all => ({ ...all, [p]: value })))} />
              </div>
            </details>)}
          </div>
        </section>}
      </div>

      <aside className="soc-compose-side">
        <section className="adm-card">
          <h2>When</h2>
          <WhenPicker value={when} onChange={touch(setWhen)} />
          <TagInput label="Labels" value={labels} onChange={touch(setLabels)} placeholder="campaign, client…" suggestions={allLabels} normalize={t => t.toLowerCase().slice(0, 40)}
            hint="Private: for sorting posts and the calendar. Never posted." />
        </section>

        <section className="adm-card soc-preview-card">
          <div className="soc-preview-head"><h2>Preview</h2>{previewAccount && <small>{PLATFORMS[previewAccount.platform].label}</small>}</div>
          {chosen.length > 1 && <div className="soc-preview-pick" role="tablist" aria-label="Preview for">
            {chosen.map(account => <button key={account.id} type="button" role="tab" aria-selected={previewAccount?.id === account.id} className={previewAccount?.id === account.id ? 'active' : ''}
              onClick={() => setPreviewId(account.id)} title={`${account.name} · ${PLATFORMS[account.platform].label}`}>
              <AccountAvatar account={account} size={30} />
              {checks.find(c => c.account.id === account.id)?.errors.length > 0 && <i className="soc-pick-bad" aria-label="Has issues" />}
            </button>)}
          </div>}
          <Preview account={previewAccount} text={previewAccount ? textFor(previewAccount) : body} media={media} options={previewAccount ? optionsFor(previewAccount) : {}} />
        </section>

        <section className="adm-card" ref={checksRef}>
          <h2>Checks</h2>
          {!chosen.length ? <p className="soc-muted">Pick accounts to check the post against each platform.</p>
            : <ul className="soc-checks">{checks.map(({ account, errors, notes }) => <li key={account.id} className={errors.length ? 'is-bad' : ''}>
              <button type="button" className="soc-check-head" onClick={() => setPreviewId(account.id)}><span className={`soc-tab-icon is-${account.platform}`}><PlatformIcon platform={account.platform} /></span> <b>{account.name}</b> <span className="soc-check-mark">{errors.length ? <><Icon name="alert" /> {errors.length}</> : <><Icon name="check" /> Ready</>}</span></button>
              {[...errors, ...notes].map(line => <small key={line} className={errors.includes(line) ? 'is-err' : ''}>{line}</small>)}
            </li>)}</ul>}
        </section>
      </aside>
    </div>

    <div className="soc-actionbar" role="region" aria-label="Post actions">
      <div className="soc-actionbar-info">
        {chosen.length ? <>
          <span className="soc-picked-faces">{chosen.slice(0, 6).map(a => <AccountAvatar key={a.id} account={a} size={24} />)}</span>
          <span>{chosen.length} account{chosen.length === 1 ? '' : 's'}</span>
          {blocking.length ? <button type="button" className="soc-issues" onClick={() => checksRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}><Icon name="alert" /> {blocking.length} to fix</button>
            : <span className="soc-ready"><Icon name="check" /> Ready</span>}
        </> : <span className="soc-muted">No accounts picked</span>}
      </div>
      <div className="soc-actionbar-btns">
        <button type="button" className="button button-secondary" disabled={!!busy || uploading > 0} onClick={() => save('draft')} title="Ctrl/⌘ + S">{busy === 'draft' ? 'Saving…' : 'Save draft'}</button>
        <button type="button" className="button button-secondary" disabled={!!busy || uploading > 0} onClick={() => save('now')}><Icon name="send" /> {busy === 'now' ? 'Starting…' : 'Post now'}</button>
        <button type="button" className="button button-primary" disabled={!!busy || uploading > 0} onClick={() => save('schedule')}><Icon name="clock" /> {busy === 'schedule' ? 'Saving…' : <>Schedule{scheduleLabel && <span className="soc-when-label"> · {scheduleLabel}</span>}</>}</button>
      </div>
    </div>

    {coverIndex >= 0 && media[coverIndex] && <CoverEditor item={media[coverIndex]} onClose={() => setCoverIndex(-1)}
      onSave={patch => { patchMedia(coverIndex, patch); setCoverIndex(-1); toast(patch.cover_url ? 'Cover set.' : 'Cover removed.'); }} />}
    {confirmDelete && <DeleteDialog post={post} onClose={() => setConfirmDelete(false)} onDeleted={afterDelete} />}
  </div>;
}

/** Copy of a post for "Duplicate": same text, media, accounts and labels, as a new draft. */
export function copyFrom(post) {
  if (!post) return null;
  return {
    body: post.body, media: post.media, labels: post.labels || [],
    targets: post.targets.filter(t => t.account_id).map(t => ({ account_id: t.account_id, platform: t.platform, body: t.body, options: t.options || {} })),
  };
}

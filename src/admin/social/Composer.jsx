// Write once, pick accounts, tweak per platform if needed, then schedule, post now, or keep as a draft.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Icon } from '../../ui/shared';
import { ConfirmDialog, Field, Switch, friendlyError, toast } from '../controls';
import { PLATFORMS, PlatformIcon, TIKTOK_PRIVACY, YOUTUBE_PRIVACY, checkTarget } from './platforms';
import { STATE_LABEL, isEditable, postState, publishNow, retryFailed, uploadMedia } from './data';

const pad = n => String(n).padStart(2, '0');
const toLocalInput = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
const fmtWhen = value => new Intl.DateTimeFormat('en-MY', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(value));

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

function Avatar({ account, size = 28 }) {
  const [broken, setBroken] = useState(false);
  return <span className="soc-avatar" style={{ width: size, height: size }}>
    {account?.avatar_url && !broken
      ? <img src={account.avatar_url} alt="" onError={() => setBroken(true)} referrerPolicy="no-referrer" />
      : (account?.name || '?').slice(0, 1).toUpperCase()}
    <i><PlatformIcon platform={account?.platform} /></i>
  </span>;
}
export { Avatar };

function MediaThumb({ item }) {
  return item.type === 'video'
    ? <video src={`${item.url}#t=0.5`} muted playsInline preload="metadata" />
    : <img src={item.url} alt={item.alt || ''} />;
}

// ---------------------------------------------------------------------------
// Preview: roughly how the post reads on each platform.
// ---------------------------------------------------------------------------
function Preview({ account, text, media, options }) {
  if (!account) return <p className="soc-muted">Pick an account to see a preview.</p>;
  const p = account.platform;
  const head = <div className="soc-pv-head"><Avatar account={account} size={32} /><span><b>{account.name}</b><small>{account.handle || PLATFORMS[p].label} · Just now</small></span></div>;
  const grid = media.length > 0 && <div className={`soc-pv-media n${Math.min(media.length, 4)}`}>
    {media.slice(0, 4).map((m, i) => <div key={m.url}><MediaThumb item={m} />{i === 3 && media.length > 4 && <span>+{media.length - 4}</span>}</div>)}
  </div>;
  const body = text.trim() ? <p className="soc-pv-text">{[...text].length > 600 ? `${[...text].slice(0, 600).join('')}…` : text}</p> : null;
  if (p === 'instagram') return <div className="soc-pv">{head}{grid || <div className="soc-pv-blank">Add a photo or video</div>}{body && <p className="soc-pv-text"><b>{account.handle?.replace('@', '') || account.name}</b> {body.props.children}</p>}</div>;
  if (p === 'youtube') return <div className="soc-pv">{grid || <div className="soc-pv-blank">Add a video</div>}<p className="soc-pv-title">{options.title || text.split('\n')[0] || 'Untitled'}</p>{head}</div>;
  if (p === 'tiktok') return <div className="soc-pv">{grid || <div className="soc-pv-blank">Add a video</div>}{head}{body}</div>;
  return <div className="soc-pv">{head}{body}{grid}</div>;
}

// ---------------------------------------------------------------------------
// Options shown on an account's own tab.
// ---------------------------------------------------------------------------
function PlatformOptions({ platform, options, onChange }) {
  const set = (key, value) => onChange({ ...options, [key]: value });
  if (platform === 'youtube') return <>
    <Field label="YouTube title" hint={`${[...(options.title || '')].length}/100. Empty uses the first line of the text.`}>
      <input value={options.title || ''} maxLength={100} onChange={event => set('title', event.target.value)} />
    </Field>
    <Field label="Visibility" hint="Until Google approves the app, YouTube keeps uploads private whatever you pick.">
      <select value={options.privacy || 'public'} onChange={event => set('privacy', event.target.value)}>
        {YOUTUBE_PRIVACY.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </Field>
    <Switch label="Made for kids" checked={options.made_for_kids === true} onChange={value => set('made_for_kids', value)} />
  </>;
  if (platform === 'tiktok') return <>
    <Field label="Who can see this video" hint="Before TikTok approves the app, only “Only me” works.">
      <select value={options.privacy || ''} onChange={event => set('privacy', event.target.value)} aria-invalid={!options.privacy}>
        <option value="" disabled>Choose…</option>
        {TIKTOK_PRIVACY.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </Field>
    <Switch label="Allow comments" checked={options.allow_comment !== false} onChange={value => set('allow_comment', value)} />
    <Switch label="Allow Duet" checked={options.allow_duet !== false} onChange={value => set('allow_duet', value)} />
    <Switch label="Allow Stitch" checked={options.allow_stitch !== false} onChange={value => set('allow_stitch', value)} />
    <p className="soc-muted">By posting, you agree to TikTok’s <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noopener noreferrer">Music Usage Confirmation</a>.</p>
  </>;
  if (platform === 'instagram') return <Switch label="Show Reels in the feed too" hint="Only for a single video." checked={options.share_to_feed !== false} onChange={value => set('share_to_feed', value)} />;
  return null;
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
  const [custom, setCustom] = useState(() => Object.fromEntries((seed?.targets || []).filter(t => t.account_id).map(t => [t.account_id, { body: t.body, options: t.options || {} }])));
  const [when, setWhen] = useState(() => (post?.scheduled_at ? toLocalInput(new Date(post.scheduled_at)) : defaultWhen()));
  const [tab, setTab] = useState('all');
  const [previewId, setPreviewId] = useState(null);
  const [uploading, setUploading] = useState(0);
  const [busy, setBusy] = useState('');
  const [over, setOver] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [tried, setTried] = useState(false);
  const fileRef = useRef(null);
  const dirty = useRef(false);
  const touch = fn => (...args) => { dirty.current = true; fn(...args); };

  useEffect(() => {
    const onLeave = event => { if (dirty.current) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, []);

  const chosen = selected.map(accountId => accounts.find(a => a.id === accountId)).filter(Boolean);
  const textFor = account => custom[account.id]?.body ?? body;
  const optionsFor = account => custom[account.id]?.options || {};
  const checks = useMemo(() => chosen.map(account => ({ account, ...checkTarget(account.platform, textFor(account), media, optionsFor(account)) })), [chosen, body, media, custom]); // eslint-disable-line react-hooks/exhaustive-deps
  const blocking = checks.filter(c => c.errors.length);
  const previewAccount = chosen.find(a => a.id === previewId) || chosen[0];
  const tabAccount = chosen.find(a => a.id === tab);

  if (!isNew && !post) return <div className="adm-empty"><h2>This post was not found.</h2><Link to="/social" className="button button-secondary">Back to posts</Link></div>;

  const toggle = touch(accountId => {
    setSelected(list => (list.includes(accountId) ? list.filter(x => x !== accountId) : [...list, accountId]));
    if (tab === accountId) setTab('all');
  });
  const setCustomFor = touch((accountId, patch) => setCustom(all => ({ ...all, [accountId]: { body: all[accountId]?.body ?? null, options: all[accountId]?.options || {}, ...patch } })));

  async function addFiles(files) {
    const list = [...files];
    if (!list.length) return;
    dirty.current = true;
    setUploading(n => n + list.length);
    for (const file of list) {
      try {
        const item = await uploadMedia(file);
        setMedia(current => [...current, item]);
      } catch (error) {
        toast(friendlyError(error), 'error');
      } finally {
        setUploading(n => n - 1);
      }
    }
  }
  const moveMedia = touch((index, delta) => setMedia(list => {
    const next = [...list];
    const [item] = next.splice(index, 1);
    next.splice(Math.max(0, Math.min(next.length, index + delta)), 0, item);
    return next;
  }));

  async function save(mode) {
    setTried(true);
    if (mode !== 'draft') {
      if (!chosen.length) { toast('Pick at least one account.', 'error'); return; }
      if (blocking.length) { toast('Fix the issues listed under Checks first.', 'error'); return; }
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
        const own = custom[account.id]?.body;
        return {
          ...(before ? { id: before.id } : {}),
          post_id: postId, account_id: account.id, platform: account.platform,
          body: own === null || own === undefined || own === body ? null : own,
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
      toast(friendlyError(error), 'error');
    } finally {
      setBusy('');
    }
  }

  async function remove() {
    setBusy('delete');
    const { error } = await supabase.from('social_posts').delete().eq('id', post.id);
    setBusy('');
    if (error) { toast(friendlyError(error), 'error'); return; }
    dirty.current = false;
    toast('Post deleted.');
    await reload();
    navigate('/social');
  }

  // Read-only view once something has gone out (or is mid-upload).
  if (post && !editable) {
    const state = postState(post);
    return <>
      <div className="adm-head">
        <div><Link to="/social" className="adm-back">← Posts</Link><h1>Post</h1></div>
        <div className="adm-head-actions">
          {post.targets.some(t => t.status === 'failed') && <button type="button" className="button button-secondary" disabled={!!busy} onClick={async () => {
            setBusy('retry');
            try { await retryFailed(post); toast('Trying again…'); publishNow(post.id).then(reload, e => toast(e.message, 'error')); await reload(); } catch (e) { toast(friendlyError(e), 'error'); } finally { setBusy(''); }
          }}><Icon name="activity" /> Retry failed</button>}
          <Link to={`/social/new?copy=${post.id}`} className="button button-primary"><Icon name="copy" /> Duplicate</Link>
        </div>
      </div>
      <div className="adm-form-grid">
        <div className="adm-card">
          <h2>{STATE_LABEL[state]} · {post.scheduled_at ? fmtWhen(post.scheduled_at) : ''}</h2>
          {post.body && <p className="soc-pv-text">{post.body}</p>}
          {post.media.length > 0 && <div className="soc-media-grid">{post.media.map(m => <div className="soc-media" key={m.url}><MediaThumb item={m} /></div>)}</div>}
        </div>
        <div className="adm-card">
          <h2>Results</h2>
          <ul className="soc-results">{post.targets.map(t => {
            const account = accounts.find(a => a.id === t.account_id);
            return <li key={t.id}>
              <Avatar account={account || { platform: t.platform, name: PLATFORMS[t.platform]?.label }} />
              <span><b>{account?.name || `${PLATFORMS[t.platform]?.label} (disconnected)`}</b>
                <small>{t.status === 'published' ? `Published ${t.published_at ? fmtWhen(t.published_at) : ''}` : t.status === 'failed' ? 'Failed' : 'Posting…'}</small>
                {t.error && <em className="soc-error">{t.error}</em>}
              </span>
              {t.external_url && <a className="adm-icon-btn" href={t.external_url} target="_blank" rel="noopener noreferrer" title="Open the live post"><Icon name="external" /><span className="sr-only">Open</span></a>}
            </li>;
          })}</ul>
        </div>
      </div>
    </>;
  }

  return <>
    <div className="adm-head">
      <div><Link to="/social" className="adm-back">← Posts</Link><h1>{isNew ? 'New post' : 'Edit post'}</h1></div>
      {post && <div className="adm-head-actions"><button type="button" className="adm-delete-link" onClick={() => setConfirmDelete(true)}><Icon name="trash" /> Delete</button></div>}
    </div>

    <div className="adm-form-grid soc-compose">
      <div className="adm-form-main">
        <section className="adm-card">
          <h2>Post to</h2>
          {usable.length ? <div className="soc-chips" role="group" aria-label="Accounts">
            {usable.map(account => <button key={account.id} type="button" className="soc-chip" aria-pressed={selected.includes(account.id)} onClick={() => toggle(account.id)}>
              <Avatar account={account} size={26} /><span>{account.name}<small>{PLATFORMS[account.platform].label}</small></span>
              {selected.includes(account.id) && <Icon name="check" />}
            </button>)}
          </div> : <p className="soc-muted">No accounts connected yet. <Link to="/social/accounts">Connect one</Link>.</p>}
          {tried && !chosen.length && <em className="adm-field-error">Pick at least one account.</em>}
        </section>

        <section className="adm-card">
          <div className="soc-tabs" role="tablist" aria-label="Text for">
            <button type="button" role="tab" aria-selected={tab === 'all'} className={tab === 'all' ? 'active' : ''} onClick={() => setTab('all')}>All accounts</button>
            {chosen.map(account => <button key={account.id} type="button" role="tab" aria-selected={tab === account.id} className={tab === account.id ? 'active' : ''} onClick={() => setTab(account.id)}>
              <PlatformIcon platform={account.platform} /> {account.name}{custom[account.id]?.body != null && <i className="soc-dot" title="Custom text" />}
            </button>)}
          </div>
          {tab === 'all' || !tabAccount ? <>
            <Field label="Text" hint="Hashtags and links work as usual. Each account can have its own version in its tab.">
              <textarea rows={8} value={body} onChange={event => touch(setBody)(event.target.value)} placeholder="What do you want to share?" />
            </Field>
            {chosen.length > 0 && <div className="soc-counts">{[...new Set(chosen.map(a => a.platform))].map(p => {
              const n = [...body].length;
              return <span key={p} className={n > PLATFORMS[p].limit ? 'is-over' : ''}><PlatformIcon platform={p} /> {n}/{PLATFORMS[p].limit}</span>;
            })}</div>}
          </> : <>
            <Switch label={`Own text for ${tabAccount.name}`} hint="Off: uses the text from All accounts." checked={custom[tabAccount.id]?.body != null}
              onChange={on => setCustomFor(tabAccount.id, { body: on ? body : null })} />
            {custom[tabAccount.id]?.body != null && <Field label={`Text for ${PLATFORMS[tabAccount.platform].label}`} hint={`${[...custom[tabAccount.id].body].length}/${PLATFORMS[tabAccount.platform].limit}`}>
              <textarea rows={8} value={custom[tabAccount.id].body} onChange={event => setCustomFor(tabAccount.id, { body: event.target.value })} />
            </Field>}
            <PlatformOptions platform={tabAccount.platform} options={optionsFor(tabAccount)} onChange={options => setCustomFor(tabAccount.id, { options })} />
          </>}
        </section>

        <section className="adm-card">
          <h2>Media</h2>
          <div className={`adm-drop soc-drop${over ? ' is-over' : ''}`}
            onDragOver={event => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={event => { event.preventDefault(); setOver(false); addFiles(event.dataTransfer.files); }}>
            {media.length > 0 && <div className="soc-media-grid">{media.map((item, index) => <div className="soc-media" key={item.url}>
              <MediaThumb item={item} />
              {item.type === 'video' && <span className="soc-media-badge">{item.duration ? `${Math.round(item.duration)}s` : 'Video'}</span>}
              <div className="soc-media-actions">
                <button type="button" onClick={() => moveMedia(index, -1)} disabled={index === 0} aria-label="Move earlier">‹</button>
                <button type="button" onClick={() => moveMedia(index, 1)} disabled={index === media.length - 1} aria-label="Move later">›</button>
                <button type="button" onClick={touch(() => setMedia(list => list.filter((_, i) => i !== index)))} aria-label="Remove"><Icon name="close" /></button>
              </div>
              {item.type === 'image' && <input className="soc-alt" placeholder="Alt text" aria-label={`Alt text for photo ${index + 1}`} value={item.alt || ''}
                onChange={event => touch(setMedia)(list => list.map((m, i) => (i === index ? { ...m, alt: event.target.value } : m)))} />}
            </div>)}</div>}
            <button type="button" className="adm-drop-empty soc-drop-add" onClick={() => fileRef.current?.click()} disabled={uploading > 0}>
              <Icon name="upload" /><b>{uploading ? `Uploading ${uploading}…` : 'Add photos or a video'}</b>
              <small>Drop files here. Photos are saved as JPEG; videos MP4 or MOV, up to 50 MB.</small>
            </button>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" multiple hidden onChange={event => { addFiles(event.target.files); event.target.value = ''; }} />
          </div>
        </section>
      </div>

      <aside className="adm-form-side">
        <section className="adm-card">
          <h2>When</h2>
          <Field label="Date and time" hint="Your local time.">
            <input type="datetime-local" value={when} onChange={event => touch(setWhen)(event.target.value)} />
          </Field>
          <div className="soc-actions">
            <button type="button" className="button button-primary" disabled={!!busy || uploading > 0} onClick={() => save('schedule')}><Icon name="clock" /> {busy === 'schedule' ? 'Saving…' : 'Schedule'}</button>
            <button type="button" className="button button-secondary" disabled={!!busy || uploading > 0} onClick={() => save('now')}>{busy === 'now' ? 'Starting…' : 'Post now'}</button>
            <button type="button" className="button button-secondary" disabled={!!busy || uploading > 0} onClick={() => save('draft')}>{busy === 'draft' ? 'Saving…' : 'Save draft'}</button>
          </div>
        </section>

        <section className="adm-card">
          <h2>Checks</h2>
          {!chosen.length ? <p className="soc-muted">Pick accounts to check the post against each platform.</p>
            : <ul className="soc-checks">{checks.map(({ account, errors, notes }) => <li key={account.id} className={errors.length ? 'is-bad' : ''}>
              <span className="soc-check-head"><PlatformIcon platform={account.platform} /> <b>{account.name}</b> <span className="soc-check-mark">{errors.length ? <><Icon name="close" /> Fix</> : <><Icon name="check" /> Ready</>}</span></span>
              {[...errors, ...notes].map(line => <small key={line}>{line}</small>)}
            </li>)}</ul>}
        </section>

        <section className="adm-card">
          <h2>Preview</h2>
          {chosen.length > 1 && <div className="soc-preview-pick" role="tablist" aria-label="Preview for">
            {chosen.map(account => <button key={account.id} type="button" role="tab" aria-selected={previewAccount?.id === account.id} className={previewAccount?.id === account.id ? 'active' : ''} onClick={() => setPreviewId(account.id)} title={account.name}>
              <PlatformIcon platform={account.platform} /><span className="sr-only">{account.name}</span>
            </button>)}
          </div>}
          <Preview account={previewAccount} text={previewAccount ? textFor(previewAccount) : body} media={media} options={previewAccount ? optionsFor(previewAccount) : {}} />
        </section>
      </aside>
    </div>

    {confirmDelete && <ConfirmDialog title="Delete this post?" text="It is removed from the schedule. Anything already posted stays on the platforms." busy={busy === 'delete'} onCancel={() => setConfirmDelete(false)} onConfirm={remove} />}
  </>;
}

/** Copy of a post for "Duplicate": same text, media and accounts, as a new draft. */
export function copyFrom(post) {
  if (!post) return null;
  return {
    body: post.body, media: post.media,
    targets: post.targets.filter(t => t.account_id).map(t => ({ account_id: t.account_id, body: t.body, options: t.options || {} })),
  };
}

// Dialog to add a YouTube video or a social post to an article or newsletter: paste a link, or pick one of your own
// posts published from Social (social_post_targets.external_url). Inserts :::embed {url caption} ::: (EmbedNode).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Icon } from '../../ui/shared';
import { PLATFORMS } from '../social/platforms';
import { parseEmbed, youtubeThumb } from './embeds';
import { cleanAttr } from './extensions';

const fmtWhen = value => (value ? new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value)) : '');
const firstLine = text => String(text || '').split('\n').map(s => s.trim()).find(Boolean) || '';

function thumbOf(target) {
  const media = target.social_posts?.media || [];
  const item = media[0];
  if (!item) return null;
  return item.type === 'video' ? item.cover_url || null : item.url;
}

export default function EmbedPicker({ initialUrl = '', title = 'Add a video or post', onPick, onClose }) {
  const [url, setUrl] = useState(initialUrl);
  const [caption, setCaption] = useState('');
  const [posts, setPosts] = useState(null);
  const [platform, setPlatform] = useState('all');
  const inputRef = useRef(null);
  const parsed = url.trim() ? parseEmbed(url) : null;

  useEffect(() => {
    inputRef.current?.focus();
    let live = true;
    supabase.from('social_post_targets')
      .select('id, platform, external_url, published_at, body, social_posts(body, media)')
      .eq('status', 'published').not('external_url', 'is', null)
      .order('published_at', { ascending: false }).limit(100)
      .then(({ data }) => { if (live) setPosts((data || []).filter(t => parseEmbed(t.external_url))); });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const platforms = useMemo(() => [...new Set((posts || []).map(p => p.platform))], [posts]);
  const shown = (posts || []).filter(p => platform === 'all' || p.platform === platform);
  const submit = e => {
    e.preventDefault();
    if (parsed) onPick({ url: parsed.url, caption: cleanAttr(caption) });
  };

  return (
    <div className="adm-dialog-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="adm-dialog bl-picker bl-embed-picker" role="dialog" aria-modal="true" aria-labelledby="bl-embed-title">
        <div className="bl-picker-head">
          <h2 id="bl-embed-title">{title}</h2>
          <button type="button" className="adm-icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </div>

        <form className="bl-embed-form" onSubmit={submit}>
          <label className="adm-search bl-picker-search">
            <Icon name="link" />
            <input ref={inputRef} value={url} onChange={e => setUrl(e.target.value)} placeholder="Paste a YouTube, Instagram, Facebook, Threads, LinkedIn or TikTok link" aria-label="Link" />
          </label>
          {url.trim() && <p className={`bl-embed-detect${parsed ? '' : ' is-bad'}`}>
            {!parsed ? 'That is not a link.' : parsed.src || parsed.platform === 'youtube' ? <><b>{parsed.label}</b> {parsed.platform === 'youtube' ? (parsed.vertical ? 'Short' : 'video') : 'post'}: readers see it in the article.</>
              : <><b>{parsed.platform === 'link' ? 'Link card' : parsed.label}</b>: this link is not a single post or video, so it shows as a link card.</>}
          </p>}
          <input className="bl-embed-caption-input" value={caption} onChange={e => setCaption(e.target.value)} placeholder="Caption (optional)" aria-label="Caption" maxLength={200} />
          <button type="submit" className="button button-primary" disabled={!parsed}><Icon name="plus" /> Add to the article</button>
        </form>

        <div className="bl-embed-mine">
          <div className="bl-sell-head"><h3>Your published posts</h3>
            {platforms.length > 1 && <select className="bl-link-select" value={platform} onChange={e => setPlatform(e.target.value)} aria-label="Platform">
              <option value="all">All platforms</option>
              {platforms.map(p => <option key={p} value={p}>{PLATFORMS[p]?.label || p}</option>)}
            </select>}
          </div>
          <div className="bl-picker-list" role="list">
            {posts === null ? <p className="bl-muted bl-picker-empty">Loading…</p>
              : shown.length ? shown.map(t => {
                const e = parseEmbed(t.external_url);
                const thumb = e?.platform === 'youtube' && e.id ? youtubeThumb(e.id) : thumbOf(t);
                const text = firstLine(t.body || t.social_posts?.body) || t.external_url;
                return <button key={t.id} type="button" className="bl-picker-item" onClick={() => onPick({ url: t.external_url, caption: '' })}>
                  <span className="bl-picker-thumb">{thumb ? <img src={thumb} alt="" loading="lazy" /> : (PLATFORMS[t.platform]?.label || '?').slice(0, 1)}</span>
                  <span className="bl-picker-text"><b>{text}</b><small>{PLATFORMS[t.platform]?.label || t.platform} · {fmtWhen(t.published_at)}</small></span>
                  <Icon name="plus" />
                </button>;
              }) : <p className="bl-muted bl-picker-empty">Posts you publish from Social appear here. You can also paste any link above.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

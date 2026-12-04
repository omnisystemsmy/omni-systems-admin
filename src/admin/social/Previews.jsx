// Previews that look like each platform's feed: header, text with "See more", media layout, action bar.
// Follows the admin's light/dark theme. Links and #hashtags take the platform's link colour.
import React, { useState } from 'react';
import { PLATFORMS, PlatformIcon } from './platforms';
import './previews.css';

const P = {
  like: 'M7 10v11H4V10zM7 10l4-7a2 2 0 0 1 3 2l-1 5h6a2 2 0 0 1 2 2l-2 7a2 2 0 0 1-2 2H7',
  comment: 'M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z',
  share: 'M14 5l7 7-7 7M21 12H9a6 6 0 0 0-6 6',
  heart: 'M12 20s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z',
  send: 'M22 3 11 13M22 3l-7 19-4-9-9-4z',
  bookmark: 'M6 3h12v18l-6-4-6 4z',
  repost: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18',
  music: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  play: 'M8 5v14l11-7z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  chevL: 'm15 6-6 6 6 6', chevR: 'm9 6 6 6-6 6',
  reel: 'M3 4h18v16H3zM3 9h18M8 4l3 5M14 4l3 5M10 13v5l4-2.5z',
};
const I = ({ d, fill }) => <svg className="pv-i" viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={fill ? 0 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

const fmtDur = s => { const n = Math.round(s || 0); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };

// #tags, @mentions and links in the platform's link colour.
function Rich({ text }) {
  const parts = String(text || '').split(/((?:https?:\/\/|www\.)\S+|#[\p{L}\p{N}_]+|@[\w.]+)/u);
  return parts.map((part, i) => (i % 2 ? <span key={i} className="pv-link">{part}</span> : part));
}

/** Text clipped like the platform does, with its own "more" link. */
function Clip({ text, limit, lines, more = 'See more', className = '', lead }) {
  const [open, setOpen] = useState(false);
  const chars = [...(text || '')];
  const rows = (text || '').split('\n');
  const long = chars.length > limit || (lines && rows.length > lines);
  if (!text?.trim()) return null;
  const shown = open || !long ? text : (lines && rows.length > lines ? rows.slice(0, lines).join('\n') : chars.slice(0, limit).join('')).trimEnd();
  return <p className={`pv-text ${className}`}>{lead && <b>{lead} </b>}<Rich text={shown} />{long && !open && <>… <button type="button" className="pv-more" onClick={() => setOpen(true)}>{more}</button></>}</p>;
}

function Visual({ item, fit = 'cover' }) {
  if (!item) return null;
  if (item.type === 'video') {
    return item.cover_url
      ? <img src={item.cover_url} alt="" style={{ objectFit: fit }} />
      : <video src={`${item.url}#t=${item.cover_time || 0.5}`} muted playsInline preload="metadata" style={{ objectFit: fit }} />;
  }
  return <img src={item.url} alt={item.alt || ''} style={{ objectFit: fit }} />;
}

function Avatar({ account, size = 40, ring }) {
  const [broken, setBroken] = useState(false);
  return <span className={`pv-avatar${ring ? ' has-ring' : ''}`} style={{ width: size, height: size }}>
    {account.avatar_url && !broken ? <img src={account.avatar_url} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} /> : (account.name || '?').slice(0, 1).toUpperCase()}
  </span>;
}

/** Facebook / LinkedIn style grid: 1 full, 2 side by side, 3 = 1 + 2, 4+ = 2×2 with +N. */
function FeedGrid({ media }) {
  if (!media.length) return null;
  const shown = media.slice(0, 4);
  const single = media.length === 1;
  const ratio = single && media[0].width && media[0].height ? Math.min(Math.max(media[0].width / media[0].height, 0.8), 1.91) : null;
  return <div className={`pv-grid n${shown.length}`} style={ratio ? { aspectRatio: String(ratio) } : undefined}>
    {shown.map((m, i) => <div key={i} className="pv-cell">
      <Visual item={m} />
      {m.type === 'video' && <span className="pv-play"><I d={P.play} fill /></span>}
      {i === 3 && media.length > 4 && <span className="pv-plus">+{media.length - 4}</span>}
    </div>)}
  </div>;
}

function Carousel({ media, ratio, index, setIndex }) {
  const item = media[Math.min(index, media.length - 1)];
  return <div className="pv-carousel" style={{ aspectRatio: String(ratio) }}>
    <Visual item={item} />
    {item?.type === 'video' && media.length === 1 && <span className="pv-reel-badge"><I d={P.reel} /></span>}
    {media.length > 1 && <>
      <span className="pv-count">{index + 1}/{media.length}</span>
      {index > 0 && <button type="button" className="pv-arrow is-left" onClick={() => setIndex(index - 1)} aria-label="Previous"><I d={P.chevL} /></button>}
      {index < media.length - 1 && <button type="button" className="pv-arrow is-right" onClick={() => setIndex(index + 1)} aria-label="Next"><I d={P.chevR} /></button>}
    </>}
  </div>;
}

// ---------------------------------------------------------------------------
function Facebook({ account, text, media, options }) {
  const link = !media.length && options.link;
  return <article className="pv pv-fb">
    <header className="pv-head"><Avatar account={account} /><div><b>{account.name}</b><small>Just now · <I d={P.globe} /></small></div><I d={P.more} /></header>
    <Clip text={text} limit={480} lines={5} />
    <FeedGrid media={media} />
    {link && <div className="pv-linkcard"><span>{(() => { try { return new URL(link).hostname.replace(/^www\./, '').toUpperCase(); } catch { return link; } })()}</span><b>{link}</b></div>}
    <footer className="pv-bar"><span><I d={P.like} /> Like</span><span><I d={P.comment} /> Comment</span><span><I d={P.share} /> Share</span></footer>
  </article>;
}

function Instagram({ account, text, media }) {
  const handle = (account.handle || account.name || '').replace(/^@/, '');
  const first = media[0];
  const reel = media.length === 1 && first?.type === 'video';
  const [slide, setSlide] = useState(0);
  const ratio = reel ? 9 / 16 : first?.width && first?.height ? Math.min(Math.max(first.width / first.height, 0.8), 1.91) : 1;
  return <article className="pv pv-ig">
    <header className="pv-head"><Avatar account={account} size={32} ring /><div><b>{handle}</b>{reel && <small>Original audio</small>}</div><I d={P.more} /></header>
    {media.length ? <Carousel media={media} ratio={ratio} index={Math.min(slide, media.length - 1)} setIndex={setSlide} /> : <div className="pv-blank">Instagram needs a photo or video</div>}
    <footer className="pv-ig-bar"><I d={P.heart} /><I d={P.comment} /><I d={P.send} /><span className="pv-spacer" />{media.length > 1 && <span className="pv-dots">{media.slice(0, 10).map((m, i) => <i key={i} className={i === Math.min(slide, media.length - 1) ? "on" : ""} />)}</span>}<span className="pv-spacer" /><I d={P.bookmark} /></footer>
    {text.trim() && <Clip lead={handle} text={text} limit={110} lines={2} more="more" className="pv-caption" />}
  </article>;
}

function ThreadsPost({ account, text, media, last }) {
  const handle = (account.handle || account.name || '').replace(/^@/, '');
  return <div className={`pv-th-post${last ? ' is-last' : ''}`}>
    <div className="pv-th-rail"><Avatar account={account} size={36} />{!last && <i />}</div>
    <div className="pv-th-body">
      <div className="pv-th-name"><b>{handle}</b><small>now</small><I d={P.more} /></div>
      {text?.trim() && <p className="pv-text"><Rich text={text} /></p>}
      {media?.length > 0 && <div className={`pv-th-media${media.length > 1 ? ' is-row' : ''}`}>{media.map((m, i) => <div key={i}><Visual item={m} /></div>)}</div>}
      <div className="pv-th-bar"><I d={P.heart} /><I d={P.comment} /><I d={P.repost} /><I d={P.send} /></div>
    </div>
  </div>;
}

function Threads({ account, text, media, options }) {
  const parts = (options.thread || []).filter(p => p.text?.trim() || p.media?.length);
  return <article className="pv pv-th">
    <ThreadsPost account={account} text={text} media={media} last={!parts.length} />
    {parts.map((part, i) => <ThreadsPost key={i} account={account} text={part.text} media={part.media} last={i === parts.length - 1} />)}
  </article>;
}

function LinkedIn({ account, text, media }) {
  return <article className="pv pv-li">
    <header className="pv-head"><Avatar account={account} size={44} /><div><b>{account.name}</b><small>{account.platform === 'linkedin_org' ? 'Company page' : 'Your profile'}</small><small>Now · <I d={P.globe} /></small></div><I d={P.more} /></header>
    <Clip text={text} limit={210} lines={3} more="…see more" />
    <FeedGrid media={media} />
    <footer className="pv-bar"><span><I d={P.like} /> Like</span><span><I d={P.comment} /> Comment</span><span><I d={P.repost} /> Repost</span><span><I d={P.send} /> Send</span></footer>
  </article>;
}

function YouTube({ account, text, media, options }) {
  const video = media.find(m => m.type === 'video');
  const short = video && video.height > video.width && (video.duration || 0) <= 180;
  const title = options.title || text.split('\n')[0] || 'Untitled';
  if (short) return <article className="pv pv-tt pv-short">
    <div className="pv-phone"><Visual item={video} />
      <div className="pv-tt-side"><span><I d={P.like} fill /><small>Like</small></span><span><I d={P.comment} /><small>0</small></span><span><I d={P.share} /><small>Share</small></span></div>
      <div className="pv-tt-foot"><div className="pv-short-who"><Avatar account={account} size={28} /><b>{account.handle || account.name}</b><span className="pv-sub">Subscribe</span></div><p>{title}</p></div>
      <span className="pv-short-tag">Shorts</span>
    </div>
  </article>;
  return <article className="pv pv-yt">
    <div className="pv-yt-thumb">{video ? <Visual item={video} /> : <div className="pv-blank">Add a video</div>}{video && <span className="pv-dur">{fmtDur(video.duration)}</span>}</div>
    <div className="pv-yt-meta"><Avatar account={account} size={36} /><div><b>{title}</b><small>{account.name} · No views · Just now</small>{options.tags?.length > 0 && <small className="pv-yt-tags">{options.tags.slice(0, 4).map(t => `#${t.replace(/\s+/g, '')}`).join(' ')}</small>}</div><I d={P.more} /></div>
  </article>;
}

function TikTok({ account, text, media, options }) {
  const video = media.find(m => m.type === 'video');
  const handle = (account.handle || account.name || '').replace(/^@/, '');
  return <article className="pv pv-tt">
    <div className="pv-phone">{video ? <Visual item={video} /> : <div className="pv-blank">Add a video</div>}
      <div className="pv-tt-side"><Avatar account={account} size={38} /><span><I d={P.heart} fill /><small>0</small></span><span><I d={P.comment} fill /><small>0</small></span><span><I d={P.bookmark} fill /><small>0</small></span><span><I d={P.share} /><small>Share</small></span></div>
      <div className="pv-tt-foot"><b>@{handle}</b><Clip text={text} limit={90} lines={2} more="more" /><small><I d={P.music} /> original sound · {account.name}</small></div>
      {options.privacy === 'SELF_ONLY' && <span className="pv-short-tag">Only me</span>}
    </div>
  </article>;
}

const VIEWS = { facebook: Facebook, instagram: Instagram, threads: Threads, linkedin: LinkedIn, linkedin_org: LinkedIn, youtube: YouTube, tiktok: TikTok };

export default function Preview({ account, text, media, options }) {
  if (!account) return <div className="pv-empty"><PlatformIcon platform="instagram" /><p>Pick accounts to see how the post looks on each platform.</p></div>;
  const View = VIEWS[account.platform];
  return <div className={`pv-frame pv-on-${account.platform}`} aria-label={`${PLATFORMS[account.platform].label} preview`}>
    <View account={account} text={text} media={media} options={options || {}} />
  </div>;
}

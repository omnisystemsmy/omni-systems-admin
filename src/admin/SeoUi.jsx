// SEO score ring, length counters, Google result preview and checklist.
// Shared by the blog editor (blog/Blog.jsx) and the item editors (ItemSeo.jsx); kept out of the blog chunk so the
// item editors do not load TipTap for it.
import React, { useMemo } from 'react';
import { Icon } from '../ui/shared';
import { scoreLabel } from './blog/seo';
import './seo-ui.css';

export const CHECK_ICON = { good: 'check', ok: 'alert', bad: 'close' };

export function ScoreRing({ score, size = 64, stroke = 6 }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return <svg className="bl-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
    <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="bl-ring-track" />
    <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="bl-ring-value" strokeLinecap="round"
      strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
  </svg>;
}

export function ScoreBadge({ score }) {
  return <span className={`bl-score-badge ${score >= 80 ? 'is-great' : score >= 60 ? 'is-good' : 'is-low'}`} title={`SEO score ${score}/100: ${scoreLabel(score)}`}>
    <ScoreRing score={score} size={22} stroke={3} /> <b>{score}</b>
  </span>;
}

export function ScoreSummary({ score, text }) {
  return <div className="bl-score">
    <ScoreRing score={score} />
    <div><b>{score}<small>/100</small></b><span>{scoreLabel(score)}</span></div>
    {text && <p>{text}</p>}
  </div>;
}

/** A length bar for a text field: good inside the range. */
export function Counter({ value, range }) {
  const n = [...(value || '')].length;
  const pct = Math.min(100, (n / range[1]) * 100);
  const status = !n ? 'bad' : n >= range[0] && n <= range[1] ? 'good' : 'ok';
  return <span className={`bl-counter is-${status}`}><i style={{ width: `${(pct * 0.48).toFixed(1)}px` }} /><b>{n}/{range[1]}</b></span>;
}

/** How the page looks as a Google result. */
export function SerpPreview({ site = 'Omni Systems', url, title, description }) {
  return <div className="bl-serp" aria-label="Google preview">
    <span className="bl-serp-site"><i>{site.slice(0, 1)}</i><span><b>{site}</b><small>{url}</small></span></span>
    <span className="bl-serp-title">{title.length > 62 ? `${title.slice(0, 60)}…` : title}</span>
    <span className="bl-serp-desc">{description.length > 160 ? `${description.slice(0, 157)}…` : description}</span>
  </div>;
}

/** The checks from an analyser ({ group, id, status, label, tip }), grouped. */
export function SeoChecks({ checks }) {
  const groups = useMemo(() => {
    const map = new Map();
    checks.forEach(c => { if (!map.has(c.group)) map.set(c.group, []); map.get(c.group).push(c); });
    return [...map];
  }, [checks]);
  return groups.map(([group, list]) => <div className="bl-checks" key={group}>
    <h3>{group}</h3>
    <ul>{list.map(c => <li key={c.id} className={`is-${c.status}`}>
      <span className="bl-check-icon"><Icon name={CHECK_ICON[c.status]} /></span>
      <span><b>{c.label}</b>{c.tip && c.status !== 'good' && <small>{c.tip}</small>}</span>
      <span className="sr-only">{c.status === 'good' ? 'Done' : c.status === 'ok' ? 'Could be better' : 'Needs fixing'}</span>
    </li>)}</ul>
  </div>);
}

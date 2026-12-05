// Modal list of the website's products, services and portfolio projects to put in an article or page.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../../ui/shared';
import { loadCatalog, PRODUCT_TYPES } from './catalog';

const norm = text => String(text || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

export default function ProductPicker({ title = 'Add a product', onPick, onClose, exclude = [] }) {
  const [items, setItems] = useState(null);
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');
  const [index, setIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => { loadCatalog().then(setItems); inputRef.current?.focus(); }, []);
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const shown = useMemo(() => {
    const q = norm(query);
    return (items || []).filter(item => (type === 'all' || item.type === type) && !exclude.includes(item.key) && (!q || norm(`${item.title} ${item.kind} ${item.slug}`).includes(q)));
  }, [items, query, type, exclude]);
  useEffect(() => setIndex(0), [query, type]);
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [index]);

  const onKeyDown = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setIndex(i => Math.min(i + 1, shown.length - 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setIndex(i => Math.max(i - 1, 0)); }
    if (e.key === 'Enter' && shown[index]) { e.preventDefault(); onPick(shown[index]); }
  };

  return (
    <div className="adm-dialog-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="adm-dialog bl-picker" role="dialog" aria-modal="true" aria-labelledby="bl-picker-title">
        <div className="bl-picker-head">
          <h2 id="bl-picker-title">{title}</h2>
          <button type="button" className="adm-icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </div>
        <label className="adm-search bl-picker-search">
          <Icon name="search" />
          <input ref={inputRef} value={query} onChange={e => setQuery(e.target.value)} onKeyDown={onKeyDown} placeholder="Search products, services and projects…" aria-label="Search products, services and projects" />
        </label>
        <div className="adm-seg bl-picker-types" role="radiogroup" aria-label="Type">
          {[['all', 'All'], ...Object.entries(PRODUCT_TYPES).map(([key, def]) => [key, def.label === 'Portfolio' ? def.label : `${def.label}s`])].map(([key, label]) => (
            <button key={key} type="button" role="radio" aria-checked={type === key} className={type === key ? 'active' : ''} onClick={() => setType(key)}>{label}</button>
          ))}
        </div>
        <div className="bl-picker-list" role="listbox" aria-label="Products" ref={listRef}>
          {items === null ? <p className="bl-muted bl-picker-empty">Loading…</p>
            : shown.length ? shown.map((item, i) => (
              <button key={item.key} type="button" role="option" aria-selected={i === index} className={`bl-picker-item${i === index ? ' is-active' : ''}`} onMouseEnter={() => setIndex(i)} onClick={() => onPick(item)}>
                <span className="bl-picker-thumb">{item.image ? <img src={item.image} alt="" loading="lazy" /> : item.title.slice(0, 1)}</span>
                <span className="bl-picker-text">
                  <b>{item.title}</b>
                  <small>{PRODUCT_TYPES[item.type].label} · {item.kind} · {item.price}{item.status !== 'published' && <em> · not live on the website</em>}</small>
                </span>
                <Icon name="plus" />
              </button>
            )) : <p className="bl-muted bl-picker-empty">Nothing matches “{query}”.</p>}
        </div>
      </div>
    </div>
  );
}

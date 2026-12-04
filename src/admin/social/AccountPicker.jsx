// Pick accounts by brand: one row per brand with a toggle per platform, or one row per platform.
// Saved selections ("presets") live in this browser.
import React, { useMemo, useState } from 'react';
import { Icon } from '../../ui/shared';
import { PLATFORMS, PLATFORM_ORDER, PlatformIcon, groupByBrand } from './platforms';

const PRESETS_KEY = 'ya-social-presets';
const readPresets = () => { try { return JSON.parse(localStorage.getItem(PRESETS_KEY)) || []; } catch { return []; } };

export function AccountAvatar({ account, size = 28, badge = true }) {
  const [broken, setBroken] = useState(false);
  return <span className="soc-avatar" style={{ width: size, height: size }}>
    {account?.avatar_url && !broken
      ? <img src={account.avatar_url} alt="" onError={() => setBroken(true)} referrerPolicy="no-referrer" />
      : (account?.name || '?').slice(0, 1).toUpperCase()}
    {badge && <i className={`is-${account?.platform}`}><PlatformIcon platform={account?.platform} /></i>}
  </span>;
}

export default function AccountPicker({ accounts, selected, onChange, Link }) {
  const [view, setView] = useState('brands');
  const [query, setQuery] = useState('');
  const [presets, setPresets] = useState(readPresets);
  const [naming, setNaming] = useState(false);
  const [presetName, setPresetName] = useState('');

  const q = query.trim().toLowerCase();
  const match = a => !q || `${a.name} ${a.handle || ''} ${PLATFORMS[a.platform].label}`.toLowerCase().includes(q);
  const groups = useMemo(() => groupByBrand(accounts), [accounts]);
  const isOn = id => selected.includes(id);
  const setMany = (ids, on) => onChange(on ? [...new Set([...selected, ...ids])] : selected.filter(id => !ids.includes(id)));
  const toggle = id => setMany([id], !isOn(id));
  const chosen = selected.map(id => accounts.find(a => a.id === id)).filter(Boolean);

  const savePresets = next => { setPresets(next); localStorage.setItem(PRESETS_KEY, JSON.stringify(next)); };
  const addPreset = event => {
    event.preventDefault();
    const name = presetName.trim();
    if (!name || !selected.length) return;
    savePresets([...presets.filter(p => p.name !== name), { name, ids: selected }]);
    setPresetName(''); setNaming(false);
  };

  if (!accounts.length) return <p className="soc-muted">No accounts connected yet. <Link to="/social/accounts">Connect one</Link>.</p>;

  const platforms = PLATFORM_ORDER.filter(p => accounts.some(a => a.platform === p));

  return <div className="soc-picker">
    <div className="soc-picker-bar">
      <label className="soc-picker-search"><Icon name="search" /><input type="search" placeholder="Search accounts" value={query} onChange={event => setQuery(event.target.value)} aria-label="Search accounts" /></label>
      <div className="soc-seg" role="tablist" aria-label="Group accounts by">
        <button type="button" role="tab" aria-selected={view === 'brands'} onClick={() => setView('brands')}>Brands</button>
        <button type="button" role="tab" aria-selected={view === 'platforms'} onClick={() => setView('platforms')}>Platforms</button>
      </div>
    </div>

    <div className="soc-picker-quick">
      {platforms.map(p => {
        const ids = accounts.filter(a => a.platform === p).map(a => a.id);
        const all = ids.every(isOn);
        return <button key={p} type="button" className={`soc-qchip is-${p}`} aria-pressed={all} onClick={() => setMany(ids, !all)} title={`${all ? 'Remove' : 'Add'} every ${PLATFORMS[p].label} account`}>
          <PlatformIcon platform={p} /> {ids.length}
        </button>;
      })}
      <span className="soc-picker-sep" />
      {presets.map(p => <span key={p.name} className="soc-preset">
        <button type="button" onClick={() => onChange(p.ids.filter(id => accounts.some(a => a.id === id)))} title="Use this selection"><Icon name="layers" /> {p.name}</button>
        <button type="button" className="soc-preset-x" onClick={() => savePresets(presets.filter(x => x.name !== p.name))} aria-label={`Delete preset ${p.name}`}><Icon name="close" /></button>
      </span>)}
      {naming
        ? <form className="soc-preset-form" onSubmit={addPreset}><input autoFocus value={presetName} onChange={event => setPresetName(event.target.value)} placeholder="Preset name" aria-label="Preset name" onBlur={() => !presetName && setNaming(false)} /><button type="submit" className="button button-secondary">Save</button></form>
        : <button type="button" className="soc-link-btn" disabled={!selected.length} onClick={() => setNaming(true)}><Icon name="plus" /> Save selection</button>}
    </div>

    {view === 'brands' ? <ul className="soc-brands">
      {groups.filter(g => g.accounts.some(match)).map(group => {
        const ids = group.accounts.map(a => a.id);
        const count = ids.filter(isOn).length;
        const all = count === ids.length;
        const face = group.accounts.find(a => a.avatar_url) || group.accounts[0];
        return <li key={group.key} className={count ? 'is-on' : ''}>
          <button type="button" className="soc-brand-main" onClick={() => setMany(ids, !all)} aria-pressed={all}>
            <AccountAvatar account={face} size={36} badge={false} />
            <span><b>{group.name}</b><small>{count ? `${count} of ${ids.length} selected` : `${ids.length} ${ids.length === 1 ? 'account' : 'accounts'}`}</small></span>
          </button>
          <div className="soc-brand-platforms" role="group" aria-label={`${group.name} accounts`}>
            {group.accounts.map(a => <button key={a.id} type="button" className={`soc-ptoggle is-${a.platform}`} aria-pressed={isOn(a.id)} onClick={() => toggle(a.id)}
              title={`${a.name}${a.handle ? ` (${a.handle})` : ''} · ${PLATFORMS[a.platform].label}${a.status === 'expired' ? ' · sign-in expired' : ''}`} disabled={a.status === 'expired' && !isOn(a.id)}>
              <PlatformIcon platform={a.platform} /><span className="sr-only">{PLATFORMS[a.platform].label}</span>
              {a.status === 'expired' && <i className="soc-ptoggle-warn" />}
            </button>)}
          </div>
          <label className="soc-check-all" title={all ? 'Remove all' : 'Select all'}>
            <input type="checkbox" checked={all} ref={el => { if (el) el.indeterminate = count > 0 && !all; }} onChange={() => setMany(ids, !all)} />
            <span className="sr-only">All {group.name} accounts</span>
          </label>
        </li>;
      })}
    </ul> : <div className="soc-byplat">
      {platforms.map(p => {
        const list = accounts.filter(a => a.platform === p && match(a));
        if (!list.length) return null;
        return <section key={p}>
          <h3><PlatformIcon platform={p} /> {PLATFORMS[p].label}</h3>
          <div className="soc-chips">{list.map(a => <button key={a.id} type="button" className="soc-chip" aria-pressed={isOn(a.id)} onClick={() => toggle(a.id)} disabled={a.status === 'expired' && !isOn(a.id)}>
            <AccountAvatar account={a} size={24} badge={false} /><span>{a.name}{a.handle && <small>{a.handle}</small>}</span>
            {isOn(a.id) && <Icon name="check" />}
          </button>)}</div>
        </section>;
      })}
    </div>}

    <div className="soc-picked" aria-live="polite">
      {chosen.length ? <>
        <span className="soc-picked-faces">{chosen.slice(0, 12).map(a => <button key={a.id} type="button" onClick={() => toggle(a.id)} title={`Remove ${a.name} (${PLATFORMS[a.platform].label})`}><AccountAvatar account={a} size={26} /></button>)}</span>
        <span className="soc-picked-text">{chosen.length} selected{chosen.length > 12 ? ` (+${chosen.length - 12})` : ''}</span>
        <button type="button" className="soc-link-btn" onClick={() => onChange([])}>Clear</button>
      </> : <span className="soc-muted">Nothing selected. Tap a brand to pick all its accounts, or a platform icon for one.</span>}
    </div>
  </div>;
}

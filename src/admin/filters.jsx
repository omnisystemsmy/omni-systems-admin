// Advanced list controls shared by every admin list: a sort menu (SortMenu), a filter panel (FilterMenu) and the
// chips that show what is on (FilterChips). A list describes its filters once as "defs"; useListFilters keeps the
// chosen values and filters the rows.
//
// Filter defs:
//   { key, label, type: 'options', get: row => value | value[], options: [{ value, label }] }   pick one or more
//   { key, label, type: 'date', fields: [{ value, label, get: row => date }], future }         date of one field
//   { key, label, type: 'range', get: row => number, unit, step }                             from / to numbers
// Options whose value never shows up in the rows are left out of the panel, with each option's count beside it.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui/shared';
import './filters.css';

const DAY = 864e5;
const PAST = [['any', 'Any time'], ['today', 'Today'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['year', 'This year']];
const NEXT = [['next7', 'Next 7 days'], ['next30', 'Next 30 days']];
const nf = new Intl.NumberFormat('en-MY');
const fmtDay = value => new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${value}T00:00`));

const remembered = (key, fallback) => { try { return (key && localStorage.getItem(key)) || fallback; } catch { return fallback; } };
const remember = (key, value) => { try { if (key) localStorage.setItem(key, value); } catch { /* storage blocked */ } };

function emptyValue(def) {
  if (def.type === 'options') return [];
  if (def.type === 'date') return { field: def.fields[0].value, preset: 'any', from: '', to: '' };
  return { min: '', max: '' };
}

function isOn(def, value) {
  if (!value) return false;
  if (def.type === 'options') return value.length > 0;
  if (def.type === 'date') return value.preset !== 'any' && (value.preset !== 'custom' || Boolean(value.from || value.to));
  return value.min !== '' || value.max !== '';
}

// [start, end] in ms for a date filter; either end may be open (null).
function dateWindow({ preset, from, to }) {
  const now = Date.now();
  const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
  if (preset === 'today') return [startOfToday.getTime(), startOfToday.getTime() + DAY - 1];
  if (preset === 'year') { const y = new Date().getFullYear(); return [new Date(y, 0, 1).getTime(), new Date(y + 1, 0, 1).getTime() - 1]; }
  if (preset === 'next7') return [now, now + 7 * DAY];
  if (preset === 'next30') return [now, now + 30 * DAY];
  if (preset === 'custom') return [from ? new Date(`${from}T00:00`).getTime() : null, to ? new Date(`${to}T23:59:59.999`).getTime() : null];
  return [startOfToday.getTime() - (Number(preset) - 1) * DAY, now];
}

function matches(def, value, row) {
  if (def.type === 'options') {
    const got = def.get(row);
    return (Array.isArray(got) ? got : [got]).some(v => value.includes(String(v)));
  }
  if (def.type === 'date') {
    const field = def.fields.find(f => f.value === value.field) || def.fields[0];
    const raw = field.get(row);
    if (!raw) return false;
    const t = new Date(raw).getTime();
    const [start, end] = dateWindow(value);
    return (start == null || t >= start) && (end == null || t <= end);
  }
  const n = def.get(row);
  if (n == null || Number.isNaN(n)) return false;
  return (value.min === '' || n >= Number(value.min)) && (value.max === '' || n <= Number(value.max));
}

function chipText(def, value) {
  if (def.type === 'options') {
    const names = value.map(v => def.options.find(o => String(o.value) === v)?.label || v);
    if (def.plain) return names.join(', ');
    return `${def.label}: ${names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ')}`;
  }
  if (def.type === 'date') {
    const field = def.fields.find(f => f.value === value.field) || def.fields[0];
    if (value.preset !== 'custom') return `${field.label}: ${[...PAST, ...NEXT].find(([k]) => k === value.preset)?.[1].toLowerCase()}`;
    return `${field.label}: ${value.from && value.to ? `${fmtDay(value.from)} to ${fmtDay(value.to)}` : value.from ? `from ${fmtDay(value.from)}` : `up to ${fmtDay(value.to)}`}`;
  }
  const unit = def.unit ? ` ${def.unit}` : '';
  const show = v => `${def.prefix || ''}${nf.format(Number(v))}`;
  return `${def.label}: ${value.min !== '' && value.max !== '' ? `${show(value.min)} to ${show(value.max)}` : value.min !== '' ? `${show(value.min)}+` : `up to ${show(value.max)}`}${unit}`;
}

/**
 * useState kept for this browser tab (sessionStorage), so a list is the same when you come back to it: the same tab,
 * search and filters. `override`, when given, wins over what was kept (a link that asks for a filter, say).
 */
export function useSessionState(key, init, override) {
  const [value, setValue] = useState(() => {
    if (override !== undefined) return override;
    if (key) { try { const raw = sessionStorage.getItem(`adm-ui:${key}`); if (raw != null) return JSON.parse(raw); } catch { /* storage blocked */ } }
    return typeof init === 'function' ? init() : init;
  });
  useEffect(() => { if (key) { try { sessionStorage.setItem(`adm-ui:${key}`, JSON.stringify(value)); } catch { /* storage blocked */ } } }, [key, value]);
  return [value, setValue];
}

/**
 * Holds the values of a list's filters and its sort. `initial` sets starting values (from a link, say);
 * `sortKey` remembers the sort in this browser.
 */
export function useListFilters(defs, { initial = {}, sortKey, sorts = [], defaultSort, persistKey } = {}) {
  const [values, setValues] = useSessionState(persistKey && `${persistKey}:filters`, {}, Object.keys(initial).length ? initial : undefined);
  const allowed = sorts.map(s => s.value);
  const [sort, setSortState] = useState(() => { const v = remembered(sortKey, defaultSort); return allowed.length && !allowed.includes(v) ? defaultSort : v; });
  const setSort = useCallback(v => { setSortState(v); remember(sortKey, v); }, [sortKey]);
  const valueOf = useCallback(def => values[def.key] ?? emptyValue(def), [values]);
  const active = useMemo(() => defs.filter(def => isOn(def, valueOf(def))), [defs, valueOf]);
  const set = useCallback((key, value) => setValues(v => ({ ...v, [key]: value })), []);
  const clear = useCallback(key => setValues(v => { const next = { ...v }; delete next[key]; return next; }), []);
  const clearAll = useCallback(() => setValues({}), []);
  const apply = useCallback(rows => (active.length ? rows.filter(row => active.every(def => matches(def, valueOf(def), row))) : rows), [active, valueOf]);
  const chips = active.map(def => ({ key: def.key, label: chipText(def, valueOf(def)), clear: () => clear(def.key) }));
  return { defs, values, valueOf, set, clear, clearAll, apply, chips, count: active.length, sort, setSort, sorts, defaultSort };
}

function usePopover() {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const button = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = event => { if (event.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    const onDown = event => { if (wrap.current && !wrap.current.contains(event.target)) setOpen(false); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown); };
  }, [open]);
  return { open, setOpen, wrap, button };
}

// Arrow keys move between the items of an open menu.
function onMenuKeys(event) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  const items = [...event.currentTarget.querySelectorAll('[role="menuitemradio"]')];
  if (!items.length) return;
  event.preventDefault();
  const at = items.indexOf(document.activeElement);
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : event.key === 'ArrowDown' ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
  items[next].focus();
}

/** The sort button: shows the current order, opens a grouped menu. */
export function SortMenu({ f, label = 'Sort' }) {
  const { open, setOpen, wrap, button } = usePopover();
  const menu = useRef(null);
  const current = f.sorts.find(s => s.value === f.sort) || f.sorts[0];
  useEffect(() => { if (open) (menu.current?.querySelector('[aria-checked="true"]') || menu.current?.querySelector('button'))?.focus(); }, [open]);
  const groups = [];
  f.sorts.forEach(s => { const g = s.group || ''; const last = groups[groups.length - 1]; if (last && last.name === g) last.items.push(s); else groups.push({ name: g, items: [s] }); });
  return <div className="lf" ref={wrap}>
    <button ref={button} type="button" className={`lf-btn${f.sort !== f.defaultSort ? ' is-on' : ''}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>
      <Icon name="sort" /><span className="lf-btn-title">{label}</span><b>{current?.short || current?.label}</b><Icon name="chevron" />
    </button>
    {open && <div className="lf-pop lf-sort" role="menu" aria-label={label} ref={menu} onKeyDown={onMenuKeys}>
      {groups.map(g => <div className="lf-sort-group" key={g.name || 'main'} role="group" aria-label={g.name || label}>
        {g.name && <p className="lf-sort-head">{g.name}</p>}
        {g.items.map(s => <button key={s.value} type="button" role="menuitemradio" aria-checked={s.value === f.sort} onClick={() => { f.setSort(s.value); setOpen(false); button.current?.focus(); }}>
          {s.icon && <Icon name={s.icon} />}<span>{s.label}{s.hint && <small>{s.hint}</small>}</span>{s.value === f.sort && <Icon name="check" />}
        </button>)}
      </div>)}
      {f.sort !== f.defaultSort && <div className="lf-foot"><button type="button" className="lf-link" onClick={() => { f.setSort(f.defaultSort); setOpen(false); }}>Back to default order</button></div>}
    </div>}
  </div>;
}

function OptionsSection({ def, value, rows, set }) {
  const counts = useMemo(() => {
    const map = new Map();
    rows.forEach(row => { const got = def.get(row); (Array.isArray(got) ? got : [got]).forEach(v => map.set(String(v), (map.get(String(v)) || 0) + 1)); });
    return map;
  }, [def, rows]);
  const options = def.options.filter(o => counts.get(String(o.value)) || value.includes(String(o.value)));
  if (!options.length) return null;
  const toggle = v => set(value.includes(v) ? value.filter(x => x !== v) : [...value, v]);
  return <div className="lf-opts" role="group" aria-label={def.label}>
    {options.map(o => { const v = String(o.value); const on = value.includes(v); return <button key={v} type="button" className="lf-opt" aria-pressed={on} onClick={() => toggle(v)}>
      {on && <Icon name="check" />}{o.icon && !on && <Icon name={o.icon} />}<span>{o.label}</span><small>{counts.get(v) || 0}</small>
    </button>; })}
  </div>;
}

function DateSection({ def, value, set }) {
  const presets = [...PAST, ...(def.future ? NEXT : []), ['custom', 'Custom range']];
  return <div className="lf-date">
    {def.fields.length > 1 && <div className="lf-seg" role="radiogroup" aria-label={`${def.label}: which date`}>
      {def.fields.map(fl => <button key={fl.value} type="button" role="radio" aria-checked={value.field === fl.value} onClick={() => set({ ...value, field: fl.value })}>{fl.label}</button>)}
    </div>}
    <div className="lf-opts" role="radiogroup" aria-label={def.label}>
      {presets.map(([k, l]) => <button key={k} type="button" role="radio" className="lf-opt" aria-checked={value.preset === k} onClick={() => set({ ...value, preset: k })}>
        {k === 'custom' && <Icon name="calendar" />}<span>{l}</span>
      </button>)}
    </div>
    {value.preset === 'custom' && <div className="lf-pair">
      <label><span>From</span><input type="date" value={value.from} max={value.to || undefined} onChange={e => set({ ...value, from: e.target.value })} /></label>
      <label><span>To</span><input type="date" value={value.to} min={value.from || undefined} onChange={e => set({ ...value, to: e.target.value })} /></label>
    </div>}
  </div>;
}

function RangeSection({ def, value, rows, set }) {
  const nums = rows.map(def.get).filter(n => typeof n === 'number' && !Number.isNaN(n));
  if (!nums.length) return null;
  const lo = Math.min(...nums); const hi = Math.max(...nums);
  return <div className="lf-pair">
    <label><span>From</span><input type="number" inputMode="decimal" step={def.step || 1} value={value.min} placeholder={nf.format(lo)} onChange={e => set({ ...value, min: e.target.value })} /></label>
    <label><span>To</span><input type="number" inputMode="decimal" step={def.step || 1} value={value.max} placeholder={nf.format(hi)} onChange={e => set({ ...value, max: e.target.value })} /></label>
    {def.unit && <small className="lf-unit">{def.unit}</small>}
  </div>;
}

/** The Filters button and its panel. `rows` are the rows before these filters, for counts and placeholders. */
export function FilterMenu({ f, rows, label = 'Filters', align = 'right' }) {
  const { open, setOpen, wrap, button } = usePopover();
  const [shut, setShut] = useState({});
  const sections = f.defs.map(def => {
    const value = f.valueOf(def);
    const set = next => f.set(def.key, next);
    const body = def.type === 'options' ? <OptionsSection def={def} value={value} rows={rows} set={set} />
      : def.type === 'date' ? <DateSection def={def} value={value} set={set} />
        : <RangeSection def={def} value={value} rows={rows} set={set} />;
    if (def.type === 'options' && !def.options.length) return null;
    if (def.type === 'range' && !rows.some(r => typeof def.get(r) === 'number')) return null;
    if (def.type === 'options' && !rows.some(r => { const got = def.get(r); return (Array.isArray(got) ? got : [got]).some(v => def.options.some(o => String(o.value) === String(v))); }) && !value.length) return null;
    const on = isOn(def, value);
    const collapsed = shut[def.key];
    return <section className={`lf-sec${on ? ' is-on' : ''}`} key={def.key}>
      <header>
        <button type="button" className="lf-sec-head" aria-expanded={!collapsed} onClick={() => setShut(s => ({ ...s, [def.key]: !s[def.key] }))}>
          {def.icon && <Icon name={def.icon} />}<span>{def.label}</span>{on && <i className="lf-dot" aria-label="on" />}<Icon name="chevron" />
        </button>
        {on && <button type="button" className="lf-link" onClick={() => f.clear(def.key)}>Clear</button>}
      </header>
      {!collapsed && body}
    </section>;
  }).filter(Boolean);
  if (!sections.length) return null;
  const shown = f.apply(rows).length;
  return <div className="lf" ref={wrap}>
    <button ref={button} type="button" className={`lf-btn${f.count ? ' is-on' : ''}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)}>
      <Icon name="sliders" /><span>{label}</span>{f.count > 0 && <span className="lf-badge">{f.count}</span>}<Icon name="chevron" />
    </button>
    {open && <div className={`lf-pop lf-panel is-${align}`} role="dialog" aria-label={label}>
      <div className="lf-panel-head"><b>{label}</b><button type="button" className="lf-x" onClick={() => setOpen(false)} aria-label="Close filters"><Icon name="close" /></button></div>
      <div className="lf-panel-body">{sections}</div>
      <div className="lf-foot">
        <button type="button" className="lf-link" onClick={f.clearAll} disabled={!f.count}>Clear all</button>
        <button type="button" className="button button-primary lf-done" onClick={() => { setOpen(false); button.current?.focus(); }}>Show {nf.format(shown)} result{shown === 1 ? '' : 's'}</button>
      </div>
    </div>}
  </div>;
}

/** Chips for the filters that are on, each with a cross; "Clear all" when there are two or more. */
export function FilterChips({ f, extra = [] }) {
  const all = [...extra, ...f.chips];
  if (!all.length) return null;
  return <>
    {all.map(chip => <button key={chip.key} type="button" className="adm-chip" onClick={chip.clear} aria-label={`Remove filter: ${chip.label}`}>{chip.label}<Icon name="close" /></button>)}
    {all.length > 1 && <button type="button" className="lf-link lf-clear" onClick={() => { extra.forEach(c => c.clear()); f.clearAll(); }}>Clear all</button>}
  </>;
}

/** Ready-made defs used by several lists. */
export const yesNo = (key, label, get, [yes, no] = ['Yes', 'No'], icon) => ({ key, label, icon, plain: true, type: 'options', get: row => (get(row) ? 'yes' : 'no'), options: [{ value: 'yes', label: yes }, { value: 'no', label: no }] });
export const seoBand = score => (score >= 80 ? 'great' : score >= 60 ? 'good' : score >= 40 ? 'fair' : 'low');
export const SEO_BANDS = [{ value: 'great', label: 'Great (80+)' }, { value: 'good', label: 'Good (60 to 79)' }, { value: 'fair', label: 'Fair (40 to 59)' }, { value: 'low', label: 'Needs work (under 40)' }];
export const byText = get => (a, b) => String(get(a) || '').localeCompare(String(get(b) || ''), 'en', { sensitivity: 'base', numeric: true });
export const byDate = (get, dir = -1) => (a, b) => { const x = get(a) ? new Date(get(a)).getTime() : null; const y = get(b) ? new Date(get(b)).getTime() : null; if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return dir * (x - y); };
export const byNum = (get, dir = -1) => (a, b) => { const x = get(a); const y = get(b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return dir * (x - y); };

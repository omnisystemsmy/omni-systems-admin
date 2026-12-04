// Date and time for a post: a readable summary, quick picks, a month calendar and 15-minute time slots.
// Value is a local "YYYY-MM-DDTHH:mm" string (same as <input type="datetime-local">).
import React, { useEffect, useRef, useState } from 'react';
import { Icon } from '../../ui/shared';

const pad = n => String(n).padStart(2, '0');
export const toLocalInput = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const parse = v => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };
const sameDay = (a, b) => a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const fmtLong = d => new Intl.DateTimeFormat('en-MY', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
const fmtTime = d => new Intl.DateTimeFormat('en-MY', { hour: 'numeric', minute: '2-digit' }).format(d);

function relative(d) {
  const mins = Math.round((d - Date.now()) / 60000);
  if (mins < -1) return 'in the past';
  if (mins < 60) return mins <= 1 ? 'in a minute' : `in ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `in ${hours} hour${hours === 1 ? '' : 's'}`;
  const days = Math.round(hours / 24);
  return `in ${days} day${days === 1 ? '' : 's'}`;
}

function quickTimes() {
  const at = (days, hour) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; };
  const inHour = new Date(Date.now() + 60 * 60 * 1000); inHour.setMinutes(Math.ceil(inHour.getMinutes() / 15) * 15, 0, 0);
  const tonight = at(0, 21);
  const monday = at(((8 - new Date().getDay()) % 7) || 7, 9);
  return [['In 1 hour', inHour], tonight > Date.now() ? ['Tonight 9 PM', tonight] : null, ['Tomorrow 9 AM', at(1, 9)], ['Tomorrow 8 PM', at(1, 20)], ['Monday 9 AM', monday]].filter(Boolean);
}

export default function WhenPicker({ value, onChange }) {
  const current = parse(value);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => { const d = current || new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const slotsRef = useRef(null);
  const today = new Date(); today.setHours(0, 0, 0, 0);

  useEffect(() => {
    if (!open) return;
    const el = slotsRef.current?.querySelector('[aria-pressed="true"]') || slotsRef.current?.querySelector('button:not(:disabled)');
    if (el && slotsRef.current) slotsRef.current.scrollTop = el.offsetTop - slotsRef.current.offsetTop - 60;
  }, [open, value]);

  const set = d => onChange(toLocalInput(d));
  const pickDay = day => {
    const d = new Date(day);
    const base = current || (() => { const x = new Date(); x.setHours(9, 0, 0, 0); return x; })();
    d.setHours(base.getHours(), base.getMinutes(), 0, 0);
    if (d < Date.now()) { const soon = new Date(Date.now() + 15 * 60000); soon.setMinutes(Math.ceil(soon.getMinutes() / 15) * 15, 0, 0); if (sameDay(soon, d)) d.setHours(soon.getHours(), soon.getMinutes()); }
    set(d);
  };
  const pickTime = (h, m) => { const d = new Date(current || new Date()); d.setHours(h, m, 0, 0); set(d); };

  const start = new Date(month); start.setDate(1 - ((month.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  const weeks = days[35].getMonth() !== month.getMonth() ? days.slice(0, 35) : days;
  const slots = Array.from({ length: 96 }, (_, i) => [Math.floor(i / 4), (i % 4) * 15]);
  const isToday = current && sameDay(current, new Date());
  const past = current && current < Date.now() - 60000;

  return <div className="soc-when">
    <button type="button" className={`soc-when-field${open ? ' is-open' : ''}${past ? ' is-past' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open}>
      <Icon name="calendar" />
      <span>{current ? <><b>{fmtLong(current)}</b><small>{fmtTime(current)} · {relative(current)}</small></> : <b>Pick a date and time</b>}</span>
      <Icon name="chevron" />
    </button>

    <div className="soc-quick-times">{quickTimes().map(([label, date]) => <button key={label} type="button" className="soc-qchip" aria-pressed={value === toLocalInput(date)} onClick={() => set(date)}>{label}</button>)}</div>

    {open && <div className="soc-when-panel">
      <div className="soc-when-cal">
        <div className="soc-when-head">
          <button type="button" className="adm-icon-btn" onClick={() => setMonth(m => new Date(m.getFullYear(), m.getMonth() - 1, 1))} disabled={month <= new Date(today.getFullYear(), today.getMonth(), 1)} aria-label="Previous month">‹</button>
          <b>{new Intl.DateTimeFormat('en-MY', { month: 'long', year: 'numeric' }).format(month)}</b>
          <button type="button" className="adm-icon-btn" onClick={() => setMonth(m => new Date(m.getFullYear(), m.getMonth() + 1, 1))} aria-label="Next month">›</button>
        </div>
        <div className="soc-when-grid" role="grid">
          {WEEK.map(d => <span key={d} className="soc-when-wd">{d}</span>)}
          {weeks.map(d => <button key={d.toISOString()} type="button" disabled={d < today}
            className={`${d.getMonth() !== month.getMonth() ? 'is-out' : ''}${sameDay(d, new Date()) ? ' is-today' : ''}`}
            aria-pressed={!!sameDay(d, current)} onClick={() => pickDay(d)}>{d.getDate()}</button>)}
        </div>
      </div>
      <div className="soc-when-time">
        <div className="soc-when-head"><b>Time</b>
          <input type="time" step={60} value={current ? `${pad(current.getHours())}:${pad(current.getMinutes())}` : ''} aria-label="Exact time"
            onChange={event => { const [h, m] = event.target.value.split(':').map(Number); if (!Number.isNaN(h)) pickTime(h, m || 0); }} />
        </div>
        <div className="soc-when-slots" ref={slotsRef}>
          {slots.map(([h, m]) => {
            const d = new Date(current || new Date()); d.setHours(h, m, 0, 0);
            const on = current && current.getHours() === h && current.getMinutes() === m;
            return <button key={`${h}:${m}`} type="button" aria-pressed={!!on} disabled={isToday && d < Date.now()} onClick={() => pickTime(h, m)}>{fmtTime(d)}</button>;
          })}
        </div>
      </div>
      <div className="soc-when-foot">
        <small>Your time ({Intl.DateTimeFormat().resolvedOptions().timeZone})</small>
        <button type="button" className="button button-primary" onClick={() => setOpen(false)}>Done</button>
      </div>
    </div>}
  </div>;
}

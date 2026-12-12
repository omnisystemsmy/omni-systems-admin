// Build or change a form inside an article, with a live preview of how readers will see it on the site.
// Saves into the FormNode's attributes (forms.js); the website renders it and emails each answer to the studio.
import React, { useEffect, useRef, useState } from 'react';
import { Icon } from '../../ui/shared';
import { FIELD_TYPES, HAS_OPTIONS, MAX_FIELDS, MAX_OPTIONS, PRESETS, attrsFromForm, cloneForm, formFromAttrs, formProblems } from './forms';

const blankField = type => ({ label: '', type, required: false, options: HAS_OPTIONS.includes(type) ? ['Option 1', 'Option 2'] : [], placeholder: '' });

function useOutside(open, close) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = e => { if (ref.current && !ref.current.contains(e.target)) close(); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey, true); };
  }, [open, close]);
  return ref;
}

// The field type as a custom menu (not a native select).
function TypeMenu({ value, onChange, label = 'Field type', trigger }) {
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, () => setOpen(false));
  return <div className="fb-type" ref={ref}>
    {trigger ? trigger(() => setOpen(o => !o), open)
      : <button type="button" className="fb-type-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <i aria-hidden="true">{FIELD_TYPES[value]?.icon}</i><span>{FIELD_TYPES[value]?.label}</span><Icon name="chevron" />
      </button>}
    {open && <div className="fb-type-menu" role="menu" aria-label={label}>
      {Object.entries(FIELD_TYPES).map(([key, t]) => <button key={key} type="button" role="menuitemradio" aria-checked={key === value} onClick={() => { onChange(key); setOpen(false); }}>
        <i aria-hidden="true">{t.icon}</i><span><b>{t.label}</b><small>{t.hint}</small></span>{key === value && <Icon name="check" />}
      </button>)}
    </div>}
  </div>;
}

function Options({ options, onChange }) {
  const [text, setText] = useState('');
  const add = () => {
    const parts = text.split(/[,\n]/).map(s => s.trim()).filter(Boolean);
    if (!parts.length) return;
    onChange([...options, ...parts.filter(p => !options.includes(p))].slice(0, MAX_OPTIONS));
    setText('');
  };
  return <div className="fb-options">
    {options.map((o, i) => <span key={`${o}-${i}`} className="fb-option">
      <input value={o} onChange={e => onChange(options.map((x, k) => (k === i ? e.target.value : x)))} aria-label={`Option ${i + 1}`} size={Math.max(4, o.length)} />
      <button type="button" onClick={() => onChange(options.filter((_, k) => k !== i))} aria-label={`Remove ${o}`}><Icon name="close" /></button>
    </span>)}
    {options.length < MAX_OPTIONS && <input className="fb-option-add" value={text} onChange={e => setText(e.target.value)} placeholder="+ Add option, press Enter"
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} onBlur={add} aria-label="Add an option" />}
  </div>;
}

function FieldCard({ field, index, count, onChange, onMove, onDuplicate, onRemove }) {
  const set = (key, value) => onChange({ ...field, [key]: value });
  const changeType = type => onChange({ ...field, type, options: HAS_OPTIONS.includes(type) ? (field.options.length ? field.options : ['Option 1', 'Option 2']) : [] });
  return <li className="fb-field">
    <div className="fb-field-top">
      <span className="fb-field-n">{index + 1}</span>
      <input className="fb-field-label" value={field.label} onChange={e => set('label', e.target.value)} placeholder="Question or label, e.g. Your name" aria-label={`Field ${index + 1} label`} maxLength={120} />
      <div className="fb-field-tools">
        <button type="button" onClick={() => onMove(-1)} disabled={index === 0} title="Move up" aria-label="Move up"><span aria-hidden="true">↑</span></button>
        <button type="button" onClick={() => onMove(1)} disabled={index === count - 1} title="Move down" aria-label="Move down"><span aria-hidden="true">↓</span></button>
        <button type="button" onClick={onDuplicate} disabled={count >= MAX_FIELDS} title="Duplicate" aria-label="Duplicate"><Icon name="copy" /></button>
        <button type="button" onClick={onRemove} title="Remove" aria-label="Remove field"><Icon name="trash" /></button>
      </div>
    </div>
    <div className="fb-field-row">
      <TypeMenu value={field.type} onChange={changeType} />
      <label className="fb-required"><input type="checkbox" checked={field.required} onChange={e => set('required', e.target.checked)} /><i aria-hidden="true" /><span>Required</span></label>
    </div>
    {HAS_OPTIONS.includes(field.type) ? <Options options={field.options} onChange={v => set('options', v)} />
      : <input className="fb-input fb-placeholder" value={field.placeholder} onChange={e => set('placeholder', e.target.value)} placeholder="Hint inside the box (optional)" aria-label="Placeholder" maxLength={120} />}
  </li>;
}

// How the form looks on omnisystems.my (static, matches the site's .md-form styles).
function Preview({ form }) {
  return <div className="fb-preview" aria-label="Preview">
    <div className="fb-pv">
      <div className="fb-pv-bar" />
      <div className="fb-pv-inner">
        <p className="fb-pv-title">{form.title || 'Tell us what you need'}</p>
        {form.intro && <p className="fb-pv-intro">{form.intro}</p>}
        <div className="fb-pv-grid">
          {form.fields.filter(f => f.label.trim()).map((f, i) => {
            const wide = f.type === 'textarea' || f.type === 'choice' || f.type === 'checkboxes';
            return <div key={i} className={`fb-pv-field${wide ? ' is-wide' : ''}`}>
              <span className="fb-pv-label">{f.label}{!f.required && <small>optional</small>}</span>
              {HAS_OPTIONS.includes(f.type) && f.type !== 'select' ? <div className="fb-pv-opts">{f.options.filter(Boolean).map((o, k) => <span key={k} className={f.type === 'choice' && k === 0 ? 'is-on' : ''}>{o}</span>)}</div>
                : <div className={`fb-pv-box${f.type === 'textarea' ? ' is-tall' : ''}`}>{f.type === 'select' ? <>{f.placeholder || 'Choose one'}<span>▾</span></> : f.placeholder}</div>}
            </div>;
          })}
        </div>
        <p className="fb-pv-consent"><span className="fb-pv-tick" />I have read the Privacy Notice and agree that Omni Systems may contact me about this request.</p>
        <span className="fb-pv-btn">{form.button || 'Send'} →</span>
      </div>
    </div>
    <p className="fb-preview-note"><Icon name="mail" /> Each answer is emailed to you, with the article it came from. The privacy tick box is always added.</p>
  </div>;
}

export default function FormBuilder({ initial, onSave, onClose }) {
  const isNew = !initial;
  const [form, setForm] = useState(() => (initial ? formFromAttrs(initial) : cloneForm(PRESETS[0].form)));
  const [preset, setPreset] = useState(isNew ? 'quote' : '');
  const [tab, setTab] = useState('fields');
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const setField = (i, field) => setForm(f => ({ ...f, fields: f.fields.map((x, k) => (k === i ? field : x)) }));
  const move = (i, d) => setForm(f => { const fields = [...f.fields]; [fields[i], fields[i + d]] = [fields[i + d], fields[i]]; return { ...f, fields }; });
  const addField = type => setForm(f => (f.fields.length >= MAX_FIELDS ? f : { ...f, fields: [...f.fields, blankField(type)] }));
  const usePreset = p => { setPreset(p.id); setForm(cloneForm(p.form)); };
  const problems = formProblems(form);
  const blocking = !form.fields.some(f => f.label.trim() && (!HAS_OPTIONS.includes(f.type) || f.options.some(o => o.trim())));

  return (
    <div className="adm-dialog-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="adm-dialog fb" role="dialog" aria-modal="true" aria-labelledby="fb-title">
        <div className="fb-head">
          <div><h2 id="fb-title">{isNew ? 'Add a form' : 'Edit form'}</h2><p>Readers fill it in inside the article. Every answer is emailed to you, like the quote form.</p></div>
          <button type="button" className="adm-icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </div>

        <div className="fb-body">
          <div className="fb-edit">
            {isNew && <div className="fb-presets" role="radiogroup" aria-label="Start from">
              {PRESETS.map(p => <button key={p.id} type="button" role="radio" aria-checked={preset === p.id} className="fb-preset" onClick={() => usePreset(p)}>
                <b>{p.label}</b><small>{p.hint}</small>
              </button>)}
            </div>}

            <div className="adm-seg fb-tabs" role="tablist">
              {[['fields', `Fields (${form.fields.length})`], ['text', 'Wording']].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}
            </div>

            {tab === 'text' ? <div className="fb-text">
              <label><span>Title</span><input className="fb-input" value={form.title} onChange={e => set('title', e.target.value)} maxLength={120} placeholder="Tell us what you need" /></label>
              <label><span>Short intro <small>optional</small></span><textarea className="fb-input" rows={2} value={form.intro} onChange={e => set('intro', e.target.value)} maxLength={300} placeholder="Why fill it in, what happens next" /></label>
              <label><span>Button</span><input className="fb-input" value={form.button} onChange={e => set('button', e.target.value)} maxLength={40} placeholder="Send" /></label>
              <label><span>Thank-you message</span><textarea className="fb-input" rows={2} value={form.success} onChange={e => set('success', e.target.value)} maxLength={300} placeholder="Shown after they send it" /></label>
            </div> : <>
              <ol className="fb-fields">
                {form.fields.map((f, i) => <FieldCard key={i} field={f} index={i} count={form.fields.length}
                  onChange={next => setField(i, next)} onMove={d => move(i, d)}
                  onDuplicate={() => setForm(x => ({ ...x, fields: [...x.fields.slice(0, i + 1), { ...f, options: [...f.options] }, ...x.fields.slice(i + 1)] }))}
                  onRemove={() => setForm(x => ({ ...x, fields: x.fields.filter((_, k) => k !== i) }))} />)}
              </ol>
              {form.fields.length < MAX_FIELDS ? <TypeMenu value="" label="Add a field" onChange={addField}
                trigger={(toggle, open) => <button type="button" className="fb-add" aria-haspopup="menu" aria-expanded={open} onClick={toggle}><Icon name="plus" /> Add a field</button>} />
                : <p className="bl-muted">A form can have up to {MAX_FIELDS} fields.</p>}
            </>}
          </div>
          <Preview form={form} />
        </div>

        <div className="fb-foot">
          {problems.length ? <ul className="fb-problems">{problems.slice(0, 2).map(p => <li key={p}><Icon name="alert" /> {p}</li>)}</ul> : <span className="fb-ok"><Icon name="check" /> Ready to go</span>}
          <div className="adm-dialog-actions">
            <button type="button" className="button button-secondary" onClick={onClose}>Cancel</button>
            <button type="button" className="button button-primary" disabled={blocking} onClick={() => onSave(attrsFromForm(form))}>{isNew ? 'Add to the article' : 'Save form'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

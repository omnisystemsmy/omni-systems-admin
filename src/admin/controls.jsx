// Form controls, toasts and dialogs shared by every admin editor.
import React, { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Icon } from '../ui/shared';
import { SiteImg } from '../lib/sites';

export const slugify = text => text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
export const fmtDate = value => (value ? new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value)) : '');
export const isHttpUrl = value => /^https?:\/\/\S+$/i.test(value.trim());

export function friendlyError(error) {
  const message = error?.message || String(error);
  if (error?.code === '23505') return /_code_key/.test(message) ? 'That code is already used. Pick a different one.' : 'That slug is already used. Pick a different one.';
  if (/slug_check/.test(message)) return 'Slug can only use lowercase letters, numbers and single dashes.';
  if (/code_check/.test(message)) return 'Code must look like WEB-11.';
  if (error?.code === '23503') return 'Something still uses this. Move or delete the services and projects in it first.';
  if (['PGRST205', '42P01'].includes(error?.code)) return /web_(sections|industries|faq|settings)/.test(message) ? 'Not set up yet: run supabase/setup-sections.sql in the Supabase SQL Editor once.' : 'This table is not set up yet in Supabase.';
  if (/row-level security/i.test(message)) return 'Your account is not allowed to make this change.';
  if (/Failed to fetch|NetworkError/i.test(message)) return 'Cannot reach Supabase. Check your connection and try again.';
  return message;
}

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------
const toastListeners = new Set();
export function toast(message, kind = 'ok') { toastListeners.forEach(listener => listener({ id: Date.now() + Math.random(), message, kind })); }

export function Toasts() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    const add = item => {
      setItems(list => [...list.slice(-2), item]);
      window.setTimeout(() => setItems(list => list.filter(entry => entry.id !== item.id)), item.kind === 'error' ? 6000 : 3200);
    };
    toastListeners.add(add);
    return () => toastListeners.delete(add);
  }, []);
  return <div className="adm-toasts" role="status" aria-live="polite">{items.map(item => <div key={item.id} className={`adm-toast is-${item.kind}`}><Icon name={item.kind === 'error' ? 'close' : 'check'} /><span>{item.message}</span></div>)}</div>;
}

export function ConfirmDialog({ title, text, confirmLabel = 'Delete', onConfirm, onCancel, busy }) {
  const cancelRef = useRef(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = event => { if (event.key === 'Escape' && !busy) onCancel(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);
  return <div className="adm-dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onCancel(); }}>
    <div className="adm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="adm-dialog-title">
      <h2 id="adm-dialog-title">{title}</h2>
      <p>{text}</p>
      <div className="adm-dialog-actions">
        <button ref={cancelRef} className="button button-secondary" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
        <button className="button adm-danger" type="button" onClick={onConfirm} disabled={busy}>{busy ? 'Deleting…' : confirmLabel}</button>
      </div>
    </div>
  </div>;
}

// ---------------------------------------------------------------------------
// Fields
// ---------------------------------------------------------------------------
export function Field({ label, hint, error, children, className = '' }) {
  return <label className={`adm-field ${className}`}><span>{label}</span>{children}{error ? <em className="adm-field-error">{error}</em> : hint && <small>{hint}</small>}</label>;
}

export function Segmented({ label, value, options, onChange }) {
  return <div className="adm-field"><span>{label}</span><div className="adm-seg adm-seg-full" role="radiogroup" aria-label={label}>
    {options.map(([v, text]) => <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'active' : ''} onClick={() => onChange(v)}>{text}</button>)}
  </div></div>;
}

export function Switch({ label, hint, checked, onChange }) {
  return <label className="adm-switch-row"><span><b>{label}</b>{hint && <small>{hint}</small>}</span><input type="checkbox" role="switch" checked={checked} onChange={event => onChange(event.target.checked)} /><i aria-hidden="true" /></label>;
}

// Dropdown that lists existing options and can create a new one from what you type.
export function CreatableSelect({ label, value, options, onChange, onCreate, error, hint, placeholder = 'Select…', createHint = 'Create' }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const id = useRef(`adm-combo-${Math.random().toString(36).slice(2)}`).current;
  const current = options.find(([v]) => v === value);
  const query = text.trim();
  const shown = options.filter(([, optionLabel]) => optionLabel.toLowerCase().includes(query.toLowerCase()));
  const canCreate = onCreate && query && !options.some(([v, optionLabel]) => optionLabel.toLowerCase() === query.toLowerCase() || v.toLowerCase() === query.toLowerCase());
  const items = [...shown.map(([v, optionLabel]) => ({ type: 'option', value: v, label: optionLabel })), ...(canCreate ? [{ type: 'create', label: query }] : [])];

  useEffect(() => {
    if (!open) return undefined;
    setText(''); setActive(Math.max(0, options.findIndex(([v]) => v === value)));
    window.setTimeout(() => inputRef.current?.focus(), 0);
    const onDown = event => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = async item => {
    if (!item) return;
    if (item.type === 'create') {
      setBusy(true);
      try { const created = await onCreate(item.label); if (created) onChange(created); setOpen(false); }
      catch (createError) { toast(friendlyError(createError), 'error'); }
      finally { setBusy(false); }
      return;
    }
    onChange(item.value); setOpen(false);
  };

  const onKey = event => {
    if (event.key === 'ArrowDown') { event.preventDefault(); setActive(i => Math.min(i + 1, items.length - 1)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(i => Math.max(i - 1, 0)); }
    else if (event.key === 'Enter') { event.preventDefault(); choose(items[active] || items[0]); }
    else if (event.key === 'Escape') { event.preventDefault(); setOpen(false); rootRef.current?.querySelector('.adm-combo-trigger')?.focus(); }
  };

  return <div className="adm-field" ref={rootRef}>
    <span id={`${id}-label`}>{label}</span>
    <div className={`adm-combo ${open ? 'is-open' : ''}`}>
      <button type="button" className="adm-combo-trigger" aria-haspopup="listbox" aria-expanded={open} aria-labelledby={`${id}-label`} aria-invalid={!!error} onClick={() => setOpen(!open)}>
        <span className={current || value ? '' : 'is-placeholder'}>{current ? current[1] : value || placeholder}</span><Icon name="chevron" />
      </button>
      {open && <div className="adm-combo-pop">
        <div className="adm-combo-search"><Icon name="search" /><input ref={inputRef} value={text} onChange={event => { setText(event.target.value); setActive(0); }} onKeyDown={onKey} placeholder={onCreate ? 'Search or type a new one…' : 'Search…'} aria-controls={`${id}-list`} aria-activedescendant={items[active] ? `${id}-${active}` : undefined} disabled={busy} /></div>
        <div className="adm-combo-list" role="listbox" id={`${id}-list`} aria-labelledby={`${id}-label`}>
          {items.map((item, index) => <button type="button" key={`${item.type}-${item.value || item.label}`} id={`${id}-${index}`} role="option" aria-selected={item.type === 'option' && item.value === value}
            className={`${index === active ? 'is-active' : ''} ${item.type === 'create' ? 'is-create' : ''}`} onMouseEnter={() => setActive(index)} onClick={() => choose(item)} disabled={busy}>
            {item.type === 'create' ? <><Icon name="plus" /><span>{busy ? 'Creating…' : <>{createHint} “<b>{item.label}</b>”</>}</span></> : <><span>{item.label}</span>{item.value === value && <Icon name="check" />}</>}
          </button>)}
          {!items.length && <p className="adm-combo-empty">Nothing found.</p>}
        </div>
      </div>}
    </div>
    {error ? <em className="adm-field-error">{error}</em> : hint && <small>{hint}</small>}
  </div>;
}

export function TagInput({ label, value, onChange, placeholder, suggestions, normalize = t => t, hint = 'Press Enter or comma to add.' }) {
  const [draft, setDraft] = useState('');
  const listId = useRef(`adm-sugg-${Math.random().toString(36).slice(2)}`).current;
  const add = text => {
    const items = text.split(',').map(t => normalize(t.trim())).filter(Boolean).filter(t => !value.includes(t));
    if (items.length) onChange([...value, ...items]);
    setDraft('');
  };
  return <div className="adm-field"><span>{label}</span>
    <div className="adm-tags" onClick={event => event.currentTarget.querySelector('input')?.focus()}>
      {value.map(tag => <span className="adm-tag" key={tag}>{tag}<button type="button" onClick={() => onChange(value.filter(t => t !== tag))} aria-label={`Remove ${tag}`}><Icon name="close" /></button></span>)}
      <input value={draft} list={suggestions ? listId : undefined} onChange={event => {
        const next = event.target.value;
        if (next.includes(',')) add(next);
        else if (suggestions?.some(([v]) => v === normalize(next))) add(next); // picked from the list
        else setDraft(next);
      }}
        onKeyDown={event => {
          if (event.key === 'Enter') { event.preventDefault(); add(draft); }
          if (event.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1));
        }} onBlur={() => draft && add(draft)} placeholder={value.length ? '' : placeholder} />
      {suggestions && <datalist id={listId}>{suggestions.filter(([v]) => !value.includes(v)).map(([v, text]) => <option key={v} value={v}>{text}</option>)}</datalist>}
    </div>{hint && <small>{hint}</small>}</div>;
}

// One item per line, stored as an array.
export function LinesField({ label, value, onChange, placeholder, hint = 'One item per line.' }) {
  const [text, setText] = useState(() => value.join('\n'));
  useEffect(() => {
    const parsed = text.split('\n').map(t => t.trim()).filter(Boolean);
    if (parsed.join('\n') !== value.join('\n')) setText(value.join('\n'));
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Field label={label} hint={`${hint} ${value.length ? `· ${value.length} item${value.length === 1 ? '' : 's'}` : ''}`}>
    <textarea rows={Math.min(Math.max(value.length + 1, 3), 10)} value={text} placeholder={placeholder}
      onChange={event => { setText(event.target.value); onChange(event.target.value.split('\n').map(t => t.trim()).filter(Boolean)); }} />
  </Field>;
}

// ---------------------------------------------------------------------------
// Uploads (public buckets; paid files never come here)
// ---------------------------------------------------------------------------
const LIMITS = {
  covers: { size: 5 * 1024 * 1024, types: ['image/png', 'image/jpeg', 'image/webp', 'image/avif'], hint: 'PNG, JPG, WebP or AVIF, up to 5 MB' },
  downloads: { size: 50 * 1024 * 1024, types: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'], hint: 'PDF or image, up to 50 MB' },
  videos: { size: 50 * 1024 * 1024, types: ['video/mp4', 'video/webm'], hint: 'MP4 or WebM, up to 50 MB' },
};

export async function uploadFile(bucket, file, folder) {
  const limit = LIMITS[bucket];
  if (!limit.types.includes(file.type)) throw new Error(`Unsupported file. Use ${limit.hint}.`);
  if (file.size > limit.size) throw new Error(`File is too large. Use ${limit.hint}.`);
  const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
  const path = `${folder || 'item'}/${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, { cacheControl: '31536000', contentType: file.type, upsert: false });
  if (error) throw error;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

/**
 * The shape each upload is shown in on the sites, from the hub's and portfolio's CSS (card covers are 4:3 and cropped
 * from the top; project and achievement pages show 16:9; logos sit in a square frame). Keep in step with that CSS.
 */
export const IMAGE_SIZES = {
  resourceCover: { ratio: [4, 5], size: [1080, 1350], note: 'Portrait. The resource page shows it whole; cards show the top part (4:3), so put the title at the top.' },
  cardCover: { ratio: [4, 3], size: [1600, 1200], note: 'Cards crop from the top, so keep the title and main subject high in the image.' },
  wideCover: { ratio: [16, 9], size: [1920, 1080], note: 'The page shows it 16:9. Cards and phones show the middle 4:3, so keep the subject in the centre.' },
  logo: { ratio: [1, 1], size: [512, 512], min: 200, note: 'Square, PNG or WebP with a transparent background. Shown small in a rounded frame, so leave a little space around it.' },
  gallery: { ratio: [16, 10], size: [1600, 1000], note: 'Screenshots in a grid on the project page.' },
  share: { ratio: [1200, 630], label: '1.91:1', size: [1200, 630], note: 'The usual size for link previews on Google and social media.' },
};

const COMMON_RATIOS = [[1, 1], [4, 5], [3, 4], [2, 3], [9, 16], [4, 3], [3, 2], [16, 10], [16, 9], [1200, 630, '1.91:1'], [21, 9]];
function ratioLabel(width, height) {
  const value = width / height;
  const near = COMMON_RATIOS.find(([w, h]) => Math.abs(w / h - value) / value < 0.03);
  return near ? near[2] || `${near[0]}:${near[1]}` : value >= 1 ? `${value.toFixed(2)}:1` : `1:${(1 / value).toFixed(2)}`;
}

/** The recommended shape and size, and how the uploaded image compares once it has loaded. */
function ImageSizeHint({ size, natural }) {
  const [rw, rh] = size.ratio;
  const label = size.label || `${rw}:${rh}`;
  let check = null;
  if (natural) {
    const off = Math.abs(natural.w / natural.h - rw / rh) / (rw / rh);
    const small = natural.w < (size.min || size.size[0] * 0.6);
    const status = off > 0.06 ? 'warn' : small ? 'warn' : 'good';
    const text = off > 0.06 ? `Your image is ${natural.w} × ${natural.h} (${ratioLabel(natural.w, natural.h)}), a different shape: part of it will be cut off.`
      : small ? `Your image is ${natural.w} × ${natural.h}: the right shape, but small, so it may look blurry.`
        : `Your image is ${natural.w} × ${natural.h} (${ratioLabel(natural.w, natural.h)}): a good fit.`;
    check = <small className={`adm-size-check is-${status}`}><Icon name={status === 'good' ? 'check' : 'alert'} />{text}</small>;
  }
  return <div className="adm-size">
    <p><b>Ratio {label}</b><span>{size.size[0]} × {size.size[1]} px</span></p>
    <small>{size.note}</small>
    {check}
  </div>;
}

export function UploadField({ label, bucket, value, onChange, folder, kind = 'image', onFile, error, size }) {
  const [natural, setNatural] = useState(null); // { src, w, h } of the image shown
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const inputRef = useRef(null);
  const handle = async file => {
    if (!file) return;
    setBusy(true);
    try { const url = await uploadFile(bucket, file, folder); onChange(url); onFile?.(file); toast('Uploaded.'); }
    catch (uploadError) { toast(friendlyError(uploadError), 'error'); }
    finally { setBusy(false); if (inputRef.current) inputRef.current.value = ''; }
  };
  const fileName = value ? decodeURIComponent(value.split('/').pop()) : '';
  return <div className="adm-field"><span>{label}</span>
    {size && <ImageSizeHint size={size} natural={value && natural?.src === value ? natural : null} />}
    <div className={`adm-drop ${over ? 'is-over' : ''} ${value ? 'has-value' : ''} is-${kind}`}
      onDragOver={event => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={event => { event.preventDefault(); setOver(false); handle(event.dataTransfer.files?.[0]); }}>
      {value && kind === 'video' && <video src={value} muted loop playsInline autoPlay controls={false} aria-hidden="true" />}
      {value && kind !== 'file' && kind !== 'video' && <SiteImg src={value} alt="" onLoad={event => setNatural({ src: value, w: event.currentTarget.naturalWidth, h: event.currentTarget.naturalHeight })} />}
      {value && kind === 'file' && <div className="adm-file"><Icon name="file" /><span>{fileName}</span></div>}
      {!value && <div className="adm-drop-empty"><Icon name={kind === 'image' || kind === 'logo' ? 'image' : 'upload'} /><b>{busy ? 'Uploading…' : 'Drop a file or browse'}</b><small>{LIMITS[bucket].hint}</small></div>}
      <div className="adm-drop-actions">
        <button className="button button-secondary" type="button" onClick={() => inputRef.current?.click()} disabled={busy}><Icon name="upload" /> {busy ? 'Uploading…' : value ? 'Replace' : 'Browse'}</button>
        {value && <button className="button button-secondary" type="button" onClick={() => onChange('')} disabled={busy}>Remove</button>}
      </div>
      <input ref={inputRef} type="file" accept={LIMITS[bucket].types.join(',')} hidden onChange={event => handle(event.target.files?.[0])} />
    </div>
    {error && <em className="adm-field-error">{error}</em>}
    <details className="adm-url"><summary>Or paste a URL</summary><input type="url" value={value || ''} onChange={event => onChange(event.target.value)} placeholder="https://… or /assets/…" /></details>
  </div>;
}

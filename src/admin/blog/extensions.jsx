// TipTap pieces for the blog editor. The custom blocks round-trip through Markdown:
//   :::product {type="service" slug="x"} :::       (atom: a card for a website product, service or portfolio project)
//   :::callout {type="tip"}\n…\n:::                 (container with rich content)
//   :::embed {url="…" caption="…"} :::           (atom: a YouTube video or social post, see embeds.js)
//   :::form {title="…" fields="…"} :::            (atom: a form readers fill in on the site, emailed to the studio, see forms.js)
import { Node, Extension, mergeAttributes, createAtomBlockMarkdownSpec, createBlockMarkdownSpec } from '@tiptap/core';
import { ReactNodeViewRenderer, NodeViewWrapper, NodeViewContent } from '@tiptap/react';
import Suggestion from '@tiptap/suggestion';
import { PluginKey } from '@tiptap/pm/state';
import { useEffect, useState } from 'react';
import { loadCatalog, findItem, PRODUCT_TYPES } from './catalog';
import { parseEmbed, youtubeThumb } from './embeds';
import { FIELD_TYPES, formFromAttrs } from './forms';

/* ---------- Product card ---------- */

function ProductView({ node, deleteNode, selected, extension, getPos }) {
  const { type, slug } = node.attrs;
  const [item, setItem] = useState(undefined);
  useEffect(() => {
    let live = true;
    loadCatalog().then(items => live && setItem(findItem(items, type, slug)));
    return () => { live = false; };
  }, [type, slug]);

  return (
    <NodeViewWrapper className={`bl-product${selected ? ' is-selected' : ''}`} data-drag-handle contentEditable={false}>
      {item === undefined ? <div className="bl-product-body"><span className="bl-muted">Loading product…</span></div>
        : item === null ? (
          <div className="bl-product-body">
            <strong>Missing product</strong>
            <span className="bl-muted">{PRODUCT_TYPES[type]?.label || type} “{slug}” is not in the website's products, services or portfolio. It will not show on the site.</span>
          </div>
        ) : (
          <>
            <div className="bl-product-media">{item.image ? <img src={item.image} alt="" /> : <span>{item.title.slice(0, 1)}</span>}</div>
            <div className="bl-product-body">
              <span className="bl-product-kind">{PRODUCT_TYPES[type]?.label} · {item.kind}{item.status !== 'published' ? ' · draft' : ''}</span>
              <strong>{item.title}</strong>
              {item.text && <span className="bl-product-text">{item.text}</span>}
              <span className="bl-product-price">{item.price}</span>
            </div>
          </>
        )}
      <div className="bl-node-tools">
        <button type="button" onClick={() => extension.options.onEdit?.(getPos())}>Change</button>
        <button type="button" onClick={deleteNode} aria-label="Remove product">Remove</button>
      </div>
    </NodeViewWrapper>
  );
}

export const ProductNode = Node.create({
  name: 'product',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addOptions() { return { onEdit: null }; },
  addAttributes() {
    return {
      type: { default: 'product', parseHTML: el => el.getAttribute('data-type') },
      slug: { default: '', parseHTML: el => el.getAttribute('data-slug') },
    };
  },
  parseHTML() { return [{ tag: 'div[data-product]' }]; },
  renderHTML({ HTMLAttributes, node }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-product': '', 'data-type': node.attrs.type, 'data-slug': node.attrs.slug })];
  },
  addNodeView() { return ReactNodeViewRenderer(ProductView); },
  addCommands() {
    // A paragraph after the card keeps the cursor out of it, so typing does not replace the card.
    return { insertProduct: attrs => ({ commands }) => commands.insertContent([{ type: this.name, attrs }, { type: 'paragraph' }]) };
  },
  ...createAtomBlockMarkdownSpec({ nodeName: 'product', requiredAttributes: ['type', 'slug'], allowedAttributes: ['type', 'slug'] }),
});

/* ---------- Callout ---------- */

export const CALLOUTS = {
  tip: { label: 'Tip' },
  note: { label: 'Note' },
  warning: { label: 'Warning' },
};

function CalloutView({ node, updateAttributes }) {
  const type = CALLOUTS[node.attrs.type] ? node.attrs.type : 'tip';
  return (
    <NodeViewWrapper className={`bl-callout is-${type}`}>
      <div className="bl-callout-side" contentEditable={false}>
        <select value={type} onChange={e => updateAttributes({ type: e.target.value })} aria-label="Callout type">
          {Object.entries(CALLOUTS).map(([key, c]) => <option key={key} value={key}>{c.label}</option>)}
        </select>
      </div>
      <NodeViewContent className="bl-callout-body" />
    </NodeViewWrapper>
  );
}

export const CalloutNode = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() {
    return { type: { default: 'tip', parseHTML: el => el.getAttribute('data-type') || 'tip' } };
  },
  parseHTML() { return [{ tag: 'div[data-callout]' }]; },
  renderHTML({ HTMLAttributes, node }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-callout': '', 'data-type': node.attrs.type }), 0];
  },
  addNodeView() { return ReactNodeViewRenderer(CalloutView); },
  addCommands() {
    return {
      setCallout: (type = 'tip') => ({ commands }) => commands.wrapIn(this.name, { type }),
    };
  },
  ...createBlockMarkdownSpec({ nodeName: 'callout', defaultAttributes: { type: 'tip' }, allowedAttributes: ['type'], content: 'block' }),
});

/* ---------- Embed: YouTube video or social post ---------- */

// Attribute values are written as key="value" in Markdown, so quotes and braces are kept out of them.
export const cleanAttr = text => String(text || '').replace(/["{}]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);

function EmbedView({ node, deleteNode, selected, updateAttributes, extension, getPos }) {
  const { url, caption } = node.attrs;
  const e = parseEmbed(url);
  return (
    <NodeViewWrapper className={`bl-embed${selected ? ' is-selected' : ''}`} data-drag-handle contentEditable={false}>
      <div className="bl-embed-head">
        <span className={`bl-embed-badge is-${e?.platform || 'link'}`}>{e ? (e.platform === 'link' ? 'Link' : e.label) : 'Invalid link'}</span>
        <a href={url} target="_blank" rel="noreferrer" className="bl-embed-url">{url}</a>
      </div>
      {e?.platform === 'youtube' && e.id ? <div className={`bl-embed-media is-youtube${e.vertical ? ' is-vertical' : ''}`}><img src={youtubeThumb(e.id)} alt="" /><span className="bl-embed-play" aria-hidden="true">▶</span></div>
        : e?.src ? <div className="bl-embed-media is-post"><iframe src={e.src} title={caption || `${e.label} post`} loading="lazy" tabIndex={-1} /></div>
          : <p className="bl-muted bl-embed-note">{e ? 'Shown as a link card: this link is not a post or video the site can embed.' : 'This is not a valid link. It will not show on the site.'}</p>}
      <input className="bl-embed-caption" value={caption || ''} placeholder="Caption (optional): what readers will see in it"
        onChange={ev => updateAttributes({ caption: cleanAttr(ev.target.value) })} onKeyDown={ev => ev.stopPropagation()} aria-label="Embed caption" />
      <div className="bl-node-tools">
        <button type="button" onClick={() => extension.options.onEdit?.(getPos(), url)}>Change</button>
        <button type="button" onClick={deleteNode} aria-label="Remove embed">Remove</button>
      </div>
    </NodeViewWrapper>
  );
}

export const EmbedNode = Node.create({
  name: 'embed',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addOptions() { return { onEdit: null }; },
  addAttributes() {
    return {
      url: { default: '', parseHTML: el => el.getAttribute('data-url') },
      caption: { default: '', parseHTML: el => el.getAttribute('data-caption') || '' },
    };
  },
  parseHTML() { return [{ tag: 'div[data-embed]' }]; },
  renderHTML({ HTMLAttributes, node }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-embed': '', 'data-url': node.attrs.url, 'data-caption': node.attrs.caption })];
  },
  addNodeView() { return ReactNodeViewRenderer(EmbedView); },
  addCommands() {
    return { insertEmbed: attrs => ({ commands }) => commands.insertContent([{ type: this.name, attrs }, { type: 'paragraph' }]) };
  },
  ...createAtomBlockMarkdownSpec({ nodeName: 'embed', requiredAttributes: ['url'], allowedAttributes: ['url', 'caption'] }),
});

/* ---------- Form: readers fill it in on the site ---------- */

function FormView({ node, deleteNode, selected, extension, getPos }) {
  const form = formFromAttrs(node.attrs);
  return (
    <NodeViewWrapper className={`bl-formblock${selected ? ' is-selected' : ''}`} data-drag-handle contentEditable={false}>
      <div className="bl-formblock-bar" aria-hidden="true" />
      <div className="bl-formblock-body" onDoubleClick={() => extension.options.onEdit?.(getPos(), node.attrs)}>
        <span className="bl-formblock-kind">Form · emailed to you</span>
        <strong>{form.title || 'Tell us what you need'}</strong>
        {form.intro && <p>{form.intro}</p>}
        <div className="bl-formblock-fields">
          {form.fields.length ? form.fields.map((f, i) => <span key={i} className="bl-formblock-field" title={FIELD_TYPES[f.type]?.label}>
            <i aria-hidden="true">{FIELD_TYPES[f.type]?.icon}</i>{f.label}{f.required && <b aria-label="required">*</b>}
          </span>) : <span className="bl-muted">No fields yet: this form will not show on the site.</span>}
        </div>
        <span className="bl-formblock-btn">{form.button || 'Send'} →</span>
      </div>
      <div className="bl-node-tools">
        <button type="button" onClick={() => extension.options.onEdit?.(getPos(), node.attrs)}>Edit form</button>
        <button type="button" onClick={deleteNode} aria-label="Remove form">Remove</button>
      </div>
    </NodeViewWrapper>
  );
}

export const FormNode = Node.create({
  name: 'form',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addOptions() { return { onEdit: null }; },
  addAttributes() {
    const attr = name => ({ default: '', parseHTML: el => el.getAttribute(`data-${name}`) || '' });
    return { title: attr('title'), intro: attr('intro'), button: attr('button'), success: attr('success'), fields: attr('fields') };
  },
  parseHTML() { return [{ tag: 'div[data-form]' }]; },
  renderHTML({ HTMLAttributes, node }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-form': '', ...Object.fromEntries(Object.entries(node.attrs).map(([k, v]) => [`data-${k}`, v])) })];
  },
  addNodeView() { return ReactNodeViewRenderer(FormView); },
  addCommands() {
    return { insertForm: attrs => ({ commands }) => commands.insertContent([{ type: this.name, attrs }, { type: 'paragraph' }]) };
  },
  ...createAtomBlockMarkdownSpec({ nodeName: 'form', allowedAttributes: ['title', 'intro', 'button', 'success', 'fields'] }),
});

/* ---------- Slash menu ---------- */

// Each command runs after the "/query" text has been deleted. `ui` lets a command open a picker (image, product).
export const SLASH_ITEMS = [
  { id: 'p', title: 'Text', hint: 'Plain paragraph', glyph: 'T', keys: 'text paragraph', run: c => c.setParagraph() },
  { id: 'h2', title: 'Heading', hint: 'Section title (H2)', glyph: 'H2', keys: 'heading h2 section', run: c => c.setHeading({ level: 2 }) },
  { id: 'h3', title: 'Subheading', hint: 'Smaller title (H3), e.g. an FAQ question', glyph: 'H3', keys: 'subheading h3 question faq', run: c => c.setHeading({ level: 3 }) },
  { id: 'ul', title: 'Bulleted list', hint: 'Simple list', glyph: '•', keys: 'bullet list ul', run: c => c.toggleBulletList() },
  { id: 'ol', title: 'Numbered list', hint: 'Steps in order', glyph: '1.', keys: 'numbered ordered list steps ol', run: c => c.toggleOrderedList() },
  { id: 'quote', title: 'Quote', hint: 'Quote or testimonial', glyph: '“', keys: 'quote blockquote', run: c => c.toggleBlockquote() },
  { id: 'tip', title: 'Callout', hint: 'Highlighted tip, note or warning', icon: 'spark', keys: 'callout tip note warning box', run: c => c.setCallout('tip') },
  { id: 'code', title: 'Code', hint: 'Code block', icon: 'code', keys: 'code snippet', run: c => c.toggleCodeBlock() },
  { id: 'hr', title: 'Divider', hint: 'Horizontal line', glyph: '—', keys: 'divider line hr separator', run: c => c.setHorizontalRule() },
  { id: 'image', title: 'Image', hint: 'Upload a picture', icon: 'image', keys: 'image picture photo upload', ui: 'image' },
  { id: 'product', title: 'Product, service or project', hint: 'Card for a product, service or portfolio project', icon: 'tag', keys: 'product sell buy service portfolio project work case cta card', ui: 'product' },
  { id: 'embed', title: 'Video or post', hint: 'YouTube video, or a post from Instagram, Facebook, Threads, LinkedIn or TikTok', icon: 'play', keys: 'embed video youtube social post instagram facebook threads linkedin tiktok twitter x reel', ui: 'embed' },
  { id: 'faq', title: 'FAQ section', hint: 'H2 “FAQ” and a first question', icon: 'message', keys: 'faq questions', ui: 'faq' },
  { id: 'form', title: 'Form or quote request', hint: 'Readers fill it in on the site; it is emailed to you', icon: 'mail', keys: 'form quote request enquiry inquiry lead contact sebut harga borang', ui: 'form', blogOnly: true },
];

export const filterSlash = (query, forms = false) => {
  const q = query.toLowerCase().trim();
  const items = forms ? SLASH_ITEMS : SLASH_ITEMS.filter(item => !item.blogOnly);
  if (!q) return items;
  return items.filter(item => item.title.toLowerCase().includes(q) || item.keys.includes(q));
};

/**
 * The "/" menu. It does not draw anything: it reports its state to options.onState
 * ({ items, index, rect, pick } or null) and RichEditor draws the menu.
 */
export const SlashCommand = Extension.create({
  name: 'slashCommand',
  addOptions() { return { onState: () => {}, onPick: () => {}, forms: false }; },
  addProseMirrorPlugins() {
    const { onState, onPick, forms } = this.options;
    let state = null;
    const emit = next => { state = next; onState(next); };
    return [Suggestion({
      editor: this.editor,
      pluginKey: new PluginKey('slashCommand'),
      char: '/',
      startOfLine: false,
      allow: ({ state: s, range }) => {
        const $from = s.doc.resolve(range.from);
        return $from.parent.type.name === 'paragraph';
      },
      items: ({ query }) => filterSlash(query, forms),
      command: ({ editor, range, props }) => {
        editor.chain().focus().deleteRange(range).run();
        onPick(props, editor);
      },
      render: () => ({
        onStart: props => emit({ items: props.items, index: 0, rect: props.clientRect?.(), pick: props.command }),
        onUpdate: props => emit({ items: props.items, index: 0, rect: props.clientRect?.(), pick: props.command }),
        onKeyDown: ({ event }) => {
          if (!state) return false;
          if (event.key === 'Escape') { emit(null); return true; }
          const n = state.items.length;
          if (!n) return false;
          if (event.key === 'ArrowDown') { emit({ ...state, index: (state.index + 1) % n }); return true; }
          if (event.key === 'ArrowUp') { emit({ ...state, index: (state.index - 1 + n) % n }); return true; }
          if (event.key === 'Enter' || event.key === 'Tab') { state.pick(state.items[state.index]); return true; }
          return false;
        },
        onExit: () => emit(null),
      }),
    })];
  },
});

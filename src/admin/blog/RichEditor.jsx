// Notion-style writing surface: type "/" for blocks, select text for formatting, drop or paste images.
// It edits Markdown: `value` comes in as Markdown and `onChange` gets Markdown back.
import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { useEditor, useEditorState, EditorContent } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { Markdown } from '@tiptap/markdown';
import { Placeholder, CharacterCount } from '@tiptap/extensions';
import { NodeSelection } from '@tiptap/pm/state';
import { Icon } from '../../ui/shared';
import { toast, friendlyError, uploadFile } from '../controls';
import { ProductNode, CalloutNode, EmbedNode, FormNode, SlashCommand } from './extensions';
import ProductPicker from './ProductPicker';
import EmbedPicker from './EmbedPicker';
import FormBuilder from './FormBuilder';
import { parseEmbed } from './embeds';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/avif'];

// Stable references: BubbleMenu re-registers its plugin whenever these change.
const isImage = state => state.selection instanceof NodeSelection && state.selection.node.type.name === 'image';
const showText = ({ editor, state }) => !state.selection.empty && !(state.selection instanceof NodeSelection) && !editor.isActive('codeBlock');
const showImage = ({ state }) => isImage(state);
const TEXT_MENU = { placement: 'top', offset: 8 };
const IMAGE_MENU = { placement: 'bottom', offset: 8 };
const MARKS = ['bold', 'italic', 'strike', 'code', 'link', 'blockquote'];

const RichEditor = forwardRef(function RichEditor({ value, onChange, folder = 'draft', uploadRoot = 'blog', placeholder, forms = false }, ref) {
  const [slash, setSlash] = useState(null);
  const [picker, setPicker] = useState(null); // { pos?: number } when open
  const [embedPicker, setEmbedPicker] = useState(null); // { pos?, url? } when open
  const [formBuilder, setFormBuilder] = useState(null); // { pos?, attrs? } when open (forms: blog articles only)
  const [linking, setLinking] = useState(null); // href being edited
  const [uploading, setUploading] = useState(0);
  const fileRef = useRef(null);
  const folderRef = useRef(folder);
  folderRef.current = folder;
  const pickRef = useRef(null);
  const embedRef = useRef(null); // set once the editor exists; used by handlePaste

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        link: { openOnClick: false, autolink: true, defaultProtocol: 'https', HTMLAttributes: { rel: null, target: null } },
        underline: false,
      }),
      Markdown,
      Image.configure({ inline: false, allowBase64: false }),
      Placeholder.configure({
        includeChildren: false,
        placeholder: ({ node }) => (node.type.name === 'heading' ? `Heading ${node.attrs.level}` : placeholder || 'Write, or type “/” for headings, images, products, videos…'),
      }),
      CharacterCount,
      ProductNode.configure({ onEdit: pos => setPicker({ pos }) }),
      CalloutNode,
      EmbedNode.configure({ onEdit: (pos, url) => setEmbedPicker({ pos, url }) }),
      FormNode.configure({ onEdit: (pos, attrs) => setFormBuilder({ pos, attrs }) }),
      SlashCommand.configure({ onState: setSlash, onPick: (item, ed) => pickRef.current?.(item, ed), forms }),
    ],
    content: value || '',
    contentType: 'markdown',
    editorProps: {
      attributes: { class: 'bl-prose', spellcheck: 'true' },
      handleDrop: (view, event, _slice, moved) => {
        const files = [...(event.dataTransfer?.files || [])].filter(f => IMAGE_TYPES.includes(f.type));
        if (moved || !files.length) return false;
        event.preventDefault();
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        files.forEach(file => uploadImage(file, at));
        return true;
      },
      handlePaste: (view, event) => {
        const files = [...(event.clipboardData?.files || [])].filter(f => IMAGE_TYPES.includes(f.type));
        if (!files.length) {
          // A YouTube video or social post link pasted on an empty line becomes an embed.
          const text = event.clipboardData?.getData('text/plain')?.trim() || '';
          const embed = /^https?:\/\/\S+$/.test(text) ? parseEmbed(text) : null;
          const { $from, empty } = view.state.selection;
          if (!embed || !(embed.src || embed.id) || !empty || $from.parent.type.name !== 'paragraph' || $from.parent.content.size) return false;
          event.preventDefault();
          embedRef.current?.({ url: embed.url, caption: '' });
          return true;
        }
        event.preventDefault();
        files.forEach(file => uploadImage(file));
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => onChange(ed.getMarkdown()),
  });

  async function uploadImage(file, at) {
    if (!editor) return;
    setUploading(n => n + 1);
    try {
      const src = await uploadFile('covers', file, `${uploadRoot}/${folderRef.current || 'draft'}`);
      const alt = file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').replace(/\b(img|image|screenshot|photo)\b\s*\d*/gi, '').trim();
      const chain = editor.chain().focus();
      (at != null ? chain.insertContentAt(at, { type: 'image', attrs: { src, alt } }) : chain.setImage({ src, alt })).run();
      toast('Image added. Check its alt text.');
    } catch (error) {
      toast(friendlyError(error), 'error');
    } finally {
      setUploading(n => n - 1);
    }
  }

  embedRef.current = attrs => editor?.chain().focus().insertEmbed(attrs).run();
  pickRef.current = (item, ed) => {
    if (item.run) { item.run(ed.chain().focus()).run(); return; }
    if (item.ui === 'image') fileRef.current?.click();
    if (item.ui === 'product') setPicker({});
    if (item.ui === 'embed') setEmbedPicker({});
    if (item.ui === 'form') setFormBuilder({});
    if (item.ui === 'faq') {
      ed.chain().focus().insertContent([
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'FAQ' }] },
        { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Question?' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Short, direct answer.' }] },
      ]).run();
    }
  };

  // Keep the editor in step when the post is swapped (e.g. loaded after mount).
  const lastValue = useRef(value);
  useEffect(() => {
    if (!editor || value === lastValue.current) return;
    lastValue.current = value;
    if (value !== editor.getMarkdown()) editor.commands.setContent(value || '', { contentType: 'markdown', emitUpdate: false });
  }, [editor, value]);
  useEffect(() => { if (editor) lastValue.current = value; });

  useImperativeHandle(ref, () => ({
    focus: () => editor?.commands.focus('start'),
    insertProduct: attrs => editor?.chain().focus('end').insertProduct(attrs).run(),
    insertEmbed: attrs => editor?.chain().focus('end').insertEmbed(attrs).run(),
    scrollToHeading: index => {
      const el = editor?.view.dom.querySelectorAll('h2, h3')[index];
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    },
  }), [editor]);

  function chooseEmbed(attrs) {
    if (embedPicker?.pos != null) {
      editor.chain().focus().command(({ tr }) => { tr.setNodeMarkup(embedPicker.pos, undefined, attrs); return true; }).run();
    } else {
      editor.chain().focus().insertEmbed(attrs).run();
    }
    setEmbedPicker(null);
  }

  function saveForm(attrs) {
    if (formBuilder?.pos != null) {
      editor.chain().focus().command(({ tr }) => { tr.setNodeMarkup(formBuilder.pos, undefined, attrs); return true; }).run();
    } else {
      editor.chain().focus().insertForm(attrs).run();
    }
    setFormBuilder(null);
  }

  function chooseProduct(item) {
    const attrs = { type: item.type, slug: item.slug };
    if (picker?.pos != null) {
      editor.chain().focus().command(({ tr }) => { tr.setNodeMarkup(picker.pos, undefined, attrs); return true; }).run();
    } else {
      editor.chain().focus().insertProduct(attrs).run();
    }
    setPicker(null);
  }

  // Re-render only for what the menus show, not on every keystroke.
  const ui = useEditorState({
    editor,
    selector: ({ editor: ed }) => {
      if (!ed) return null;
      const active = Object.fromEntries(MARKS.map(name => [name, ed.isActive(name)]));
      active.h2 = ed.isActive('heading', { level: 2 });
      active.h3 = ed.isActive('heading', { level: 3 });
      return { active, alt: isImage(ed.state) ? ed.state.selection.node.attrs.alt || '' : null };
    },
  });

  if (!editor) return <div className="bl-editor is-loading" aria-busy="true" />;

  const mark = (key, label, icon, run) => (
    <button type="button" className={ui?.active[key] ? 'is-active' : ''} onMouseDown={e => e.preventDefault()} onClick={run} title={label} aria-label={label} aria-pressed={!!ui?.active[key]}>{icon}</button>
  );

  return (
    <div className="bl-editor">
      <BubbleMenu editor={editor} className="bl-bubble" options={TEXT_MENU} shouldShow={showText}>
        {linking != null ? (
          <form className="bl-bubble-link" onSubmit={e => {
            e.preventDefault();
            const href = linking.trim();
            const chain = editor.chain().focus().extendMarkRange('link');
            (href ? chain.setLink({ href }) : chain.unsetLink()).run();
            setLinking(null);
          }}>
            <input autoFocus value={linking} onChange={e => setLinking(e.target.value)} placeholder="Paste a link or /path" onKeyDown={e => { if (e.key === 'Escape') setLinking(null); }} />
            <button type="submit">Apply</button>
          </form>
        ) : (
          <>
            {mark('h2', 'Heading', <b>H2</b>, () => editor.chain().focus().toggleHeading({ level: 2 }).run())}
            {mark('h3', 'Subheading', <b>H3</b>, () => editor.chain().focus().toggleHeading({ level: 3 }).run())}
            <span className="bl-bubble-sep" />
            {mark('bold', 'Bold (Ctrl+B)', <b>B</b>, () => editor.chain().focus().toggleBold().run())}
            {mark('italic', 'Italic (Ctrl+I)', <i>I</i>, () => editor.chain().focus().toggleItalic().run())}
            {mark('strike', 'Strikethrough', <s>S</s>, () => editor.chain().focus().toggleStrike().run())}
            {mark('code', 'Inline code', <code>{'<>'}</code>, () => editor.chain().focus().toggleCode().run())}
            <span className="bl-bubble-sep" />
            {mark('link', 'Link (Ctrl+K)', <Icon name="link" />, () => setLinking(editor.getAttributes('link').href || ''))}
            {mark('blockquote', 'Quote', <span>“</span>, () => editor.chain().focus().toggleBlockquote().run())}
          </>
        )}
      </BubbleMenu>

      <BubbleMenu editor={editor} className="bl-bubble bl-bubble-image" options={IMAGE_MENU} shouldShow={showImage}>
        <label>
          <span>Alt text</span>
          <input value={ui?.alt ?? ''} placeholder="Describe the image for Google and screen readers"
            onChange={e => editor.chain().updateAttributes('image', { alt: e.target.value }).setNodeSelection(editor.state.selection.from).run()} />
        </label>
        <button type="button" onClick={() => editor.chain().focus().deleteSelection().run()} aria-label="Remove image"><Icon name="trash" /></button>
      </BubbleMenu>

      <EditorContent editor={editor} onKeyDown={e => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !editor.state.selection.empty) { e.preventDefault(); e.stopPropagation(); setLinking(editor.getAttributes('link').href || ''); }
      }} />

      {slash && slash.rect && (
        <SlashMenu state={slash} onPick={item => slash.pick(item)} />
      )}

      {uploading > 0 && <div className="bl-uploading" role="status"><span className="bl-spinner" /> Uploading image…</div>}
      <input ref={fileRef} type="file" accept={IMAGE_TYPES.join(',')} hidden onChange={e => { const f = e.target.files?.[0]; if (f) uploadImage(f); e.target.value = ''; }} />
      {embedPicker && <EmbedPicker initialUrl={embedPicker.url || ''} title={embedPicker.pos != null ? 'Change the video or post' : 'Add a video or post'}
        onPick={chooseEmbed} onClose={() => { setEmbedPicker(null); editor.commands.focus(); }} />}
      {formBuilder && <FormBuilder initial={formBuilder.attrs || null} onSave={saveForm} onClose={() => { setFormBuilder(null); editor.commands.focus(); }} />}
      {picker && <ProductPicker title={picker.pos != null ? 'Change card' : 'Add a product, service or project card'} onPick={chooseProduct} onClose={() => { setPicker(null); editor.commands.focus(); }} />}
    </div>
  );
});

function SlashMenu({ state, onPick }) {
  const listRef = useRef(null);
  const { items, index, rect } = state;
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [index]);
  const style = useMemo(() => {
    const below = window.innerHeight - rect.bottom > 340;
    return { left: Math.min(rect.left, window.innerWidth - 300), ...(below ? { top: rect.bottom + 6 } : { bottom: window.innerHeight - rect.top + 6 }) };
  }, [rect]);
  return (
    <div className="bl-slash" style={style} role="listbox" aria-label="Insert block" ref={listRef} onMouseDown={e => e.preventDefault()}>
      {items.length ? items.map((item, i) => (
        <button key={item.id} type="button" role="option" aria-selected={i === index} className={i === index ? 'is-active' : ''} onClick={() => onPick(item)}>
          <span className="bl-slash-icon">{item.icon ? <Icon name={item.icon} /> : item.glyph}</span>
          <span><b>{item.title}</b><small>{item.hint}</small></span>
        </button>
      )) : <p className="bl-slash-empty">No matching block</p>}
    </div>
  );
}

export default RichEditor;

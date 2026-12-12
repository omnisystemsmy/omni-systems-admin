// Forms inside blog articles, as the editor stores them:
//   :::form {title="…" intro="…" button="…" success="…" fields="<URI-encoded JSON>"} :::
// The website renders them and emails each answer to the studio (website: lib/blogForm.ts, app/api/blog-form).
// Keep FIELD_TYPES and the limits in step with lib/blogForm.ts on the website.

export const FIELD_TYPES = {
  text: { label: 'Short text', hint: 'A name, company, town…', icon: 'T' },
  email: { label: 'Email', hint: 'Checked as an email address', icon: '@' },
  phone: { label: 'Phone / WhatsApp', hint: 'Checked as a phone number', icon: '☎' },
  textarea: { label: 'Long text', hint: 'A message or project details', icon: '¶' },
  select: { label: 'Dropdown', hint: 'Pick one from a list', icon: '▾' },
  choice: { label: 'Buttons (pick one)', hint: 'Options as tappable buttons', icon: '◉' },
  checkboxes: { label: 'Tick boxes (pick many)', hint: 'Choose any number', icon: '☑' },
};
export const HAS_OPTIONS = ['select', 'choice', 'checkboxes'];
export const MAX_FIELDS = 12;
export const MAX_OPTIONS = 12;

const clean = (text, max) => String(text || '').replace(/["{}]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

export const NEEDS = ['Website', 'Online store', 'Web app or system', 'Mobile app', 'Desktop software', 'Not sure yet'];
export const BUDGETS = ['Under RM5,000', 'RM5,000 to RM10,000', 'RM10,000 to RM20,000', 'RM20,000 to RM50,000', 'Above RM50,000', 'Not sure yet'];

export const PRESETS = [
  {
    id: 'quote', label: 'Quote request', hint: 'What they need, budget and how to reach them',
    form: {
      title: 'Planning something like this? Get a quote',
      intro: 'Tell us what you need. We reply with a written quotation: the scope, the price and the timeline.',
      button: 'Send my request', success: 'Thank you. We have your request and will reply on WhatsApp or by email soon.',
      fields: [
        { label: 'Your name', type: 'text', required: true, options: [], placeholder: '' },
        { label: 'WhatsApp number', type: 'phone', required: true, options: [], placeholder: '012 345 6789' },
        { label: 'Email', type: 'email', required: false, options: [], placeholder: 'you@company.com' },
        { label: 'What do you need?', type: 'select', required: true, options: NEEDS, placeholder: '' },
        { label: 'Budget', type: 'choice', required: false, options: BUDGETS, placeholder: '' },
        { label: 'Tell us about the project', type: 'textarea', required: false, options: [], placeholder: 'What should it do, who will use it, any deadline…' },
      ],
    },
  },
  {
    id: 'question', label: 'Quick question', hint: 'Name, email and a message',
    form: {
      title: 'Have a question about this?', intro: 'Ask us anything about the topic of this article.',
      button: 'Send my question', success: 'Thank you. We will reply by email soon.',
      fields: [
        { label: 'Your name', type: 'text', required: true, options: [], placeholder: '' },
        { label: 'Email', type: 'email', required: true, options: [], placeholder: 'you@company.com' },
        { label: 'Your question', type: 'textarea', required: true, options: [], placeholder: '' },
      ],
    },
  },
  {
    id: 'call', label: 'Call back', hint: 'A number and a good time to call',
    form: {
      title: 'Prefer to talk it through?', intro: 'Leave your number and we will call you back.',
      button: 'Call me back', success: 'Thank you. We will call you at the time you chose.',
      fields: [
        { label: 'Your name', type: 'text', required: true, options: [], placeholder: '' },
        { label: 'Phone number', type: 'phone', required: true, options: [], placeholder: '012 345 6789' },
        { label: 'Best time to call', type: 'choice', required: false, options: ['Morning', 'Afternoon', 'Evening'], placeholder: '' },
        { label: 'What would you like to discuss?', type: 'textarea', required: false, options: [], placeholder: '' },
      ],
    },
  },
  {
    id: 'blank', label: 'Blank form', hint: 'Start with a name and an email',
    form: {
      title: 'Tell us what you need', intro: '', button: 'Send', success: 'Thank you. We will reply soon.',
      fields: [
        { label: 'Your name', type: 'text', required: true, options: [], placeholder: '' },
        { label: 'Email', type: 'email', required: true, options: [], placeholder: '' },
      ],
    },
  },
];

export const cloneForm = form => ({ ...form, fields: form.fields.map(f => ({ ...f, options: [...(f.options || [])] })) });

export function decodeFields(raw) {
  if (!raw) return [];
  try {
    const list = JSON.parse(decodeURIComponent(raw));
    return Array.isArray(list) ? list.filter(f => f && FIELD_TYPES[f.type]).map(f => ({
      label: String(f.label || ''), type: f.type, required: f.required === true,
      options: Array.isArray(f.options) ? f.options.map(String) : [], placeholder: String(f.placeholder || ''),
    })) : [];
  } catch { return []; }
}

/** The node's attributes as an editable form. */
export const formFromAttrs = attrs => ({
  title: attrs.title || '', intro: attrs.intro || '', button: attrs.button || '', success: attrs.success || '',
  fields: decodeFields(attrs.fields),
});

/** An edited form as the node's attributes: cleaned, empty fields dropped, options de-duplicated. */
export function attrsFromForm(form) {
  const fields = form.fields
    .map(f => ({
      label: clean(f.label, 120), type: f.type, required: Boolean(f.required),
      options: HAS_OPTIONS.includes(f.type) ? [...new Set(f.options.map(o => clean(o, 80)).filter(Boolean))].slice(0, MAX_OPTIONS) : [],
      placeholder: clean(f.placeholder, 120),
    }))
    .filter(f => f.label && (!HAS_OPTIONS.includes(f.type) || f.options.length))
    .slice(0, MAX_FIELDS)
    .map(f => Object.fromEntries(Object.entries(f).filter(([k, v]) => v !== '' && !(k === 'options' && !v.length) && !(k === 'required' && !v))));
  return {
    title: clean(form.title, 120), intro: clean(form.intro, 300), button: clean(form.button, 40), success: clean(form.success, 300),
    fields: encodeURIComponent(JSON.stringify(fields)),
  };
}

/** Problems that stop the form working on the site, shown in the builder. */
export function formProblems(form) {
  const out = [];
  const usable = form.fields.filter(f => f.label.trim() && (!HAS_OPTIONS.includes(f.type) || f.options.some(o => o.trim())));
  if (!usable.length) out.push('Add at least one field with a label.');
  if (!form.fields.some(f => f.type === 'email' || f.type === 'phone')) out.push('Add an Email or Phone field, or you will have no way to reply.');
  form.fields.forEach((f, i) => {
    if (!f.label.trim()) out.push(`Field ${i + 1} has no label, so it will be left out.`);
    else if (HAS_OPTIONS.includes(f.type) && !f.options.some(o => o.trim())) out.push(`“${f.label}” needs at least one option.`);
  });
  return out;
}

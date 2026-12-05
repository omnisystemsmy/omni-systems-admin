// The article editor (TipTap) for an item's "About" section. Loaded lazily from ItemSeo.jsx, so TipTap and the blog
// styles load only when an item editor opens.
import React from 'react';
import RichEditor from './blog/RichEditor';
import './blog/blog.css';

export default function ContentEditor({ value, onChange, folder, placeholder }) {
  return <div className="adm-content-editor">
    <RichEditor value={value} onChange={onChange} folder={folder} uploadRoot="items"
      placeholder={placeholder || 'Explain who it is for, what is inside and why it helps. Type “/” for headings, images, product cards, videos…'} />
  </div>;
}

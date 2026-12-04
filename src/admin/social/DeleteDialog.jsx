// Delete a post: from the admin, and for posts already live, optionally from the platforms that allow it.
import React, { useEffect, useRef, useState } from 'react';
import { Icon } from '../../ui/shared';
import { friendlyError, toast } from '../controls';
import { PLATFORMS, PlatformIcon } from './platforms';
import { REMOVABLE, deletePost } from './data';

export default function DeleteDialog({ post, onClose, onDeleted }) {
  const live = (post.targets || []).filter(t => t.status === 'published');
  const removable = live.filter(t => REMOVABLE.includes(t.platform));
  const manual = live.filter(t => !REMOVABLE.includes(t.platform));
  const [fromPlatforms, setFromPlatforms] = useState(removable.length > 0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState([]);
  const cancelRef = useRef(null);

  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = event => { if (event.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  async function confirm() {
    setBusy(true);
    try {
      const report = await deletePost(post, fromPlatforms);
      if (report.failed?.length) {
        setFailed(report.failed);
        toast(`Could not delete from ${report.failed.length} platform${report.failed.length === 1 ? '' : 's'}. The post was kept.`, 'error');
        setBusy(false);
        return;
      }
      toast(fromPlatforms && report.removed?.length ? `Deleted here and from ${report.removed.length} live post${report.removed.length === 1 ? '' : 's'}.` : 'Post deleted.');
      onDeleted();
    } catch (error) {
      toast(friendlyError(error), 'error');
      setBusy(false);
    }
  }

  return <div className="adm-dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div className="adm-dialog soc-delete" role="alertdialog" aria-modal="true" aria-labelledby="soc-delete-title">
      <h2 id="soc-delete-title">Delete this post?</h2>
      {!live.length
        ? <p>It is removed from the schedule and from the admin. Nothing has been posted yet.</p>
        : <>
          <p>It has already gone out to {live.length} account{live.length === 1 ? '' : 's'}.</p>
          {removable.length > 0 && <label className="soc-delete-opt">
            <input type="checkbox" checked={fromPlatforms} onChange={event => setFromPlatforms(event.target.checked)} disabled={busy} />
            <span><b>Also delete it from {[...new Set(removable.map(t => PLATFORMS[t.platform].label))].join(', ')}</b>
              <small>{fromPlatforms ? 'The live posts are removed, then the post is removed here.' : 'Only removed from the admin; the live posts stay.'}</small></span>
          </label>}
          {manual.length > 0 && <div className="soc-delete-manual">
            <small>{[...new Set(manual.map(t => PLATFORMS[t.platform].label))].join(', ')} {manual.length === 1 ? 'does' : 'do'} not let apps delete posts. Delete {manual.length === 1 ? 'it' : 'them'} there:</small>
            <ul>{manual.map(t => <li key={t.id}><PlatformIcon platform={t.platform} /> {PLATFORMS[t.platform].label}
              {t.external_url && <a href={t.external_url} target="_blank" rel="noopener noreferrer">Open <Icon name="external" /></a>}</li>)}</ul>
          </div>}
        </>}
      {failed.length > 0 && <ul className="soc-delete-failed">{failed.map(f => <li key={f.id}><PlatformIcon platform={f.platform} /> <span>{f.error}</span></li>)}</ul>}
      <div className="adm-dialog-actions">
        <button ref={cancelRef} className="button button-secondary" type="button" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="button adm-danger" type="button" onClick={confirm} disabled={busy}>{busy ? 'Deleting…' : failed.length ? 'Try again' : 'Delete'}</button>
      </div>
    </div>
  </div>;
}

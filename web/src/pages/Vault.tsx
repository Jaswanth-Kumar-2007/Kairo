import { useMemo, useState, type FormEvent } from 'react';
import type { VaultItem } from '@kairo/contracts';
import { useData } from '../data/store';
import { ValidationError } from '../data/actions';
import { ApiError, uploadVaultFile, vaultDownloadUrl, vaultMime, vaultRemoveFile } from '../lib/api';
import { reportError } from '../lib/errors';
import { Empty, Field, Modal, Skeleton } from '../ui/common';
import { Plus, Trash, Vault } from '../ui/Icons';

const parseTags = (s: string) => [...new Set(s.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 20).map((t) => t.slice(0, 40));
const fmtSize = (n: number) => (n < 1024 ? `${n} B` : n < 1_048_576 ? `${Math.round(n / 1024)} KB` : `${(n / 1_048_576).toFixed(1)} MB`);

export function VaultPage() {
  const { state } = useData();
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const [editing, setEditing] = useState<VaultItem | 'note' | 'file' | null>(null);

  const tags = useMemo(() => [...new Set(state.vault.flatMap((v) => v.tags))].sort(), [state.vault]);
  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return state.vault
      .filter((v) => (!tag || v.tags.includes(tag)) && (!needle || `${v.title} ${v.body} ${v.tags.join(' ')} ${v.file?.name ?? ''}`.toLowerCase().includes(needle)))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [state.vault, q, tag]);

  return (
    <>
      <div className="page-head">
        <div><h1>Vault</h1><div className="sub">Notes and files you want to keep: syllabi, slides, references.</div></div>
        <div className="row">
          <button className="btn" onClick={() => setEditing('note')}><Plus /> Note</button>
          <button className="btn primary" onClick={() => setEditing('file')}><Plus /> Upload file</button>
        </div>
      </div>
      <div className="row" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
        <input className="input grow" type="search" placeholder="Search the vault" aria-label="Search the vault" value={q} onChange={(e) => setQ(e.target.value)} />
        {tags.length > 0 && <select className="input" aria-label="Filter by tag" value={tag} onChange={(e) => setTag(e.target.value)} style={{ maxWidth: 180 }}>
          <option value="">All tags</option>{tags.map((t) => <option key={t} value={t}>{t}</option>)}</select>}
      </div>
      {!state.ready ? <Skeleton /> : state.vault.length === 0 ? (
        <Empty title="Your vault is empty" hint="Save a note or upload a PDF, image or text file (up to 12 MB each)." />
      ) : items.length === 0 ? <Empty title="Nothing matches" hint="Try a different search or tag." /> : (
        <div className="list">
          {items.map((v) => {
            const course = state.courses.find((c) => c.id === v.courseId);
            return (
              <div key={v.id} className="task" style={{ cursor: 'pointer' }} data-testid="vault-row" onClick={() => setEditing(v)}>
                <Vault />
                <div className="grow stack" style={{ gap: 2 }}>
                  <div className="title" style={{ fontWeight: 600 }}>{v.title}</div>
                  <div className="sub">
                    {v.kind === 'file' ? `${v.file!.name} · ${fmtSize(v.file!.sizeBytes)}` : (v.body.slice(0, 90) || 'Empty note')}
                    {course && ` · ${course.code || course.name}`}{v.tags.length > 0 && ` · ${v.tags.map((t) => `#${t}`).join(' ')}`}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {editing && <VaultEditor target={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function VaultEditor({ target, onClose }: { target: VaultItem | 'note' | 'file'; onClose: () => void }) {
  const { state, actions } = useData();
  const item = typeof target === 'string' ? null : target;
  const kind = item ? item.kind : target === 'file' ? 'file' : 'note';
  const [title, setTitle] = useState(item?.title ?? '');
  const [typedTitle, setTypedTitle] = useState(!!item); // once the user edits the title, picking another file no longer overwrites it
  const [body, setBody] = useState(item?.body ?? '');
  const [tags, setTags] = useState(item?.tags.join(', ') ?? '');
  const [courseId, setCourseId] = useState(item?.courseId ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    const common = { title: title.trim() || file?.name || '', tags: parseTags(tags), courseId: courseId || null };
    if (!common.title) return setError('Give it a title.');
    setBusy(true);
    try {
      if (kind === 'note') actions.saveVaultItem(item, { kind: 'note', ...common, body: body.slice(0, 20000), file: null });
      else if (item) actions.saveVaultItem(item, { kind: 'file', ...common, body: body.slice(0, 20000), file: item.file });
      else {
        if (!file) { setBusy(false); return setError('Choose a file first.'); }
        const meta = await uploadVaultFile(file);
        actions.saveVaultItem(null, { kind: 'file', ...common, body: body.slice(0, 20000), file: meta });
      }
      onClose();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof ValidationError ? err.message : 'Could not save.');
    } finally { setBusy(false); }
  }

  async function open() {
    setError('');
    try {
      const url = await vaultDownloadUrl(item!.file!.path);
      const a = document.createElement('a'); a.rel = 'noopener';
      if ('__TAURI_INTERNALS__' in window) {
        // Desktop webviews do not open new tabs, so download the bytes and save them.
        const blob = await (await fetch(url)).blob();
        a.href = URL.createObjectURL(blob); a.download = item!.file!.name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      } else {
        a.href = url; a.target = '_blank';
        document.body.appendChild(a); a.click(); a.remove();
      }
    } catch (err) { setError(err instanceof ApiError ? err.message : 'Could not open the file.'); }
  }

  function remove() {
    if (!item) return;
    actions.deleteVaultItem(item);
    // Free the storage too. If this fails the entry is already gone from the vault; the orphan only costs space.
    if (item.file) vaultRemoveFile(item.file.path).catch((e) => reportError('The entry was deleted, but its file could not be removed from storage', e));
    onClose();
  }

  const label = kind === 'note' ? (item ? 'Edit note' : 'New note') : (item ? 'File' : 'Upload file');
  return (
    <Modal title={label} onClose={onClose} footer={<>
      {item && <button type="button" className="btn danger" style={{ marginRight: 'auto' }} onClick={remove}><Trash /> Delete</button>}
      {item?.file && <button type="button" className="btn" onClick={open}>Open</button>}
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="submit" form="vault-form" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <form id="vault-form" className="modal-body" onSubmit={submit} noValidate>
        {kind === 'file' && !item && <Field label="File (PNG, JPEG, WebP, PDF, text or Markdown, up to 12 MB)"><input className="input" type="file" aria-label="File" accept="image/png,image/jpeg,image/webp,application/pdf,text/plain,text/markdown,.md,.txt"
          onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !typedTitle) setTitle(f.name.replace(/\.[^.]+$/, '')); if (f && !vaultMime(f)) setError('That file type is not supported.'); else setError(''); }} /></Field>}
        {item?.file && <div className="sub">{item.file.name} · {fmtSize(item.file.sizeBytes)}</div>}
        <Field label="Title"><input className="input" value={title} maxLength={200} onChange={(e) => { setTitle(e.target.value); setTypedTitle(true); }} aria-label="Title" /></Field>
        <Field label={kind === 'note' ? 'Note' : 'Description (optional)'}><textarea className="input" rows={kind === 'note' ? 10 : 3} value={body} maxLength={20000} onChange={(e) => setBody(e.target.value)} aria-label={kind === 'note' ? 'Note' : 'Description'} /></Field>
        <div className="grid2">
          <Field label="Tags (comma separated)"><input className="input" value={tags} onChange={(e) => setTags(e.target.value)} aria-label="Tags" placeholder="exam, physics" /></Field>
          <Field label="Course"><select className="input" value={courseId} onChange={(e) => setCourseId(e.target.value)} aria-label="Course">
            <option value="">None</option>{state.courses.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ''}{c.name}</option>)}</select></Field>
        </div>
        {error && <div className="err" role="alert">{error}</div>}
      </form>
    </Modal>
  );
}

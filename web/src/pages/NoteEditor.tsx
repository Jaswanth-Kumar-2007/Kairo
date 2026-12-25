import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useData } from '../data/store';
import { ValidationError } from '../data/actions';
import { Markdown } from '../lib/markdown';
import { Field, Spinner } from '../ui/common';
import { Trash } from '../ui/Icons';

const parseTags = (s: string) => [...new Set(s.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 20).map((t) => t.slice(0, 40));

/** A full-page note editor with a formatting toolbar. The note is stored as Markdown, so it reads the same on every app. */
export function NoteEditorPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { state, actions } = useData();
  const item = id && id !== 'new' ? state.vault.find((v) => v.id === id && v.kind === 'note') ?? null : null;
  const missing = !!id && id !== 'new' && state.ready && !item;
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tags, setTags] = useState('');
  const [courseId, setCourseId] = useState('');
  const [mode, setMode] = useState<'edit' | 'split' | 'preview'>('split');
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState('');
  const loadedFor = useRef<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const savedId = useRef<string | null>(item?.id ?? null);

  useEffect(() => {
    const key = item?.id ?? 'new';
    if (loadedFor.current === key || (id !== 'new' && !item)) return;
    loadedFor.current = key;
    setTitle(item?.title ?? ''); setBody(item?.body ?? ''); setTags(item?.tags.join(', ') ?? ''); setCourseId(item?.courseId ?? '');
  }, [item, id]);

  const dirty = useMemo(() => !item ? (title.trim() !== '' || body !== '') : (title !== item.title || body !== item.body || tags !== item.tags.join(', ') || courseId !== (item.courseId ?? '')), [item, title, body, tags, courseId]);

  function save(): boolean {
    setError('');
    if (!title.trim()) { setError('Give the note a title.'); return false; }
    setSaved('saving');
    try {
      const prev = savedId.current ? state.vault.find((v) => v.id === savedId.current) ?? null : null;
      const newId = actions.saveVaultItem(prev, { kind: 'note', title: title.trim().slice(0, 200), body: body.slice(0, 20000), tags: parseTags(tags), courseId: courseId || null, file: null, url: null });
      savedId.current = newId; setSaved('saved');
      if (id === 'new') nav(`/vault/${newId}`, { replace: true });
      return true;
    } catch (e) { setSaved('idle'); setError(e instanceof ValidationError ? e.message : 'Could not save the note.'); return false; }
  }
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); } };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  });
  useEffect(() => { if (saved === 'saved') { const t = setTimeout(() => setSaved('idle'), 2000); return () => clearTimeout(t); } }, [saved]);

  function edit(fn: (sel: string, before: string, after: string) => { text: string; from: number; to: number }) {
    const el = area.current; if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const r = fn(body.slice(s, e), body.slice(0, s), body.slice(e));
    setBody(r.text);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(r.from, r.to); });
  }
  const wrap = (a: string, b = a, ph = 'text') => edit((sel, pre, post) => { const t = sel || ph; return { text: pre + a + t + b + post, from: pre.length + a.length, to: pre.length + a.length + t.length }; });
  const linePrefix = (p: string | ((i: number) => string)) => edit((sel, pre, post) => {
    const start = pre.lastIndexOf('\n') + 1; const head = pre.slice(start);
    const block = (head + sel).split('\n').map((l, i) => (typeof p === 'function' ? p(i) : p) + l.replace(/^(#{1,3}\s|[-*]\s(\[[ x]\]\s)?|\d+[.)]\s|>\s?)/, '')).join('\n');
    return { text: pre.slice(0, start) + block + post, from: start, to: start + block.length };
  });
  function link() {
    const url = window.prompt('Link address (https://…)', 'https://');
    if (!url || !/^https?:\/\/\S+$/.test(url)) return;
    edit((sel, pre, post) => { const label = sel || 'link text'; const md = `[${label}](${url})`; return { text: pre + md + post, from: pre.length + 1, to: pre.length + 1 + label.length }; });
  }
  function remove() {
    const it = savedId.current ? state.vault.find((v) => v.id === savedId.current) : null;
    if (it && window.confirm('Delete this note?')) { actions.deleteVaultItem(it); nav('/vault'); }
  }
  function back() { if (dirty && !window.confirm('Leave without saving your changes?')) return; nav('/vault'); }

  if (missing) return <div className="empty"><b>Note not found</b><div className="sub">It may have been deleted on another device.</div><button className="btn" onClick={() => nav('/vault')}>Back to the vault</button></div>;
  if (id !== 'new' && !state.ready) return <div className="muted"><Spinner /> Loading…</div>;

  return (
    <div className="note-page" data-testid="note-page">
      <div className="note-bar">
        <button className="btn ghost sm" onClick={back}>← Vault</button>
        <span className="grow" />
        <span className="muted small" aria-live="polite">{saved === 'saving' ? 'Saving…' : saved === 'saved' ? 'Saved' : dirty ? 'Unsaved changes' : ''}</span>
        <div className="segmented" role="group" aria-label="View">
          {(['edit', 'split', 'preview'] as const).map((m) => <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>{m[0].toUpperCase() + m.slice(1)}</button>)}
        </div>
        {savedId.current && <button className="btn danger sm" onClick={remove} aria-label="Delete note"><Trash /></button>}
        <button className="btn primary" onClick={save} disabled={saved === 'saving'}>{saved === 'saving' ? <><Spinner /> Saving</> : 'Save'}</button>
      </div>
      <input className="note-title" placeholder="Title" aria-label="Title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} autoFocus={id === 'new'} />
      {mode !== 'preview' && (
        <div className="tools" role="toolbar" aria-label="Formatting">
          <button type="button" title="Bold (Ctrl+B)" aria-label="Bold" onClick={() => wrap('**')}><b>B</b></button>
          <button type="button" title="Italic" aria-label="Italic" onClick={() => wrap('*')}><i>I</i></button>
          <button type="button" title="Code" aria-label="Code" onClick={() => wrap('`', '`', 'code')}>{'</>'}</button>
          <span className="sep" />
          <button type="button" title="Heading" aria-label="Heading 1" onClick={() => linePrefix('# ')}>H1</button>
          <button type="button" title="Subheading" aria-label="Heading 2" onClick={() => linePrefix('## ')}>H2</button>
          <button type="button" title="Small heading" aria-label="Heading 3" onClick={() => linePrefix('### ')}>H3</button>
          <span className="sep" />
          <button type="button" title="Bulleted list" aria-label="Bulleted list" onClick={() => linePrefix('- ')}>• List</button>
          <button type="button" title="Numbered list" aria-label="Numbered list" onClick={() => linePrefix((i) => `${i + 1}. `)}>1. List</button>
          <button type="button" title="Checklist" aria-label="Checklist" onClick={() => linePrefix('- [ ] ')}>☐ To-do</button>
          <button type="button" title="Quote" aria-label="Quote" onClick={() => linePrefix('> ')}>❝</button>
          <span className="sep" />
          <button type="button" title="Link" aria-label="Insert link" onClick={link}>🔗 Link</button>
        </div>
      )}
      <div className={`note-split ${mode === 'split' ? '' : 'single'}`}>
        {mode !== 'preview' && <textarea ref={area} className="note-area" aria-label="Note" value={body} maxLength={20000} placeholder="Start writing. Use the toolbar for bold, headings, lists and links."
          onChange={(e) => setBody(e.target.value)} onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); wrap('**'); } }} />}
        {mode !== 'edit' && <div className="note-preview" aria-label="Preview">{body.trim() ? <Markdown source={body} /> : <span className="muted">Nothing to preview yet.</span>}</div>}
      </div>
      <div className="grid2">
        <Field label="Tags (comma separated)"><input className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="exam, physics" /></Field>
        <Field label="Course"><select className="input" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
          <option value="">None</option>{state.courses.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ''}{c.name}</option>)}</select></Field>
      </div>
      <div className="muted small">{body.length.toLocaleString()} / 20,000 characters</div>
      {error && <div className="err" role="alert">{error}</div>}
    </div>
  );
}

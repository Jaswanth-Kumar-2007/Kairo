import { StrictMode, useEffect, useMemo, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { classOccursOn, isOpen, questionLink, startOfDay, zonedParts, type Task } from '@kairo/contracts';
import { auth } from '@web/lib/firebase';
import { DataProvider, useData } from '@web/data/store';
import { fmtWhen, fromInputDateTime, greeting, longDate } from '@web/lib/format';
import { TaskEditor, TaskRow } from '@web/ui/TaskParts';
import { Empty, Field, PasswordInput, Skeleton, Spinner, Toasts } from '@web/ui/common';
import { Logo } from '@web/ui/Icons';
import { DateTimeInput } from '@web/ui/DateTime';
import { HomeKai } from '@web/companion/HomeKai';
import { FocusPanel, Reminders, useBackgroundSync } from './panels';
import { Captures } from './captures';
import { DsaPanel } from '@web/pages/Dsa';
import { Bookmarks } from './bookmarks';
import '@web/styles.css';
import './popup.css';

const WEB_URL = (import.meta.env.VITE_WEB_URL as string | undefined) ?? 'http://localhost:5173';
const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'Email or password is incorrect.',
  'auth/wrong-password': 'Email or password is incorrect.',
  'auth/user-not-found': 'No account with that email.',
  'auth/invalid-email': 'That email address does not look right.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'auth/too-many-requests': 'Too many attempts. Wait a moment and try again.',
};

function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setError(''); setBusy(true);
    try { await signInWithEmailAndPassword(auth, email.trim(), password); }
    catch (err) { const c = (err as { code?: string }).code ?? ''; setCode(c); setError(MESSAGES[c] ?? 'Something went wrong. Please try again.'); }
    finally { setBusy(false); }
  }
  return (
    <form className="pop-signin" onSubmit={submit} aria-label="Sign in">
      <div className="row" style={{ gap: 10 }}><Logo /><h1 style={{ margin: 0 }}>Kairo</h1></div>
      <p className="muted" style={{ margin: 0 }}>Sign in with your Kairo account. New here? Create an account in the app first.</p>
      <Field label="Email"><input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
      <Field label="Password"><PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
      {error && <div role="alert" className="field-error" data-code={code}>{error}</div>}
      <button className="btn primary" type="submit" disabled={busy}>{busy ? <><Spinner /> Signing in…</> : 'Sign in'}</button>
      <a className="btn ghost" href={WEB_URL} target="_blank" rel="noreferrer">Open Kairo on the web</a>
    </form>
  );
}

function Main() {
  const { state, actions, now } = useData();
  useBackgroundSync();
  const tz = state.prefs.timezone;
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [editing, setEditing] = useState<Task | null>(null);
  const today1 = startOfDay(now, tz) + 86400000;
  const name = state.prefs.displayName.split(' ')[0];

  const { todayTasks, pending } = useMemo(() => {
    const open = state.tasks.filter(isOpen);
    return {
      todayTasks: open.filter((t) => t.dueAt != null && t.dueAt < today1).sort((a, b) => a.dueAt! - b.dueAt!),
      pending: open.filter((t) => t.dueAt == null || t.dueAt >= today1).length,
    };
  }, [state.tasks, today1]);
  const reminders = state.reminders.filter((r) => {
    if ((r.state !== 'scheduled' && r.state !== 'snoozed') || r.fireAtUtc <= now) return false;
    if (r.source.type !== 'class') return true;
    const entry = state.entries.find((e) => e.id === r.source.id);
    return entry && classOccursOn(entry, r.fireAtUtc + (r.weekly?.leadMin ?? 0) * 60_000, r.tz, state.courses, state.semesters, state.events);
  })
    .sort((a, b) => a.fireAtUtc - b.fireAtUtc).slice(0, 3);

  function add(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    actions.createTask({ title: title.trim(), dueAt: fromInputDateTime(due, tz) });
    setTitle(''); setDue('');
  }

  return (
    <div className="pop">
      <div className="pop-top">
        <div><div className="kicker">{longDate(now, tz)}</div><h1>{greeting(now, tz)}{name ? `, ${name}` : ''}</h1></div>
        <div className="pop-links">
          <a className="btn ghost sm" href={WEB_URL} target="_blank" rel="noreferrer">Open app</a>
          <button className="btn ghost sm" onClick={() => signOut(auth)}>Sign out</button>
        </div>
      </div>

      <HomeKai hour={zonedParts(now, tz).hour} size={64} />

      <form className="quick-card" onSubmit={add} aria-label="Quick add task">
        <div className="quick">
          <input placeholder="Add a task…" aria-label="Quick task title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
          <button className="btn primary sm" type="submit" disabled={!title.trim()}>Add</button>
        </div>
        <label className="quick-due"><span className="muted small">Due (optional)</span>
          <DateTimeInput compact label="Quick task deadline" value={due} onChange={setDue} /></label>
      </form>

      {!state.ready ? <div className="section"><Skeleton rows={4} /></div> : (
        <>
          <Captures />
          <Bookmarks />
          <DsaPanel compact trackerUrl={new URL('/dsa', WEB_URL).href} getCurrentPage={async () => {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            const link = tab?.url ? questionLink(tab.url) : null;
            return link ? { url: link.href, title: tab?.title ?? '' } : null;
          }} />
          <Reminders />
          <FocusPanel />
          <div className="section">
            <div className="section-head"><h2>Today</h2><span className="muted">{todayTasks.length} to do</span></div>
            {todayTasks.length === 0 ? <Empty title="Nothing due today" hint="Add a task above." />
              : <div className="list">{todayTasks.map((t) => <TaskRow key={t.id} task={t} onEdit={setEditing} />)}</div>}
          </div>
          {reminders.length > 0 && (
            <div className="section">
              <div className="section-head"><h2>Next reminders</h2></div>
              {reminders.map((r) => <div key={r.id} className="row" style={{ justifyContent: 'space-between', padding: '4px 0' }}><span>{r.title}</span><span className="muted">{fmtWhen(r.fireAtUtc, tz, now)}</span></div>)}
            </div>
          )}
          <p className="muted" style={{ marginTop: 18 }}>{pending} more pending task{pending === 1 ? '' : 's'} in the app.</p>
        </>
      )}
      {editing && <TaskEditor task={editing} onClose={() => setEditing(null)} />}
      <Toasts />
    </div>
  );
}

function Popup() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  if (user === undefined) return <div style={{ padding: 20 }}><Skeleton rows={3} /></div>;
  if (!user) return <SignIn />;
  return <DataProvider key={user.uid} user={user}><Main /></DataProvider>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><Popup /></StrictMode>);

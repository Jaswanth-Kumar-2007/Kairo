import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { AiMeta, AssistantAction, AssistantMode } from '@kairo/contracts';
import { useData } from '../data/store';
import { ApiError, askAssistant } from '../lib/api';
import { buildAssistantContext } from '../lib/assistantContext';
import { fmtWhen, fromInputDateTime } from '../lib/format';
import { Sparkle } from '../ui/Icons';
import { connectGmail, fetchRecentMail, gmailSupported, mailToText, markSeen } from '../lib/gmail';
import { dictationSupported, startDictation, type Dictation } from '../lib/dictation';

interface Msg { id: number; role: 'user' | 'model'; text: string; actions?: AssistantAction[]; warnings?: string[]; ai?: AiMeta; done?: Record<number, 'done' | 'dismissed'>; error?: boolean; auto?: boolean }
const CHIPS: { label: string; mode: AssistantMode; text: string }[] = [
  { label: 'Plan my day', mode: 'plan', text: 'Plan my day' },
  { label: 'What is due this week?', mode: 'chat', text: 'What is due this week?' },
  { label: 'What is overdue?', mode: 'chat', text: 'What is overdue?' },
];

const AUTO_KEY = 'kairo.assistant.auto';
const getAuto = () => { try { return localStorage.getItem(AUTO_KEY) === '1'; } catch { return false; } };

export function AssistantPage() {
  const { state, actions, now } = useData();
  const tz = state.prefs.timezone;
  const [mode, setMode] = useState<'chat' | 'capture'>('chat');
  const [text, setText] = useState('');
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(getAuto);
  const seq = useRef(0);
  const rec = useRef<Dictation | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  useEffect(() => () => rec.current?.stop(), []);
  function mic() {
    if (listening) { rec.current?.stop(); return; }
    const base = text.trim(); setVoiceNote('');
    setListening(true);
    rec.current = startDictation((t) => setText((base ? base + ' ' : '') + t), (note) => { setListening(false); if (note) setVoiceNote(note); });
  }
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'end' }); }, [msgs, busy]);

  async function send(m: AssistantMode, message: string) {
    if (busy) return;
    const history = msgs.filter((x) => !x.error).map((x) => ({ role: x.role, text: x.text })).slice(-10);
    setMsgs((p) => [...p, { id: ++seq.current, role: 'user', text: message }]);
    setBusy(true);
    try {
      const r = await askAssistant({ mode: m, message, history, context: buildAssistantContext(state, now, message) });
      // "Apply without asking" is opt-in and per app. It runs the same validated writes as Confirm, and never deletes anything.
      const done: Record<number, 'done' | 'dismissed'> = {}; const warnings = [...r.warnings];
      if (auto) r.actions.forEach((a, i) => { const err = run(a); done[i] = err ? 'dismissed' : 'done'; if (err) warnings.push(err); });
      setMsgs((p) => [...p, { id: ++seq.current, role: 'model', text: r.reply, actions: r.actions, warnings, ai: r.ai, done, auto: auto && r.actions.length > 0 }]);
    } catch (e) {
      setMsgs((p) => [...p, { id: ++seq.current, role: 'model', error: true, text: e instanceof ApiError ? e.message : 'Something went wrong. Try again.' }]);
    } finally { setBusy(false); }
  }
  /** Reads recent Gmail previews (after the user signs in with Google) and asks the assistant for real to-dos. Always needs Confirm. */
  async function checkGmail() {
    if (busy) return;
    setBusy(true); setVoiceNote('');
    try {
      const code = await connectGmail();
      const mail = await fetchRecentMail(code);
      if (mail.length === 0) { setMsgs((p) => [...p, { id: ++seq.current, role: 'model', text: 'No new mail in your primary inbox from the last 7 days that I have not already looked at.' }]); return; }
      const { text: body, used } = mailToText(mail);
      setMsgs((p) => [...p, { id: ++seq.current, role: 'user', text: `Check my Gmail (${used.length} recent email${used.length === 1 ? '' : 's'})` }]);
      const r = await askAssistant({ mode: 'email', message: body, history: [], context: buildAssistantContext(state, now, '') });
      markSeen(used.map((m) => m.id));
      const only = r.actions.filter((a) => a.type === 'create_task');   // from email, only new tasks, and always confirmed
      setMsgs((p) => [...p, { id: ++seq.current, role: 'model', text: r.reply, actions: only, warnings: r.warnings, ai: r.ai, done: {} }]);
    } catch (e) {
      setMsgs((p) => [...p, { id: ++seq.current, role: 'model', error: true, text: e instanceof ApiError || e instanceof Error ? e.message : 'Something went wrong. Try again.' }]);
    } finally { setBusy(false); }
  }
  const gmail = gmailSupported();
  function submit(e: FormEvent) {
    e.preventDefault();
    const t = text.trim(); if (!t) return;
    setText(''); void send(mode, t);
  }

  /** Runs one confirmed action against the user's own data through the normal, validated write path. */
  function run(a: AssistantAction): string | null {
    try {
      if (a.type === 'create_task') {
        actions.createTask({ title: a.title, description: a.notes, priority: a.priority, dueAt: a.dueLocal ? fromInputDateTime(a.dueLocal, tz) : null });
      } else if (a.type === 'create_note') {
        actions.saveVaultItem(null, { kind: 'note', title: a.title, body: a.body, tags: ['assistant'], courseId: null, file: null, url: null });
      } else {
        const t = state.tasks.find((x) => x.id === a.taskId);
        if (!t) return 'That task no longer exists.';
        if (a.type === 'complete_task') actions.complete(t); else actions.updateTask(t, { dueAt: fromInputDateTime(a.dueLocal, tz) });
      }
      return null;
    } catch (e) { return e instanceof Error ? e.message : 'Could not apply that.'; }
  }
  function confirm(msgId: number, i: number) {
    const m = msgs.find((x) => x.id === msgId); const a = m?.actions?.[i]; if (!m || !a || m.done?.[i]) return;
    const err = run(a);
    setMsgs((p) => p.map((x) => (x.id === msgId ? { ...x, done: { ...x.done, [i]: err ? 'dismissed' : 'done' }, warnings: err ? [...(x.warnings ?? []), err] : x.warnings } : x)));
  }
  const describe = (a: AssistantAction) =>
    a.type === 'create_task' ? `Add task “${a.title}”${a.dueLocal ? ` · ${fmtWhen(fromInputDateTime(a.dueLocal, tz) ?? 0, tz, now)}` : ''} · ${a.priority}`
    : a.type === 'complete_task' ? `Mark “${a.title}” done`
    : a.type === 'reschedule_task' ? `Move “${a.title}” to ${fmtWhen(fromInputDateTime(a.dueLocal, tz) ?? 0, tz, now)}`
    : `Save note “${a.title}” to the vault`;

  return (
    <>
      <div className="page-head"><div><h1>Assistant</h1><div className="sub">Ask about your schedule, or type something to remember. {auto ? 'Changes are applied right away (you can switch that off below).' : 'Changes only happen when you confirm.'}</div></div></div>
      <div className="assistant" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="stack" role="log" aria-live="polite" aria-label="Conversation" style={{ gap: 10, minHeight: 200 }}>
          {msgs.length === 0 && (
            <div className="empty"><b><Sparkle /> How can I help?</b>
              <div>Try “what do I have tomorrow?”, or switch to Quick add and type “email Prof Rao Friday 4pm”.</div>
              <div className="row" style={{ marginTop: 14, justifyContent: 'center', flexWrap: 'wrap' }}>
                {CHIPS.map((c) => <button key={c.label} className="btn sm" disabled={busy} onClick={() => void send(c.mode, c.text)}>{c.label}</button>)}
              </div>
            </div>
          )}
          {msgs.map((m) => (
            <div key={m.id} className={m.role === 'user' ? 'bubble me' : 'bubble'} data-testid={m.role === 'user' ? 'msg-user' : 'msg-assistant'}
              style={{ alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '85%', padding: '10px 14px', borderRadius: 14, whiteSpace: 'pre-wrap',
                background: m.role === 'user' ? 'var(--accent)' : 'var(--surface, #f3f1ec)', color: m.role === 'user' ? '#fff' : 'inherit', border: m.error ? '1px solid var(--danger, #c2372e)' : undefined }}>
              {m.text}
              {m.actions && m.actions.length > 0 && (
                <div className="stack" style={{ gap: 6, marginTop: 10 }}>
                  {m.actions.map((a, i) => (
                    <div key={i} className="row" style={{ gap: 8, alignItems: 'center', background: 'var(--bg, #fff)', color: 'var(--text, #111)', padding: '6px 8px', borderRadius: 10 }} data-testid="proposal">
                      <span className="grow" style={{ fontSize: 13 }}>{describe(a)}</span>
                      {m.done?.[i] === 'done' ? <span aria-label="Applied">Done ✓</span> : m.done?.[i] === 'dismissed' ? <span>Skipped</span> : <>
                        <button className="btn sm primary" onClick={() => confirm(m.id, i)}>Confirm</button>
                        <button className="btn sm" onClick={() => setMsgs((p) => p.map((x) => (x.id === m.id ? { ...x, done: { ...x.done, [i]: 'dismissed' } } : x)))}>Skip</button></>}
                    </div>))}
                </div>)}
              {m.auto && <div className="sub" data-testid="auto-applied" style={{ marginTop: 6 }}>Applied automatically (you turned on “Let the assistant make changes without asking”).</div>}
              {m.ai?.fellBack && <div className="sub" data-testid="ai-fallback" style={{ marginTop: 6 }}>Your own AI did not work ({m.ai.reason ?? 'it failed'}), so Kairo’s shared AI answered. Check Settings → AI provider.</div>}
              {m.warnings && m.warnings.length > 0 && <div className="sub" style={{ marginTop: 6 }}>{m.warnings.join(' ')}</div>}
            </div>))}
          {busy && <div className="bubble" role="status" style={{ alignSelf: 'flex-start', padding: '10px 14px' }}>Thinking…</div>}
          <div ref={end} />
        </div>
        <form onSubmit={submit} className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <div className="segmented" role="group" aria-label="Mode">
            <button type="button" aria-pressed={mode === 'chat'} onClick={() => setMode('chat')}>Ask</button>
            <button type="button" aria-pressed={mode === 'capture'} onClick={() => setMode('capture')}>Quick add</button>
          </div>
          <input className="input grow" aria-label="Message" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} disabled={busy}
            placeholder={mode === 'chat' ? 'Ask about your tasks and schedule' : 'e.g. submit lab report Friday 5pm, call mom Sunday evening'} />
          {gmail.ok && <button type="button" className="btn" disabled={busy} onClick={() => void checkGmail()}>Find to-dos in my Gmail</button>}
          {dictationSupported() && <button type="button" className="btn" aria-pressed={listening} aria-label={listening ? 'Stop listening' : 'Speak'} disabled={busy} onClick={mic}>{listening ? 'Stop' : 'Speak'}</button>}
          <button className="btn primary" type="submit" disabled={busy || !text.trim()}>Send</button>
        </form>
        {voiceNote && <div role="status" className="sub" data-testid="voice-note">{voiceNote}</div>}
        <label className="row small" style={{ gap: 8 }}>
          <input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); try { localStorage.setItem(AUTO_KEY, e.target.checked ? '1' : '0'); } catch { /* ignore */ } }} aria-label="Let the assistant make changes without asking" />
          Let the assistant make changes without asking (add, finish and move tasks, save notes; it can never delete anything)
        </label>
        {gmail.ok ? <div className="sub">Gmail: press “Find to-dos in my Gmail” to sign in with Google (read-only). Kairo’s server reads only sender, subject and a short preview of recent primary mail, passes them to the AI, stores nothing, and every to-do needs your Confirm.</div> : <div className="sub" data-testid="gmail-note">Gmail: {gmail.why}</div>}
        <div className="sub">Your open tasks, this week’s classes, upcoming events, goals and any notes that match your question are sent to the AI provider you chose in Settings (Kairo’s shared Gemini if you chose none) to answer. Kairo’s server stores nothing.</div>
      </div>
    </>
  );
}

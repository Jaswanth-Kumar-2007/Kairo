import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_FOCUS_PLAN, isOpen, remainingMs, type FinishedFocus, type FocusRun } from '@kairo/contracts';
import { useData } from '@web/data/store';
import { sendTestNotification, type TestResult } from '@web/lib/testNotify';
import {
  clampFocusMin, evaluate, FOCUS_MAX, FOCUS_MIN, get, HOST_RE, K, loadAlertState, loadFocus, saveAlertState, set, startExtFocus, stopExtFocus, SUGGESTED_SITES,
  type NudgeConfig, type Snapshot,
} from './shared';

const send = (type: string) => chrome.runtime.sendMessage({ type }).catch(() => {});

/** Keeps the background worker's copy of your schedule current while the popup is open, and saves focus blocks it finished while we were closed. */
export function useBackgroundSync() {
  const { state, actions, uid } = useData();
  useEffect(() => {
    if (!state.ready) return;
    const snap: Snapshot = {
      uid, at: Date.now(), tz: state.prefs.timezone, snoozeMin: state.prefs.snoozeMinutes, quiet: state.prefs.quietHours,
      notificationsEnabled: state.prefs.notificationsEnabled,
      tasks: state.tasks.filter(isOpen), events: state.events, entries: state.entries, semesters: state.semesters,
      courses: state.courses.map((c) => ({ id: c.id, semesterId: c.semesterId, deletedAt: c.deletedAt, label: `${c.code ? c.code + ' ' : ''}${c.name}` })),
    };
    set(K.snapshot, snap).then(() => send('kairo-tick'));
  }, [state.ready, state.tasks, state.events, state.entries, state.courses, state.semesters, state.prefs, uid]);
  useEffect(() => {
    (async () => {
      const pending = await get<FinishedFocus[]>(K.pending, []);
      if (!pending.length) return;
      await chrome.storage.local.remove(K.pending);
      for (const f of pending) actions.saveFocusSession(f, 'web');   // idempotent: id comes from the start time
    })();
  }, [actions, state.ready]);
}

export function Reminders() {
  const { state, actions } = useData();
  const [clock, setClock] = useState(Date.now());
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setClock(Date.now()), 15_000); const l = () => setTick((n) => n + 1); chrome.storage.onChanged.addListener(l); return () => { clearInterval(t); chrome.storage.onChanged.removeListener(l); }; }, []);
  const [shown, setShown] = useState<ReturnType<typeof evaluate>['shown']>([]);
  useEffect(() => {
    (async () => {
      const snap = await get<Snapshot | null>(K.snapshot, null);
      setShown(evaluate(snap, await loadAlertState(), Date.now()).shown);
    })();
  }, [clock, tick, state.tasks]);

  const mark = async (key: string, kind: 'dismissed' | 'snoozed') => {
    const st = await loadAlertState(); const now = Date.now();
    if (kind === 'dismissed') st.dismissed[key] = now; else st.snoozed[key] = now + state.prefs.snoozeMinutes * 60_000;
    st.notified[key] = st.notified[key] ?? now;
    await saveAlertState(st, now); await send('kairo-tick');
  };
  if (!shown.length) return null;
  return (
    <div className="section" aria-label="Reminders needing attention">
      <div className="section-head"><h2>Needs attention</h2><span className="muted">{shown.length}</span></div>
      {shown.map((a) => (
        <div key={a.key} className={`alert-card ${a.overdue ? 'overdue' : ''}`} role="alert">
          <div style={{ minWidth: 0 }}><b className="alert-title">{a.title}</b><div className="muted small">{a.body}</div></div>
          <div className="alert-actions">
            {a.kind === 'task' && <button className="btn primary sm" onClick={() => { const t = state.tasks.find((x) => x.id === a.refId); if (t) actions.complete(t); mark(a.key, 'dismissed'); }}>Done</button>}
            <button className="btn sm" onClick={() => mark(a.key, 'snoozed')}>Snooze</button>
            <button className="btn ghost sm" onClick={() => mark(a.key, 'dismissed')}>Dismiss</button>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Sends one notification from the extension so you can see that reminders and focus alerts will reach you (the system may still mute the browser). */
function TestNote() {
  const [res, setRes] = useState<TestResult | null>(null);
  return (
    <div style={{ marginTop: 10 }}>
      <button className="btn sm" onClick={async () => setRes(await sendTestNotification())}>Send test notification</button>
      {res && <div role="status" className={res.ok ? 'muted small' : 'err'} style={{ marginTop: 4 }}>{res.message}</div>}
    </div>
  );
}

export function FocusPanel() {
  const { state, actions } = useData();
  const [run, setRun] = useState<FocusRun | null>(null);
  const [now, setNow] = useState(Date.now());
  const [taskId, setTaskId] = useState('');
  const [sites, setSites] = useState<string[]>([]);
  const [granted, setGranted] = useState<Record<string, boolean>>({});
  const [custom, setCustom] = useState('');
  const [msg, setMsg] = useState('');
  const [mins, setMins] = useState(String(DEFAULT_FOCUS_PLAN.focusMin));
  const [usageOn, setUsageOn] = useState(false);
  useEffect(() => { void get<boolean>(K.usageOn, false).then(setUsageOn); void get<number>('kairo.focus.mins', DEFAULT_FOCUS_PLAN.focusMin).then((m) => setMins(String(m))); }, []);

  const reload = useCallback(async () => {
    setRun(await loadFocus());
    const cfg = await get<NudgeConfig>(K.nudge, { sites: [] });
    setSites(cfg.sites);
    const g: Record<string, boolean> = {};
    for (const s of cfg.sites) g[s] = await chrome.permissions.contains({ origins: [`*://*.${s}/*`] });
    setGranted(g);
  }, []);
  useEffect(() => { reload(); const l = () => { reload(); }; chrome.storage.onChanged.addListener(l); return () => chrome.storage.onChanged.removeListener(l); }, [reload]);
  useEffect(() => { if (!run) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [run]);

  const start = async () => { const m = clampFocusMin(mins); setMins(String(m)); await set('kairo.focus.mins', m); await startExtFocus(state.tasks.find((t) => t.id === taskId)?.title ?? '', m); await send('kairo-tick'); };
  const toggleUsage = async (on: boolean) => { setUsageOn(on); await set(K.usageOn, on); if (on) await send('kairo-usage-sync'); };
  const stop = async () => { const f = await stopExtFocus(); if (f) actions.saveFocusSession(f, 'web'); await chrome.storage.local.remove(K.pending); await send('kairo-tick'); };

  // Permission prompts must come straight from a click, so each site has its own "Allow" button.
  const allow = async (s: string) => {
    const ok = await chrome.permissions.request({ origins: [`*://*.${s}/*`] });
    setMsg(ok ? '' : 'The browser did not grant access to that site.');
    await send('kairo-nudges'); reload();
  };
  const saveSites = async (next: string[]) => { await set(K.nudge, { sites: next }); await send('kairo-nudges'); reload(); };
  const addSite = async () => {
    const h = custom.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
    if (!HOST_RE.test(h)) { setMsg('Enter a site like youtube.com'); return; }
    setMsg(''); setCustom(''); if (!sites.includes(h)) await saveSites([...sites, h]);
  };

  const left = run ? Math.ceil(remainingMs(run, now) / 1000) : 0;
  return (
    <div className="section">
      <div className="section-head"><h2>Focus</h2>{run && <b className="focus-left" data-testid="ext-focus-time">{String(Math.floor(left / 60)).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}</b>}</div>
      {run ? (
        <div className="row"><span className="muted" style={{ flex: 1 }}>{run.phase === 'focus' ? (run.label || 'Focusing') : 'Break'}</span><button className="btn sm" onClick={stop}>Stop</button></div>
      ) : (
        <div className="row">
          <select className="input" aria-label="Focus task" value={taskId} onChange={(e) => setTaskId(e.target.value)} style={{ flex: 1, minWidth: 0 }}>
            <option value="">No task</option>{state.tasks.filter(isOpen).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
          <label className="muted small" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <input className="input" type="number" inputMode="numeric" min={FOCUS_MIN} max={FOCUS_MAX} aria-label="Focus minutes" value={mins} onChange={(e) => setMins(e.target.value)} style={{ width: 56 }} />min
          </label>
          <button className="btn primary sm" onClick={start}>Start focus</button>
        </div>
      )}
      <details style={{ marginTop: 10 }}>
        <summary>Focus nudges on distracting sites</summary>
        <p className="muted small">While a focus session runs, a small card on these sites reminds you of your goal. Kairo does not read pages or history, and asks the browser for each site first.</p>
        <div className="chips">
          {SUGGESTED_SITES.filter((s) => !sites.includes(s)).map((s) => <button key={s} className="chip" onClick={() => saveSites([...sites, s])}>+ {s}</button>)}
        </div>
        {sites.map((s) => (
          <div key={s} className="row" style={{ padding: '4px 0' }}>
            <span style={{ flex: 1 }}>{s}</span>
            {granted[s] ? <span className="muted small">on</span> : <button className="btn sm" onClick={() => allow(s)}>Allow</button>}
            <button className="btn ghost sm" aria-label={`Remove ${s}`} onClick={() => saveSites(sites.filter((x) => x !== s))}>Remove</button>
          </div>
        ))}
        <div className="row" style={{ marginTop: 6 }}>
          <input className="input" placeholder="another-site.com" aria-label="Add a site" value={custom} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addSite(); }} />
          <button className="btn sm" onClick={addSite}>Add</button>
        </div>
        {msg && <div className="err" role="alert">{msg}</div>}
        <label className="row" style={{ marginTop: 10, gap: 8, alignItems: 'flex-start' }}>
          <input type="checkbox" checked={usageOn} onChange={(e) => void toggleUsage(e.target.checked)} aria-label="Sync time on these sites" style={{ marginTop: 3 }} />
          <span className="small">Count my time on the sites above and show it with my other devices in Kairo.<br /><span className="muted">Only the site name and seconds are saved, never pages, titles or history. Off by default.</span></span>
        </label>
      </details>
      <TestNote />
    </div>
  );
}

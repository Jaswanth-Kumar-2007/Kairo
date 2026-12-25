import { useEffect, useMemo, useState } from 'react';
import { dayKey, fmtDuration, isOpen, progress, remainingMs, summarizeFocus, summarizeUsage } from '@kairo/contracts';
import { useData } from '../data/store';
import { focusStore, useFocusPlan, useFocusRun } from '../data/focusStore';
import { fmtClock, useFocusTicker, useSecondClock } from '../data/useFocusTicker';
import { focusSource } from '../lib/platform';
import { Field, Empty } from '../ui/common';
import { isDesktop } from '../lib/platform';
import { getUsageShare, setUsageShare, useUsage } from '../data/usage';
import { activityClear, activityRecent, getTrack } from '../companion/bridge';

const PRESETS = [
  { name: 'Pomodoro', focusMin: 25, breakMin: 5 },
  { name: 'Deep work', focusMin: 50, breakMin: 10 },
  { name: 'Quick', focusMin: 15, breakMin: 3 },
];

function fmtDur(s: number) { if (s < 60) return `${s} s`; const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; }

/** Desktop only, and only when the user switched the log on in Settings. */
function ActivityCard() {
  const [rows, setRows] = useState<Array<[string, Array<[string, number]>]>>([]);
  const [on] = useState(getTrack());
  const load = () => activityRecent(7).then(setRows);
  useEffect(() => { void load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, []);
  const total = new Map<string, number>(); let today: Array<[string, number]> = [];
  rows.forEach(([, list], i) => { list.forEach(([n, s]) => total.set(n, (total.get(n) ?? 0) + s)); if (i === rows.length - 1) today = list; });
  const week = [...total.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const max = Math.max(1, ...today.map((r) => r[1]));
  return (
    <div className="card">
      <div className="kicker" style={{ marginBottom: 6 }}>Programs on this computer</div>
      {!on ? <div className="muted small">Off. Turn it on in Settings → Desktop companion. Only program names and time are kept, on this computer.</div>
        : today.length === 0 ? <div className="muted small">Nothing logged yet today.</div> : (
          <>
            {today.slice(0, 6).map(([n, s]) => (
              <div key={n} className="usage"><span className="usage-n">{n}</span><span className="usage-bar"><i style={{ width: `${Math.round((s / max) * 100)}%` }} /></span><span className="muted small">{fmtDur(s)}</span></div>
            ))}
            {week.length > 0 && <div className="muted small" style={{ marginTop: 8 }}>7 days: {week.map(([n, s]) => `${n} ${fmtDur(s)}`).join(' · ')}</div>}
          </>)}
      {on && <button className="btn ghost sm" style={{ marginTop: 10 }} onClick={async () => { await activityClear(); await load(); }}>Delete this log</button>}
    </div>
  );
}

/** Today's time from every device that shares (phone, browser extension, computer), on one list. */
function UsageCard({ uid, tz }: { uid: string; tz: string }) {
  const all = useUsage(uid);
  const [share, setShare] = useState(getUsageShare());
  const today = dayKey(Date.now(), tz);
  const sum = useMemo(() => summarizeUsage(all.filter((d) => d.day === today)), [all, today]);
  return (
    <div className="card" data-testid="usage-card">
      <div className="kicker" style={{ marginBottom: 6 }}>Your time today, all devices</div>
      {sum.devices.length === 0 ? <div className="muted small">Nothing shared yet. Turn on sharing in the Android app (Screen time), the browser extension (Focus nudges) or here on the computer.</div> : (
        <>
          {sum.items.slice(0, 8).map((i) => (
            <div key={i.name} className="usage"><span className="usage-n">{i.name}</span><span className="usage-bar"><i style={{ width: `${Math.round((i.seconds / sum.items[0]!.seconds) * 100)}%` }} /></span><span className="muted small">{fmtDuration(i.seconds)}</span></div>
          ))}
          <div className="muted small" style={{ marginTop: 8 }}>{sum.devices.map((d) => `${d.name}: ${fmtDuration(d.seconds)}`).join(' · ')}</div>
        </>)}
      {isDesktop() && (
        <label className="row" style={{ marginTop: 10, gap: 8, alignItems: 'flex-start' }}>
          <input type="checkbox" checked={share} aria-label="Share this computer's program time" onChange={(e) => { setUsageShare(e.target.checked); setShare(e.target.checked); }} />
          <span className="small">Share this computer's program time with my other apps<br /><span className="muted">Needs the program log in Settings. Only program names and seconds are saved to your account.</span></span>
        </label>)}
    </div>
  );
}

export function FocusPage() {
  const { state, actions, now: slowNow, uid } = useData();
  const run = useFocusRun();
  const fast = useSecondClock(run !== null);
  const now = run ? fast : slowNow;
  const plan = useFocusPlan();
  const [taskId, setTaskId] = useState('');
  const [courseId, setCourseId] = useState('');
  useFocusTicker();

  const tz = state.prefs.timezone;
  const summary = useMemo(() => summarizeFocus(state.focusSessions, now, tz, dayKey), [state.focusSessions, now, tz]);
  const history = useMemo(() => [...state.focusSessions].sort((a, b) => b.startedAt - a.startedAt).slice(0, 15), [state.focusSessions]);
  const openTasks = state.tasks.filter(isOpen);
  const titleOf = (id: string | null) => state.tasks.find((t) => t.id === id)?.title ?? state.courses.find((c) => c.id === id)?.name ?? '';

  function start() {
    const t = state.tasks.find((x) => x.id === taskId);
    focusStore.start({ taskId: t?.id ?? null, courseId: courseId || t?.courseId || null, label: t?.title ?? '' });
  }
  function stop() { const f = focusStore.stop(); if (f) actions.saveFocusSession(f, focusSource()); }
  const maxDay = Math.max(30, ...summary.days.map((d) => d.min));

  return (
    <>
      <div className="page-head"><h1>Focus</h1></div>
      <div className="cols">
        <div className="stack" style={{ gap: 20 }}>
          {run ? (
            <div className="card focus-run" aria-live="off">
              <div className="kicker">{run.phase === 'focus' ? `Focus · round ${run.round}` : 'Break'}</div>
              <div className="ring-wrap">
                <svg className="ring" viewBox="0 0 220 220" aria-hidden>
                  <circle cx="110" cy="110" r="98" className="ring-bg" />
                  <circle cx="110" cy="110" r="98" className={`ring-fg ${run.phase}`} strokeDasharray={2 * Math.PI * 98} strokeDashoffset={2 * Math.PI * 98 * (1 - progress(run, now))} transform="rotate(-90 110 110)" />
                </svg>
                <div className="ring-mid"><div className="focus-time" data-testid="focus-time">{fmtClock(remainingMs(run, now))}</div><div className="muted small">{run.phase === 'focus' ? 'stay with it' : 'rest your eyes'}</div></div>
              </div>
              {run.label && <div className="muted" style={{ marginTop: 8 }}>{run.label}</div>}
              <div className="row" style={{ marginTop: 16 }}>
                <button className="btn" onClick={stop}>{run.phase === 'focus' ? 'Stop' : 'End'}</button>
                {run.phase === 'break' && <button className="btn" onClick={() => focusStore.skipBreak()}>Skip break</button>}
              </div>
            </div>
          ) : (
            <div className="card stack">
              <div className="kicker">Start a session</div>
              <div className="chips" role="group" aria-label="Presets">
                {PRESETS.map((p) => (
                  <button key={p.name} className="chip" aria-pressed={plan.focusMin === p.focusMin && plan.breakMin === p.breakMin}
                    onClick={() => focusStore.setPlan({ focusMin: p.focusMin, breakMin: p.breakMin })}>{p.name} {p.focusMin}/{p.breakMin}</button>
                ))}
              </div>
              <div className="grid2">
                <Field label="Focus (min)"><input type="number" min={1} max={480} value={plan.focusMin} onChange={(e) => focusStore.setPlan({ focusMin: Number(e.target.value) })} /></Field>
                <Field label="Break (min)"><input type="number" min={0} max={120} value={plan.breakMin} onChange={(e) => focusStore.setPlan({ breakMin: Number(e.target.value) })} /></Field>
              </div>
              <Field label="Task (optional)">
                <select value={taskId} onChange={(e) => setTaskId(e.target.value)}>
                  <option value="">No task</option>
                  {openTasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </select>
              </Field>
              <Field label="Course (optional)">
                <select value={courseId} onChange={(e) => setCourseId(e.target.value)}>
                  <option value="">No course</option>
                  {state.courses.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} ` : ''}{c.name}</option>)}
                </select>
              </Field>
              <button className="btn primary" data-testid="focus-start" onClick={start}>Start focus</button>
            </div>
          )}
        </div>
        <div className="stack" style={{ gap: 20 }}>
          <div className="card">
            <div className="kicker" style={{ marginBottom: 10 }}>Summary</div>
            <div className="stats">
              <div className="stat"><b>{summary.todayMin} min</b><span className="muted">Today</span></div>
              <div className="stat"><b>{summary.weekMin} min</b><span className="muted">7 days</span></div>
              <div className="stat"><b>{summary.finishedPct}%</b><span className="muted">Finished</span></div>
            </div>
            <div className="focus-bars" role="img" aria-label={`Focus minutes per day over the last 7 days: ${summary.days.map((d) => d.min).join(', ')}`}>
              {summary.days.map((d) => <div key={d.day} className="fb"><i style={{ height: `${Math.round((d.min / maxDay) * 100)}%` }} /><span>{new Date(d.day + "T12:00:00").toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2)}</span></div>)}
            </div>
          </div>
          <UsageCard uid={uid} tz={tz} />
          {isDesktop() && <ActivityCard />}
          <div className="card">
            <div className="kicker" style={{ marginBottom: 6 }}>History</div>
            {history.length === 0 ? <Empty title="No sessions yet" hint="Finished focus blocks appear here." /> : history.map((s) => (
              <div className="hist" key={s.id}>
                <div style={{ flex: 1 }}>
                  <b>{Math.round((s.endedAt - s.startedAt) / 60000)} min</b> · {s.completed ? 'finished' : 'stopped early'} · {s.source}
                  {(s.label || titleOf(s.taskId) || titleOf(s.courseId)) && <div className="muted">{s.label || titleOf(s.taskId) || titleOf(s.courseId)}</div>}
                </div>
                <span className="faint">{new Date(s.startedAt).toLocaleString(undefined, { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

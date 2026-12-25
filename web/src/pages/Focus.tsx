import { useMemo, useState } from 'react';
import { dayKey, isOpen, progress, remainingMs, summarizeFocus } from '@kairo/contracts';
import { useData } from '../data/store';
import { focusStore, useFocusPlan, useFocusRun } from '../data/focusStore';
import { fmtClock, useFocusTicker, useSecondClock } from '../data/useFocusTicker';
import { focusSource } from '../lib/platform';
import { Field, Empty } from '../ui/common';

const PRESETS = [
  { name: 'Pomodoro', focusMin: 25, breakMin: 5 },
  { name: 'Deep work', focusMin: 50, breakMin: 10 },
  { name: 'Quick', focusMin: 15, breakMin: 3 },
];

export function FocusPage() {
  const { state, actions, now: slowNow } = useData();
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
        <div className="stack">
          {run ? (
            <div className="panel focus-run" aria-live="off">
              <div className="kicker">{run.phase === 'focus' ? `Focus · round ${run.round}` : 'Break'}</div>
              <div className="focus-time" data-testid="focus-time">{fmtClock(remainingMs(run, now))}</div>
              <div className="bar" aria-hidden><i style={{ width: `${Math.round(progress(run, now) * 100)}%` }} /></div>
              {run.label && <div className="muted" style={{ marginTop: 8 }}>{run.label}</div>}
              <div className="row" style={{ marginTop: 16 }}>
                <button className="btn" onClick={stop}>{run.phase === 'focus' ? 'Stop' : 'End'}</button>
                {run.phase === 'break' && <button className="btn" onClick={() => focusStore.skipBreak()}>Skip break</button>}
              </div>
            </div>
          ) : (
            <div className="panel stack">
              <div className="kicker">Start a session</div>
              <div className="chips" role="group" aria-label="Presets">
                {PRESETS.map((p) => (
                  <button key={p.name} className="chip" aria-pressed={plan.focusMin === p.focusMin && plan.breakMin === p.breakMin}
                    onClick={() => focusStore.setPlan({ focusMin: p.focusMin, breakMin: p.breakMin })}>{p.name} {p.focusMin}/{p.breakMin}</button>
                ))}
              </div>
              <div className="row">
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
        <div className="stack">
          <div className="panel">
            <div className="kicker">Summary</div>
            <div className="stats">
              <div className="stat"><b>{summary.todayMin} min</b><span className="muted">Today</span></div>
              <div className="stat"><b>{summary.weekMin} min</b><span className="muted">7 days</span></div>
              <div className="stat"><b>{summary.finishedPct}%</b><span className="muted">Finished</span></div>
            </div>
            <div className="focus-bars" role="img" aria-label={`Focus minutes per day over the last 7 days: ${summary.days.map((d) => d.min).join(', ')}`}>
              {summary.days.map((d) => <div key={d.day} className="fb"><i style={{ height: `${Math.round((d.min / maxDay) * 100)}%` }} /><span>{d.day.slice(8)}</span></div>)}
            </div>
          </div>
          <div className="panel">
            <div className="kicker">History</div>
            {history.length === 0 ? <Empty title="No sessions yet" hint="Finished focus blocks appear here." /> : history.map((s) => (
              <div className="item" key={s.id}>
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

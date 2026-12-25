import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { classesInSession, isOpen, minutesSinceMidnight, startOfDay, taskStats, zonedParts, type Task } from '@kairo/contracts';
import { useData } from '../data/store';
import { fmtWhen, fromInputDateTime, greeting, longDate, minToHHMM, relTime } from '../lib/format';
import { TaskEditor, TaskRow } from '../ui/TaskParts';
import { Empty, ProgressBar, Skeleton } from '../ui/common';
import { Plus } from '../ui/Icons';

const PRIO: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

export function Dashboard() {
  const { state, actions, now } = useData();
  const tz = state.prefs.timezone;
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [editing, setEditing] = useState<Task | null | { draft: Partial<Task> }>(null);

  const today0 = startOfDay(now, tz);
  const today1 = today0 + 86400000;
  const name = state.prefs.displayName.split(' ')[0];

  const { todayTasks, pending, stats } = useMemo(() => {
    const open = state.tasks.filter(isOpen);
    const todayTasks = open.filter((t) => t.dueAt != null && t.dueAt < today1).sort((a, b) => a.dueAt! - b.dueAt!);
    const pending = open.filter((t) => t.dueAt == null || t.dueAt >= today1)
      .sort((a, b) => PRIO[a.priority] - PRIO[b.priority] || (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity));
    return { todayTasks, pending, stats: taskStats(state.tasks, now, today0) };
  }, [state.tasks, now, today0, today1]);

  const p = zonedParts(now, tz);
  const nowMin = minutesSinceMidnight(now, tz);
  const classes = classesInSession(state.entries, state.courses, state.semesters, now, tz).filter((e) => e.weekday === p.isoWeekday && e.kind !== 'break').sort((a, b) => a.startMin - b.startMin);
  const events = state.events.filter((e) => e.startAt >= now && e.startAt < now + 14 * 86400000).sort((a, b) => a.startAt - b.startAt).slice(0, 5);
  const reminders = state.reminders.filter((r) => (r.state === 'scheduled' || r.state === 'snoozed') && r.fireAtUtc > now)
    .sort((a, b) => a.fireAtUtc - b.fireAtUtc).slice(0, 5);
  const courseOf = (id: string | null) => state.courses.find((c) => c.id === id);

  function quickAdd(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    actions.createTask({ title: title.trim(), dueAt: fromInputDateTime(due, tz) });
    setTitle(''); setDue('');
  }

  return (
    <>
      <div className="page-head">
        <div><div className="kicker">{longDate(now, tz)}</div><h1 style={{ marginTop: 4 }}>{greeting(now, tz)}{name ? `, ${name}` : ''}</h1></div>
      </div>

      <form className="quick" onSubmit={quickAdd} aria-label="Quick add task">
        <Plus style={{ color: 'var(--text-3)' }} />
        <input placeholder="Add a task…  press Enter" aria-label="Quick task title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
        <input type="datetime-local" className="input" style={{ width: 'auto', minHeight: 32, padding: '3px 8px' }} aria-label="Quick task deadline" value={due} onChange={(e) => setDue(e.target.value)} />
        <button type="button" className="btn ghost sm" onClick={() => title.trim() && setEditing({ draft: { title: title.trim(), dueAt: fromInputDateTime(due, tz) } })}>More</button>
        <button className="btn primary sm" type="submit" disabled={!title.trim()}>Add</button>
      </form>

      {!state.ready ? <div className="section"><Skeleton rows={5} /></div> : (
        <div className="cols section">
          <div>
            <div className="section-head" style={{ marginTop: 0 }}><h2>Today</h2><span className="small muted">{todayTasks.length} to do · {stats.completedToday} done</span></div>
            {todayTasks.length === 0
              ? <Empty title={stats.completedToday ? 'All clear for today' : 'Nothing due today'} hint={stats.completedToday ? 'Nice work. Anything else can wait.' : 'Add a task above or pick something from pending.'} />
              : <div className="list">{todayTasks.map((t) => <TaskRow key={t.id} task={t} onEdit={setEditing} />)}</div>}

            <div className="section-head section"><h2>Pending</h2><Link className="small muted" to="/tasks">See all {state.tasks.filter(isOpen).length}</Link></div>
            {pending.length === 0 ? <div className="muted small">No other pending tasks.</div>
              : <div className="list">{pending.slice(0, 6).map((t) => <TaskRow key={t.id} task={t} onEdit={setEditing} />)}</div>}
          </div>

          <div data-testid="up-next">
            <div className="section-head" style={{ marginTop: 0 }}><h2>Up next</h2><Link className="small muted" to="/planner">Planner</Link></div>
            {classes.length === 0 && events.length === 0 && reminders.length === 0
              ? <div className="muted small" style={{ padding: '6px 0 14px' }}>No classes, events or reminders coming up. Add your timetable in <Link to="/planner">Planner</Link>.</div> : null}
            {classes.map((c) => {
              const isNow = nowMin >= c.startMin && nowMin < c.endMin;
              const past = nowMin >= c.endMin;
              const course = courseOf(c.courseId);
              return (
                <div className="item" key={c.id} style={{ opacity: past ? .45 : 1 }}>
                  <span className="bar-c" style={{ background: course?.color ?? 'var(--accent)' }} />
                  <div className="when">{minToHHMM(c.startMin)}<br /><span className="faint">{minToHHMM(c.endMin)}</span></div>
                  <div className="grow"><div style={{ fontWeight: 560 }}>{course ? `${course.code} ${course.name}`.trim() : c.title}</div>
                    <div className="meta"><span>{c.kind}</span>{c.room && <span>{c.room}</span>}{isNow && <span className="now-tag">Now</span>}</div></div>
                </div>
              );
            })}
            {events.map((e) => (
              <div className="item" key={e.id}>
                <span className="bar-c" style={{ background: 'var(--p-high)' }} />
                <div className="when">{fmtWhen(e.startAt, tz, now).replace(/ \d.*$/, '')}</div>
                <div className="grow"><div style={{ fontWeight: 560 }}>{e.title}</div><div className="meta"><span>{e.kind}</span><span>{fmtWhen(e.startAt, tz, now)}</span></div></div>
              </div>
            ))}
            {reminders.length > 0 && <div className="kicker" style={{ margin: '14px 0 2px' }}>Reminders</div>}
            {reminders.map((r) => (
              <div className="item" key={r.id} style={{ padding: '6px 0' }}>
                <div className="when" style={{ width: 'auto', minWidth: 90 }}>{fmtWhen(r.fireAtUtc, tz, now)}</div>
                <div className="grow small"><b style={{ fontWeight: 560 }}>{r.title}</b> <span className="muted">· {r.body}</span></div>
              </div>
            ))}

            <div className="section-head section"><h2>Progress</h2></div>
            <div className="stats">
              <div className="stat"><b>{stats.open}</b><span className="small muted">open</span></div>
              <div className="stat"><b>{stats.completed}</b><span className="small muted">completed</span></div>
              <div className="stat"><b style={{ color: stats.overdue ? 'var(--danger)' : undefined }}>{stats.overdue}</b><span className="small muted">overdue</span></div>
            </div>
            <div style={{ marginTop: 10 }}><div className="row small muted" style={{ justifyContent: 'space-between', marginBottom: 6 }}><span>Completion</span><span>{stats.completionRate}%</span></div><ProgressBar value={stats.completionRate} /></div>

            <div className="section-head section"><h2>Recent activity</h2></div>
            {state.activity.length === 0 ? <div className="muted small">Activity from your tasks and courses will show up here.</div>
              : state.activity.slice(0, 6).map((a) => <div key={a.id} className="row small" style={{ padding: '5px 0' }}><span className="grow">{a.label}</span><span className="faint">{relTime(a.at, now)}</span></div>)}
          </div>
        </div>
      )}
      {editing && <TaskEditor task={'draft' in (editing as object) ? null : (editing as Task)} initial={'draft' in (editing as object) ? (editing as { draft: Partial<Task> }).draft : undefined}
        onClose={() => { setEditing(null); setTitle(''); setDue(''); }} />}
    </>
  );
}

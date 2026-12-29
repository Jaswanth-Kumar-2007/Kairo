import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { TASK_STATUSES, TASK_CATEGORIES, PRIORITIES, startOfDay, type Task } from '@kairo/contracts';
import { useData } from '../data/store';
import { CATEGORY_LABEL, PRIORITY_LABEL, STATUS_LABEL, TaskEditor, TaskRow } from '../ui/TaskParts';
import { Empty, Skeleton } from '../ui/common';
import { fmtWhen } from '../lib/format';
import { Plus } from '../ui/Icons';

type View = 'open' | 'all' | 'completed';
const PRIO_ORDER: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

export function TasksPage() {
  const { state, actions, now } = useData();
  const [params, setParams] = useSearchParams();
  const table = params.get('view') === 'table';
  const tz = state.prefs.timezone;
  const [view, setView] = useState<View>('open');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [prio, setPrio] = useState('');
  const [sort, setSort] = useState<'due' | 'priority' | 'created'>('due');
  const [editing, setEditing] = useState<Task | null | 'new'>(null);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let list = state.tasks.filter((t) => t.status !== 'cancelled' || view === 'all');
    if (view === 'open') list = list.filter((t) => t.status === 'not_started' || t.status === 'in_progress' || t.status === 'deferred');
    if (view === 'completed') list = list.filter((t) => t.status === 'completed');
    if (cat) list = list.filter((t) => t.categoryId === cat);
    if (prio) list = list.filter((t) => t.priority === prio);
    if (needle) list = list.filter((t) => `${t.title} ${t.description} ${t.tags.join(' ')}`.toLowerCase().includes(needle));
    const byDue = (a: Task, b: Task) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity) || PRIO_ORDER[a.priority] - PRIO_ORDER[b.priority];
    return [...list].sort(sort === 'due' ? byDue : sort === 'priority' ? (a, b) => PRIO_ORDER[a.priority] - PRIO_ORDER[b.priority] || byDue(a, b) : (a, b) => b.createdAt - a.createdAt);
  }, [state.tasks, view, q, cat, prio, sort]);

  const groups = useMemo(() => {
    if (sort !== 'due' || view === 'completed') return [{ key: '', title: '', tasks: filtered, danger: false }];
    const today = startOfDay(now, tz);
    const tomorrow = today + 86400000 * 1;
    const week = today + 86400000 * 7;
    const g = { overdue: [] as Task[], today: [] as Task[], tomorrow: [] as Task[], week: [] as Task[], later: [] as Task[], none: [] as Task[], done: [] as Task[] };
    for (const t of filtered) {
      if (t.status === 'completed') g.done.push(t);
      else if (t.dueAt == null) g.none.push(t);
      else if (t.dueAt < today) g.overdue.push(t);
      else if (t.dueAt < tomorrow) g.today.push(t);
      else if (t.dueAt < tomorrow + 86400000) g.tomorrow.push(t);
      else if (t.dueAt < week) g.week.push(t);
      else g.later.push(t);
    }
    return [
      { key: 'o', title: 'Overdue', tasks: g.overdue, danger: true }, { key: 't', title: 'Today', tasks: g.today, danger: false },
      { key: 'm', title: 'Tomorrow', tasks: g.tomorrow, danger: false }, { key: 'w', title: 'This week', tasks: g.week, danger: false },
      { key: 'l', title: 'Later', tasks: g.later, danger: false }, { key: 'n', title: 'No date', tasks: g.none, danger: false },
      { key: 'd', title: 'Completed', tasks: g.done, danger: false },
    ].filter((x) => x.tasks.length);
  }, [filtered, sort, view, now, tz]);

  return (
    <>
      <div className="page-head">
        <div><h1>Tasks</h1><div className="sub">{state.tasks.filter((t) => t.status === 'not_started' || t.status === 'in_progress').length} open</div></div>
        <div className="row">
          <Link className="btn" to="/dsa">DSA tracker</Link>
          <button className="btn" aria-pressed={table} onClick={() => setParams(table ? {} : { view: 'table' })}>{table ? 'List view' : 'Table view'}</button>
          <button className="btn primary" onClick={() => setEditing('new')}><Plus /> New task</button>
        </div>
      </div>
      <div className="stack" style={{ marginBottom: 6 }}>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <input className="input" style={{ maxWidth: 280 }} placeholder="Search tasks" aria-label="Search tasks" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="segmented" role="group" aria-label="Status filter">
            {(['open', 'all', 'completed'] as View[]).map((v) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{v[0].toUpperCase() + v.slice(1)}</button>)}
          </div>
          <select className="input" style={{ width: 'auto' }} aria-label="Category filter" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">All categories</option>{TASK_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select>
          <select className="input" style={{ width: 'auto' }} aria-label="Priority filter" value={prio} onChange={(e) => setPrio(e.target.value)}>
            <option value="">Any priority</option>{PRIORITIES.map((c) => <option key={c} value={c}>{PRIORITY_LABEL[c]}</option>)}</select>
          <select className="input" style={{ width: 'auto' }} aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as never)}>
            <option value="due">Sort: deadline</option><option value="priority">Sort: priority</option><option value="created">Sort: newest</option></select>
        </div>
      </div>
      {!state.ready ? <Skeleton rows={6} /> : filtered.length === 0 ? (
        state.tasks.length === 0
          ? <Empty title="No tasks yet" hint="Capture the first thing you need to do." action={<button className="btn primary" onClick={() => setEditing('new')}><Plus /> New task</button>} />
          : <Empty title="Nothing matches" hint="Try a different search or clear the filters." action={<button className="btn" onClick={() => { setQ(''); setCat(''); setPrio(''); setView('all'); }}>Clear filters</button>} />
      ) : table ? (
        <div style={{ overflowX: 'auto' }}>
          <table className="task-table">
            <thead><tr><th scope="col">Task</th><th scope="col">Status</th><th scope="col">Deadline</th><th scope="col">Priority</th></tr></thead>
            <tbody>{filtered.map((task) => <tr key={task.id}>
              <td><button className="btn ghost" onClick={() => setEditing(task)}>{task.title}</button></td>
              <td><select className="input" aria-label={`Status for ${task.title}`} value={task.status} onChange={(event) => actions.setStatus(task, event.target.value as Task['status'])}>
                {TASK_STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABEL[status]}</option>)}
              </select></td>
              <td>{task.dueAt == null ? '—' : fmtWhen(task.dueAt, tz, now)}</td>
              <td>{PRIORITY_LABEL[task.priority]}</td>
            </tr>)}</tbody>
          </table>
        </div>
      ) : groups.map((g) => (
        <section key={g.key}>
          {g.title && <div className={`group-title ${g.danger ? 'danger' : ''}`}>{g.title} · {g.tasks.length}</div>}
          <div className="list">{g.tasks.map((t) => <TaskRow key={t.id} task={t} onEdit={setEditing} />)}</div>
        </section>
      ))}
      {editing && <TaskEditor task={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

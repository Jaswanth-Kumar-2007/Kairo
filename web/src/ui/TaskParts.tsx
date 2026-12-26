import { useState, type FormEvent } from 'react';
import { TASK_CATEGORIES, PRIORITIES, TASK_STATUSES, dailyOffsets, type Recurrence, type Task } from '@kairo/contracts';
import { useData } from '../data/store';
import { ValidationError } from '../data/actions';
import { fmtWhen, fromInputDateTime, toInputDateTime, WEEKDAYS } from '../lib/format';
import { Bell, Check, Repeat, Trash } from './Icons';
import { Field, Modal } from './common';
import { DateTimeInput, TimeInput } from './DateTime';

export const CATEGORY_LABEL: Record<string, string> = {
  academics: 'Academics', career: 'Career', learning: 'Technical learning', personal: 'Personal goals', projects: 'Projects',
  opensource: 'Open source', clubs: 'Clubs & activities', general: 'General',
};
export const PRIORITY_LABEL: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' };
export const STATUS_LABEL: Record<string, string> = {
  not_started: 'Not started', in_progress: 'In progress', completed: 'Completed', deferred: 'Deferred', cancelled: 'Cancelled',
};
const REMINDER_PRESETS: [number, string][] = [[0, 'At due time'], [10, '10 min before'], [60, '1 hour before'], [1440, '1 day before']];

export function TaskRow({ task, onEdit }: { task: Task; onEdit: (t: Task) => void }) {
  const { state, actions, now } = useData();
  const tz = state.prefs.timezone;
  const done = task.status === 'completed';
  const overdue = !done && task.dueAt != null && task.dueAt < now;
  const course = state.courses.find((c) => c.id === task.courseId);
  const goal = state.goals.find((g) => g.id === task.goalId);
  return (
    <div className={`task ${done ? 'done' : ''}`} onClick={() => onEdit(task)} data-testid="task-row">
      <button className={`check ${done ? 'done' : ''}`} aria-label={done ? `Reopen ${task.title}` : `Complete ${task.title}`}
        onClick={(e) => { e.stopPropagation(); done ? actions.reopen(task) : actions.complete(task); }}>
        {done && <Check />}
      </button>
      <div className="grow">
        <div className="title">{task.title}</div>
        <div className="meta">
          {task.dueAt != null && <span className={overdue ? 'overdue' : ''}>{overdue ? 'Overdue · ' : ''}{fmtWhen(task.dueAt, tz, now)}</span>}
          {task.recurrence && <span className="row" style={{ gap: 4 }}><Repeat /> {task.recurrence.freq}</span>}
          {task.reminderOffsetsMin.length > 0 && !done && task.dueAt != null && <span className="row" style={{ gap: 4 }}><Bell /> {task.reminderOffsetsMin.length}</span>}
          <span>{CATEGORY_LABEL[task.categoryId]}</span>
          {course && <span>{course.code || course.name}</span>}
          {goal && <span>↗ {goal.title}</span>}
          {task.status === 'in_progress' && <span>In progress</span>}
          {task.status === 'deferred' && <span>Deferred</span>}
        </div>
      </div>
      <span className={`pdot p-${task.priority}`} title={`${PRIORITY_LABEL[task.priority]} priority`} aria-label={`${PRIORITY_LABEL[task.priority]} priority`} />
    </div>
  );
}

export function TaskEditor({ task, initial, onClose }: { task: Task | null; initial?: Partial<Task>; onClose: () => void }) {
  const { state, actions } = useData();
  const tz = state.prefs.timezone;
  const src = task ?? (initial as Partial<Task> | undefined) ?? {};
  const [title, setTitle] = useState(src.title ?? '');
  const [description, setDescription] = useState(src.description ?? '');
  const [categoryId, setCategoryId] = useState(src.categoryId ?? 'general');
  const [priority, setPriority] = useState(src.priority ?? 'medium');
  const [status, setStatus] = useState(src.status ?? 'not_started');
  const [startAt, setStartAt] = useState(toInputDateTime(src.startAt ?? null, tz));
  const [dueAt, setDueAt] = useState(toInputDateTime(src.dueAt ?? null, tz));
  const [estimate, setEstimate] = useState(src.estimateMin != null ? String(src.estimateMin) : '');
  const [tags, setTags] = useState((src.tags ?? []).join(', '));
  const [courseId, setCourseId] = useState(src.courseId ?? '');
  const [goalId, setGoalId] = useState(src.goalId ?? '');
  const [freq, setFreq] = useState<Recurrence['freq'] | ''>(src.recurrence?.freq ?? '');
  const [interval, setIntervalN] = useState(String(src.recurrence?.interval ?? 1));
  const [weekdays, setWeekdays] = useState<number[]>(src.recurrence?.byWeekday ?? []);
  const [offsets, setOffsets] = useState<number[]>(src.reminderOffsetsMin ?? (src.dueAt ? state.prefs.defaultReminderOffsetsMin : state.prefs.defaultReminderOffsetsMin));
  const [dailyAt, setDailyAt] = useState('09:00');
  const [dailyMsg, setDailyMsg] = useState('');
  const [error, setError] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    const due = fromInputDateTime(dueAt, tz);
    const start = fromInputDateTime(startAt, tz);
    if (!title.trim()) return setError('Give the task a title.');
    if (start != null && due != null && start > due) return setError('Start must be before the deadline.');
    if (freq && due == null) return setError('A repeating task needs a deadline.');
    const est = estimate.trim() === '' ? null : Number(estimate);
    if (est != null && (!Number.isFinite(est) || est < 0 || est > 100000)) return setError('Estimate must be a number of minutes.');
    const iv = Number(interval);
    if (freq && (!Number.isInteger(iv) || iv < 1 || iv > 52)) return setError('Repeat interval must be between 1 and 52.');
    const patch = {
      title: title.trim(), description: description.trim(), categoryId, priority, status, startAt: start, dueAt: due,
      estimateMin: est, tags: tags.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 20),
      courseId: courseId || null, goalId: goalId || null,
      recurrence: freq ? { freq, interval: iv, ...(freq === 'weekly' && weekdays.length ? { byWeekday: [...weekdays].sort() } : {}) } : null,
      reminderOffsetsMin: due != null ? offsets : [],
    } as const;
    try {
      if (task) {
        if (patch.status !== task.status && (patch.status === 'completed' || task.status === 'completed')) {
          const { status: _s, ...rest } = patch; void _s;
          actions.updateTask(task, rest);
          actions.setStatus({ ...task, ...rest }, patch.status);
        } else actions.updateTask(task, patch);
      } else actions.createTask({ ...patch, status: patch.status === 'completed' ? 'not_started' : patch.status });
      onClose();
    } catch (err) { setError(err instanceof ValidationError ? err.message : 'Could not save the task.'); }
  }

  return (
    <Modal title={task ? 'Edit task' : 'New task'} onClose={onClose} footer={
      <>
        {task && <button type="button" className="btn danger" style={{ marginRight: 'auto' }} onClick={() => { actions.deleteTask(task); onClose(); }}><Trash /> Delete</button>}
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" form="task-form" className="btn primary">{task ? 'Save' : 'Create task'}</button>
      </>}>
      <form id="task-form" onSubmit={submit} className="modal-body" noValidate>
        <Field label="Title"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} aria-label="Title" /></Field>
        <Field label="Description"><textarea className="input" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={5000} /></Field>
        <div className="grid3">
          <Field label="Category"><select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value as never)}>
            {TASK_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></Field>
          <Field label="Priority"><select className="input" value={priority} onChange={(e) => setPriority(e.target.value as never)}>
            {PRIORITIES.map((c) => <option key={c} value={c}>{PRIORITY_LABEL[c]}</option>)}</select></Field>
          <Field label="Status"><select className="input" value={status} onChange={(e) => setStatus(e.target.value as never)}>
            {TASK_STATUSES.map((c) => <option key={c} value={c}>{STATUS_LABEL[c]}</option>)}</select></Field>
        </div>
        <div className="grid2">
          <Field label="Start"><DateTimeInput value={startAt} onChange={setStartAt} label="Start" /></Field>
          <Field label="Deadline"><DateTimeInput value={dueAt} onChange={setDueAt} label="Deadline" /></Field>
        </div>
        <div className="grid2">
          <Field label="Course"><select className="input" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
            <option value="">None</option>{state.courses.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ''}{c.name}</option>)}</select></Field>
          <Field label="Goal"><select className="input" value={goalId} onChange={(e) => setGoalId(e.target.value)}>
            <option value="">None</option>{state.goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</select></Field>
        </div>
        <div className="grid2">
          <Field label="Estimate (minutes)"><input className="input" inputMode="numeric" value={estimate} onChange={(e) => setEstimate(e.target.value)} /></Field>
          <Field label="Tags (comma separated)"><input className="input" value={tags} onChange={(e) => setTags(e.target.value)} /></Field>
        </div>
        <div className="field"><span className="label">Repeat</span>
          <div className="grid3">
            <select className="input" value={freq} onChange={(e) => setFreq(e.target.value as never)} aria-label="Repeat">
              <option value="">Does not repeat</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select>
            {freq && <input className="input" inputMode="numeric" value={interval} onChange={(e) => setIntervalN(e.target.value)} aria-label="Every N" />}
          </div>
          {freq === 'weekly' && <div className="chips" style={{ marginTop: 6 }}>{WEEKDAYS.map((d, i) => (
            <button type="button" key={d} className="chip" aria-pressed={weekdays.includes(i + 1)}
              onClick={() => setWeekdays((w) => w.includes(i + 1) ? w.filter((x) => x !== i + 1) : [...w, i + 1])}>{d}</button>))}</div>}
        </div>
        <div className="field"><span className="label">Reminders (need a deadline)</span>
          <div className="chips">{REMINDER_PRESETS.map(([m, label]) => (
            <button type="button" key={m} className="chip" aria-pressed={offsets.includes(m)}
              onClick={() => setOffsets((o) => o.includes(m) ? o.filter((x) => x !== m) : [...o, m].slice(0, 5))}>{label}</button>))}</div>
          <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }} data-testid="daily-reminder">
            <span className="faint">Every day at</span>
            <TimeInput label="Daily reminder" value={dailyAt} onChange={setDailyAt} style={{ width: 110 }} />
            <button type="button" className="btn" onClick={() => {
              const due = fromInputDateTime(dueAt, tz);
              const [h, m] = dailyAt.split(':').map(Number);
              if (due == null) { setDailyMsg('Set a deadline first.'); return; }
              if (!Number.isFinite(h) || !Number.isFinite(m)) { setDailyMsg('Type a time such as 09:00 or 7:30 pm.'); return; }
              const o = dailyOffsets(due, h * 60 + m, tz, Date.now());
              if (!o.length) { setDailyMsg('No day left before the deadline at that time.'); return; }
              setOffsets(o); setDailyMsg(`${o.length} daily reminder${o.length === 1 ? '' : 's'} set (the next ${o.length} day${o.length === 1 ? '' : 's'}, up to 5; save again later to add more).`);
            }}>Remind me daily until due</button>
          </div>
          {dailyMsg && <div className="faint" role="status">{dailyMsg}</div>}
        </div>
        {error && <div className="err" role="alert">{error}</div>}
      </form>
    </Modal>
  );
}

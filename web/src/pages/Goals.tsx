import { useState, type FormEvent } from 'react';
import { GOAL_CATEGORIES, GOAL_STATUSES, goalPace, goalProgress, type Goal } from '@kairo/contracts';
import { useData } from '../data/store';
import { ValidationError } from '../data/actions';
import { fmtDay, fromInputDate, toInputDate } from '../lib/format';
import { Empty, Field, Modal, ProgressBar, Skeleton } from '../ui/common';
import { Plus, Trash } from '../ui/Icons';
import { TaskEditor } from '../ui/TaskParts';
import type { Task } from '@kairo/contracts';

const CAT: Record<string, string> = {
  academics: 'Academics', career: 'Career', learning: 'Technical learning', aiml: 'AI / ML', opensource: 'Open source',
  projects: 'Projects', personal: 'Personal development', lifestyle: 'Lifestyle',
};
const PACE: Record<string, string> = { achieved: 'Done', dropped: 'Dropped', paused: 'Paused', no_tasks: 'Needs tasks', no_target: 'No target date', ahead: 'Ahead', on_track: 'On track', behind: 'Behind', overdue: 'Past target' };
const STATUS: Record<string, string> = { active: 'Active', paused: 'Paused', achieved: 'Achieved', dropped: 'Dropped' };

export function GoalsPage() {
  const { state, now } = useData();
  const [editing, setEditing] = useState<Goal | null | 'new'>(null);
  const [taskFor, setTaskFor] = useState<Partial<Task> | null>(null);
  const [editTask, setEditTask] = useState<Task | null>(null);
  const tz = state.prefs.timezone;
  return (
    <>
      <div className="page-head">
        <div><h1>Goals</h1><div className="sub">Long-term direction, tracked through the tasks you link to it.</div></div>
        <button className="btn primary" onClick={() => setEditing('new')}><Plus /> New goal</button>
      </div>
      {!state.ready ? <Skeleton /> : state.goals.length === 0 ? (
        <Empty title="No goals yet" hint="Set something worth working towards, then link tasks to it." action={<button className="btn primary" onClick={() => setEditing('new')}><Plus /> New goal</button>} />
      ) : (
        <div className="list">
          {[...state.goals].sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1) || (a.targetDate ?? Infinity) - (b.targetDate ?? Infinity)).map((g) => {
            const linked = state.tasks.filter((t) => t.goalId === g.id);
            const pct = goalProgress(g, state.tasks);
            const pace = goalPace(g, state.tasks, now);
            const overdue = g.targetDate != null && g.targetDate < now && g.status === 'active';
            return (
              <div key={g.id} className="task" style={{ alignItems: 'flex-start', cursor: 'default' }} data-testid="goal-row">
                <div className="grow stack" style={{ gap: 8 }}>
                  <div className="row"><div className="title grow" style={{ fontWeight: 600, fontSize: 15 }}>{g.title}</div>
                    <button className="btn sm" onClick={() => setEditing(g)}>Edit</button>
                    <button className="btn sm" onClick={() => setTaskFor({ goalId: g.id, categoryId: 'projects' })}>Add task</button></div>
                  {g.description && <div className="muted small">{g.description}</div>}
                  <div className="meta"><span>{CAT[g.category]}</span><span>{STATUS[g.status]}</span>
                    {g.targetDate != null && <span className={overdue ? 'overdue' : ''}>{overdue ? 'Past target · ' : 'Target '}{fmtDay(g.targetDate, tz)}</span>}
                    <span>{linked.filter((t) => t.status === 'completed').length}/{linked.length} tasks done</span></div>
                  <div className="row"><div className="grow"><ProgressBar value={pct} /></div><b style={{ width: 40, textAlign: 'right' }}>{pct}%</b></div>
                  {g.status === 'active' && <div className="small" data-testid="goal-pace"><span className={`pace pace-${pace.state}`}>{PACE[pace.state]}</span> <span className="muted">{pace.why}</span></div>}
                  {g.status === 'active' && pace.nextTask && <div className="small muted">Next: <button className="linklike" onClick={() => setEditTask(pace.nextTask)}>{pace.nextTask.title}</button>{pace.nextTask.dueAt != null ? ` · due ${fmtDay(pace.nextTask.dueAt, tz)}` : ''}</div>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {editing && <GoalEditor goal={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {taskFor && <TaskEditor task={null} initial={taskFor} onClose={() => setTaskFor(null)} />}
      {editTask && <TaskEditor task={editTask} onClose={() => setEditTask(null)} />}
    </>
  );
}

function GoalEditor({ goal, onClose }: { goal: Goal | null; onClose: () => void }) {
  const { state, actions } = useData();
  const tz = state.prefs.timezone;
  const [title, setTitle] = useState(goal?.title ?? '');
  const [description, setDescription] = useState(goal?.description ?? '');
  const [category, setCategory] = useState(goal?.category ?? 'learning');
  const [status, setStatus] = useState(goal?.status ?? 'active');
  const [target, setTarget] = useState(toInputDate(goal?.targetDate ?? null, tz));
  const [progress, setProgress] = useState(String(goal?.manualProgress ?? 0));
  const [error, setError] = useState('');
  const linked = goal ? state.tasks.filter((t) => t.goalId === goal.id && t.status !== 'cancelled').length : 0;

  function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    if (!title.trim()) return setError('Give the goal a title.');
    const pr = Number(progress);
    if (!Number.isInteger(pr) || pr < 0 || pr > 100) return setError('Progress must be a whole number from 0 to 100.');
    try {
      actions.saveGoal(goal, { title: title.trim(), description: description.trim(), category, status, targetDate: fromInputDate(target, tz), manualProgress: pr });
      onClose();
    } catch (err) { setError(err instanceof ValidationError ? err.message : 'Could not save the goal.'); }
  }
  return (
    <Modal title={goal ? 'Edit goal' : 'New goal'} onClose={onClose} footer={<>
      {goal && <button className="btn danger" style={{ marginRight: 'auto' }} type="button" onClick={() => { actions.deleteGoal(goal); onClose(); }}><Trash /> Delete</button>}
      <button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn primary" type="submit" form="goal-form">Save</button></>}>
      <form id="goal-form" className="modal-body" onSubmit={submit} noValidate>
        <Field label="Goal"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} aria-label="Goal title" /></Field>
        <Field label="Description"><textarea className="input" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <div className="grid2">
          <Field label="Category"><select className="input" value={category} onChange={(e) => setCategory(e.target.value as never)}>{GOAL_CATEGORIES.map((c) => <option key={c} value={c}>{CAT[c]}</option>)}</select></Field>
          <Field label="Status"><select className="input" value={status} onChange={(e) => setStatus(e.target.value as never)}>{GOAL_STATUSES.map((c) => <option key={c} value={c}>{STATUS[c]}</option>)}</select></Field>
        </div>
        <div className="grid2">
          <Field label="Target date"><input className="input" type="date" value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Target date" /></Field>
          <Field label="Manual progress (%)"><input className="input" inputMode="numeric" value={progress} onChange={(e) => setProgress(e.target.value)} disabled={linked > 0} aria-label="Manual progress" /></Field>
        </div>
        {linked > 0 && <div className="muted small">Progress is calculated from {linked} linked task{linked === 1 ? '' : 's'}.</div>}
        {error && <div className="err" role="alert">{error}</div>}
      </form>
    </Modal>
  );
}

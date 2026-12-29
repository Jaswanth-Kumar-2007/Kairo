import { useState } from 'react';
import { dayKey, zonedParts, zonedToEpoch, type Task } from '@kairo/contracts';
import { useData } from '../data/store';
import { TaskEditor, TaskRow } from '../ui/TaskParts';

const DSA_TAG = 'dsa';

export function DsaPage() {
  return <DsaPanel />;
}

export function DsaPanel({ compact = false }: { compact?: boolean }) {
  const { state, now } = useData();
  const [editing, setEditing] = useState<Task | 'new' | null>(null);
  const tz = state.prefs.timezone;
  const today = dayKey(now, tz);
  const tasks = state.tasks.filter((task) => task.tags.includes(DSA_TAG) && task.status !== 'cancelled');
  const shown = compact ? tasks.filter((task) =>
    task.dueAt == null ? task.status !== 'completed'
      : dayKey(task.dueAt, tz) === today || (task.dueAt < now && task.status !== 'completed'),
  ) : tasks;
  const completedToday = tasks.filter((task) => task.completedAt != null && dayKey(task.completedAt, tz) === today).length;
  const date = zonedParts(now, tz);
  const reminder = date.hour < 20
    ? zonedToEpoch(date.year, date.month, date.day, 20, 0, tz)
    : zonedToEpoch(date.year, date.month, date.day + 1, 20, 0, tz);
  const Heading = compact ? 'h2' : 'h1';

  return (
    <section className="section" aria-label="DSA tracker">
      <div className="section-head">
        <div><Heading>DSA tracker</Heading><span className="muted">{completedToday} completed today</span></div>
        <button className="btn sm" disabled={!state.ready} onClick={() => setEditing('new')}>Plan practice</button>
      </div>
      {state.ready && shown.length === 0 && <p className="muted">No DSA practice {compact ? 'due today' : 'planned'}.</p>}
      <div className="list">
        {[...shown].sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity)).map((task) =>
          <TaskRow key={task.id} task={task} onEdit={setEditing} />)}
      </div>
      {editing && <TaskEditor task={editing === 'new' ? null : editing} initial={{
        title: 'DSA practice', tags: [DSA_TAG], categoryId: 'learning', dueAt: reminder, reminderOffsetsMin: [0],
      }} onClose={() => setEditing(null)} />}
    </section>
  );
}

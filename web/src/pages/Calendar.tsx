import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { addDays, calendarItems, dayKey, startOfDay, zonedParts, zonedToEpoch, type CalendarItem, type CalendarKind, type Task } from '@kairo/contracts';
import { useData } from '../data/store';
import { Modal, Skeleton } from '../ui/common';
import { TaskEditor } from '../ui/TaskParts';

type View = 'month' | 'week' | 'day';
const VIEW_KEY = 'kairo.calendar.view';
const HOUR_PX = 48;
const KIND_LABEL: Record<CalendarKind, string> = { class: 'Class', exam: 'Exam', quiz: 'Quiz', assignment: 'Assignment', event: 'Event', holiday: 'Holiday', task: 'Task', goal: 'Goal', semester: 'Semester' };
const GROUPS: { id: string; label: string; kinds: CalendarKind[] }[] = [
  { id: 'classes', label: 'Classes', kinds: ['class'] },
  { id: 'academic', label: 'Exams, quizzes, assignments', kinds: ['exam', 'quiz', 'assignment'] },
  { id: 'events', label: 'Events and holidays', kinds: ['event', 'holiday', 'semester'] },
  { id: 'tasks', label: 'Tasks', kinds: ['task'] },
  { id: 'goals', label: 'Goals', kinds: ['goal'] },
];
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const fmtTime = (ms: number, tz: string) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(ms);
const fmtLong = (ms: number, tz: string) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(ms);

/** Monday of the week that contains `ms`. */
const weekStart = (ms: number, tz: string) => addDays(startOfDay(ms, tz), 1 - zonedParts(ms, tz).isoWeekday, tz);

export function CalendarPage() {
  const { state, actions, now } = useData();
  const tz = state.prefs.timezone;
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) as View) || 'month');
  const [cursor, setCursor] = useState(() => startOfDay(Date.now(), tz));
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<CalendarItem | null>(null);
  const [newDate, setNewDate] = useState<number | null>(null);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const openTask = open?.kind === 'task' ? state.tasks.find((t) => t.id === open.refId) : undefined;
  const setV = (v: View) => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* ignore */ } };

  const range = useMemo(() => {
    if (view === 'day') return { from: cursor, to: addDays(cursor, 1, tz) };
    if (view === 'week') { const w = weekStart(cursor, tz); return { from: w, to: addDays(w, 7, tz) }; }
    const p = zonedParts(cursor, tz);
    const first = zonedToEpoch(p.year, p.month, 1, 0, 0, tz);
    const gridStart = weekStart(first, tz);
    return { from: gridStart, to: addDays(gridStart, 42, tz) };
  }, [view, cursor, tz]);

  const hiddenKinds = useMemo(() => new Set(GROUPS.filter((g) => hidden.has(g.id)).flatMap((g) => g.kinds)), [hidden]);
  const items = useMemo(() => calendarItems({ fromMs: range.from, toMs: range.to, tz, tasks: state.tasks, entries: state.entries, events: state.events, courses: state.courses, semesters: state.semesters, goals: state.goals })
    .filter((i) => !hiddenKinds.has(i.kind)), [range, tz, state.tasks, state.entries, state.events, state.courses, state.semesters, state.goals, hiddenKinds]);
  const byDay = useMemo(() => { const m = new Map<string, CalendarItem[]>(); items.forEach((i) => { const k = dayKey(i.startMs, tz); (m.get(k) ?? m.set(k, []).get(k)!).push(i); }); return m; }, [items, tz]);

  const todayKey = dayKey(now, tz);
  const step = (dir: -1 | 1) => setCursor((c) => view === 'month' ? (() => { const p = zonedParts(c, tz); return zonedToEpoch(p.year, p.month + dir, 1, 0, 0, tz); })() : addDays(c, dir * (view === 'week' ? 7 : 1), tz));
  const title = useMemo(() => {
    const f = (o: Intl.DateTimeFormatOptions, ms = cursor) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, ...o }).format(ms);
    if (view === 'month') return f({ month: 'long', year: 'numeric' });
    if (view === 'day') return f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const w = weekStart(cursor, tz); const e = addDays(w, 6, tz);
    return `${f({ day: 'numeric', month: 'short' }, w)} – ${f({ day: 'numeric', month: 'short', year: 'numeric' }, e)}`;
  }, [view, cursor, tz]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select') || open || editingTask || newDate != null) return;
      if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); else if (e.key === 't') setCursor(startOfDay(Date.now(), tz));
      else if (e.key === 'm') setV('month'); else if (e.key === 'w') setV('week'); else if (e.key === 'd') setV('day');
    };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  });

  const goDay = (ms: number) => { setCursor(startOfDay(ms, tz)); setV('day'); };
  if (!state.ready) return <Skeleton />;

  return (
    <div className="cal" data-testid="calendar">
      <div className="cal-bar">
        <h1 className="cal-title" aria-live="polite">{title}</h1>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {view === 'day' && <button className="btn primary sm" onClick={() => { const date = zonedParts(cursor, tz); setNewDate(zonedToEpoch(date.year, date.month, date.day, 17, 0, tz)); }}>Add task</button>}
          <button className="btn sm" onClick={() => setCursor(startOfDay(Date.now(), tz))}>Today</button>
          <button className="btn sm" aria-label="Previous" onClick={() => step(-1)}>‹</button>
          <button className="btn sm" aria-label="Next" onClick={() => step(1)}>›</button>
          <div className="segmented" role="group" aria-label="View">
            {(['month', 'week', 'day'] as const).map((v) => <button key={v} aria-pressed={view === v} onClick={() => setV(v)}>{v[0]!.toUpperCase() + v.slice(1)}</button>)}
          </div>
        </div>
      </div>
      <div className="cal-filters" role="group" aria-label="Show on the calendar">
        {GROUPS.map((g) => <button key={g.id} className="chip" aria-pressed={!hidden.has(g.id)} onClick={() => setHidden((h) => { const n = new Set(h); n.has(g.id) ? n.delete(g.id) : n.add(g.id); return n; })}>
          <span className={`cal-dot k-${g.kinds[0]}`} />{g.label}</button>)}
      </div>
      {state.entries.length === 0 && state.events.length === 0 && state.tasks.length === 0 && <div className="muted small" style={{ margin: '4px 0 10px' }}>Nothing to show yet. Add your timetable in the <Link to="/planner">Planner</Link>: set the semester dates and each weekly class, and every class appears here on its day, every week of the semester.</div>}

      {view === 'month' && (
        <div className="cal-month" role="grid" aria-label={title}>
          {WD.map((d) => <div key={d} className="cal-wd" role="columnheader">{d}</div>)}
          {Array.from({ length: 42 }, (_, n) => {
            const ms = addDays(range.from, n, tz); const k = dayKey(ms, tz); const list = byDay.get(k) ?? [];
            const p = zonedParts(ms, tz); const cur = zonedParts(cursor, tz).month === p.month;
            return (
              <div key={k} role="gridcell" data-day={k} className={`cal-cell ${cur ? '' : 'off'} ${k === todayKey ? 'today' : ''}`}>
                <button className="cal-num" onClick={() => goDay(ms)} aria-label={`Open ${fmtLong(ms, tz)}`}>{p.day === 1 ? `${p.day} ${new Intl.DateTimeFormat('en-GB', { timeZone: tz, month: 'short' }).format(ms)}` : p.day}</button>
                {list.slice(0, 3).map((i) => <Chip key={i.key} item={i} tz={tz} courseColor={colorOf(state.courses, i.courseId)} onOpen={setOpen} />)}
                {list.length > 3 && <button className="cal-more" onClick={() => goDay(ms)}>+{list.length - 3} more</button>}
              </div>
            );
          })}
        </div>
      )}
      {view !== 'month' && <TimeGrid days={view === 'week' ? 7 : 1} from={range.from} tz={tz} now={now} items={items} courses={state.courses} todayKey={todayKey} onOpen={setOpen} onDay={goDay} />}
      {view === 'day' && <Agenda items={items} tz={tz} courses={state.courses} onOpen={setOpen} />}
      {open && <Detail item={open} tz={tz} onClose={() => setOpen(null)}
        onEdit={openTask ? () => { setEditingTask(openTask); setOpen(null); } : undefined}
        onUnschedule={openTask && !openTask.recurrence ? () => {
          actions.updateTask(openTask, { dueAt: null, reminderOffsetsMin: [] });
          setOpen(null);
        } : undefined} />}
      {newDate != null && <TaskEditor task={null} initial={{ dueAt: newDate, reminderOffsetsMin: [] }} onClose={() => setNewDate(null)} />}
      {editingTask && <TaskEditor task={editingTask} onClose={() => setEditingTask(null)} />}
    </div>
  );
}

const colorOf = (courses: { id: string; color: string }[], id: string | null) => courses.find((c) => c.id === id)?.color ?? null;

function Chip({ item, tz, courseColor, onOpen }: { item: CalendarItem; tz: string; courseColor: string | null; onOpen: (i: CalendarItem) => void }) {
  return (
    <button className={`cal-chip k-${item.kind} ${item.done ? 'done' : ''}`} style={courseColor && item.kind !== 'holiday' && item.kind !== 'semester' ? { ['--c' as string]: courseColor } : undefined} onClick={() => onOpen(item)} title={`${KIND_LABEL[item.kind]}: ${item.title}`}>
      {!item.allDay && <span className="cal-t">{fmtTime(item.startMs, tz)}</span>} <span className="cal-name">{item.title}</span>
    </button>
  );
}

/** Lays overlapping timed items side by side, like Google Calendar. */
function layout(list: CalendarItem[]) {
  const timed = list.filter((i) => !i.allDay).map((i) => ({ i, s: i.startMs, e: Math.max(i.endMs ?? i.startMs + 30 * 60_000, i.startMs + 30 * 60_000), col: 0, cols: 1 }));
  timed.sort((a, b) => a.s - b.s || b.e - a.e);
  let cluster: typeof timed = []; let end = 0;
  const flush = () => { const n = Math.max(1, ...cluster.map((c) => c.col + 1)); cluster.forEach((c) => { c.cols = n; }); cluster = []; };
  for (const t of timed) {
    if (cluster.length && t.s >= end) flush();
    const used = new Set(cluster.filter((c) => c.e > t.s).map((c) => c.col));
    let col = 0; while (used.has(col)) col++;
    t.col = col; cluster.push(t); end = Math.max(end, t.e);
  }
  flush();
  return timed;
}

function TimeGrid({ days, from, tz, now, items, courses, todayKey, onOpen, onDay }: { days: number; from: number; tz: string; now: number; items: CalendarItem[]; courses: { id: string; color: string }[]; todayKey: string; onOpen: (i: CalendarItem) => void; onDay: (ms: number) => void }) {
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = 7 * HOUR_PX; }, [days]);
  const cols = Array.from({ length: days }, (_, n) => addDays(from, n, tz));
  const nowMin = zonedParts(now, tz).hour * 60 + zonedParts(now, tz).minute;
  return (
    <div className="cal-grid" style={{ ['--days' as string]: days }}>
      <div className="cal-gh">
        <div className="cal-gutter" />
        {cols.map((ms) => { const k = dayKey(ms, tz); const p = zonedParts(ms, tz); const allDay = items.filter((i) => i.allDay && dayKey(i.startMs, tz) === k);
          return (
            <div key={k} className={`cal-col-head ${k === todayKey ? 'today' : ''}`}>
              <button className="cal-dayname" onClick={() => onDay(ms)}>{WD[p.isoWeekday - 1]} <b>{p.day}</b></button>
              {allDay.map((i) => <Chip key={i.key} item={i} tz={tz} courseColor={colorOf(courses, i.courseId)} onOpen={onOpen} />)}
            </div>); })}
      </div>
      <div className="cal-scroll" ref={scroller}>
        <div className="cal-body" style={{ height: 24 * HOUR_PX }}>
          <div className="cal-gutter">{Array.from({ length: 24 }, (_, h) => <div key={h} className="cal-hour" style={{ top: h * HOUR_PX }}>{h === 0 ? '' : `${String(h).padStart(2, '0')}:00`}</div>)}</div>
          {cols.map((ms) => { const k = dayKey(ms, tz); const placed = layout(items.filter((i) => dayKey(i.startMs, tz) === k));
            return (
              <div key={k} className={`cal-col ${k === todayKey ? 'today' : ''}`} data-day={k}>
                {Array.from({ length: 24 }, (_, h) => <div key={h} className="cal-line" style={{ top: h * HOUR_PX }} />)}
                {k === todayKey && <div className="cal-now" style={{ top: (nowMin / 60) * HOUR_PX }} />}
                {placed.map(({ i, s, e, col, cols: n }) => {
                  const top = ((zonedParts(s, tz).hour * 60 + zonedParts(s, tz).minute) / 60) * HOUR_PX; const h = Math.max(((e - s) / 3_600_000) * HOUR_PX, 22);
                  const c = colorOf(courses, i.courseId);
                  return <button key={i.key} className={`cal-ev k-${i.kind} ${i.done ? 'done' : ''}`} style={{ top, height: h - 2, left: `${(col / n) * 100}%`, width: `calc(${100 / n}% - 3px)`, ...(c ? { ['--c' as string]: c } : {}) }} onClick={() => onOpen(i)}>
                    <b>{i.title}</b><span>{fmtTime(i.startMs, tz)}{i.endMs ? `–${fmtTime(i.endMs, tz)}` : ''}</span>
                  </button>;
                })}
              </div>); })}
        </div>
      </div>
    </div>
  );
}

function Agenda({ items, tz, courses, onOpen }: { items: CalendarItem[]; tz: string; courses: { id: string; color: string }[]; onOpen: (i: CalendarItem) => void }) {
  return (
    <section className="cal-agenda" aria-label="Agenda for the day">
      <h2>Plan for the day</h2>
      {items.length === 0 ? <div className="muted small">Nothing planned. Classes from your timetable, deadlines and events show up here.</div> : items.map((i) => (
        <button key={i.key} className={`cal-row k-${i.kind} ${i.done ? 'done' : ''}`} style={colorOf(courses, i.courseId) ? { ['--c' as string]: colorOf(courses, i.courseId)! } : undefined} onClick={() => onOpen(i)}>
          <span className="cal-rt">{i.allDay ? 'All day' : `${fmtTime(i.startMs, tz)}${i.endMs ? `–${fmtTime(i.endMs, tz)}` : ''}`}</span>
          <span className="grow"><b>{i.title}</b><span className="muted small" style={{ display: 'block' }}>{KIND_LABEL[i.kind]}{i.detail ? ` · ${i.detail}` : ''}</span></span>
        </button>))}
    </section>
  );
}

function Detail({ item, tz, onClose, onEdit, onUnschedule }: { item: CalendarItem; tz: string; onClose: () => void; onEdit?: () => void; onUnschedule?: () => void }) {
  const to = item.kind === 'task' ? '/tasks' : item.kind === 'goal' ? '/goals' : '/planner';
  return (
    <Modal title={item.title} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Close</button>{onUnschedule && <button className="btn" onClick={onUnschedule}>Remove date</button>}{onEdit ? <button className="btn primary" onClick={onEdit}>Edit task</button> : <Link className="btn primary" to={to} onClick={onClose}>Open in {to === '/tasks' ? 'Tasks' : to === '/goals' ? 'Goals' : 'Planner'}</Link>}</>}>
      <div className="stack" style={{ gap: 6 }}>
        <div><span className={`tag k-${item.kind}`}>{KIND_LABEL[item.kind]}</span> {item.done && <span className="tag">Done</span>}</div>
        <div>{fmtLong(item.startMs, tz)}</div>
        {!item.allDay && <div>{fmtTime(item.startMs, tz)}{item.endMs ? ` – ${fmtTime(item.endMs, tz)}` : ''}</div>}
        {item.detail && <div className="muted">{item.detail}</div>}
        {item.kind === 'class' && <div className="muted small">This class repeats every week of its semester. Change it in the Planner.</div>}
      </div>
    </Modal>
  );
}

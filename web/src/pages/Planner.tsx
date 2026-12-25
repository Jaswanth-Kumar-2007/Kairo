import { useState, type FormEvent } from 'react';
import { ENTRY_KINDS, EVENT_KINDS, activeSemester, classesInSession, entrySemester, minutesSinceMidnight, semesterOverlap, semesterPhase, semesterProblem, zonedParts, type AcademicEvent, type Course, type Semester, type TimetableEntry } from '@kairo/contracts';
import { useData } from '../data/store';
import { ValidationError } from '../data/actions';
import { fmtWhen, fromInputDateTime, hhmmToMin, minToHHMM, toInputDateTime, WEEKDAYS, WEEKDAYS_LONG } from '../lib/format';
import { Empty, Field, Modal, Skeleton } from '../ui/common';
import { Plus, Trash } from '../ui/Icons';
import { ScheduleImport } from './ScheduleImport';

type Tab = 'week' | 'day' | 'events' | 'courses';
const COLORS = ['#e0561b', '#2f7d4f', '#3b6fd4', '#a24bc4', '#c28a10', '#0f8b8d', '#c2372e', '#6b7280'];
const REMIND_LEAD: [string, number | null][] = [['No reminder', null], ['At start', 0], ['5 min before', 5], ['10 min before', 10], ['15 min before', 15], ['30 min before', 30], ['1 hour before', 60]];

export function PlannerPage() {
  const { state, now } = useData();
  const [tab, setTab] = useState<Tab>('week');
  const [entry, setEntry] = useState<{ e: TimetableEntry | null; weekday?: number } | null>(null);
  const [event, setEvent] = useState<AcademicEvent | null | 'new'>(null);
  const [course, setCourse] = useState<Course | null | 'new'>(null);
  const [semester, setSemester] = useState<Semester | null | 'new'>(null);
  const [importing, setImporting] = useState(false);
  const tz = state.prefs.timezone;
  const todayWd = zonedParts(now, tz).isoWeekday;
  const [dayWd, setDayWd] = useState(todayWd);
  const [allTerms, setAllTerms] = useState(false);
  const hidden = state.entries.length - classesInSession(state.entries, state.courses, state.semesters, now, tz).length;

  return (
    <>
      <div className="page-head">
        <div><h1>Planner</h1><div className="sub">Timetable, courses and academic events.</div></div>
        <div className="row">
          {tab === 'courses' ? <><button className="btn" onClick={() => setSemester('new')}><Plus /> Semester</button><button className="btn primary" onClick={() => setCourse('new')}><Plus /> Course</button></>
            : tab === 'events' ? <button className="btn primary" onClick={() => setEvent('new')}><Plus /> Event</button>
            : <><button className="btn" onClick={() => setImporting(true)}>Import schedule</button><button className="btn primary" onClick={() => setEntry({ e: null, weekday: tab === 'day' ? dayWd : undefined })}><Plus /> Class</button></>}
        </div>
      </div>
      <div className="segmented" role="group" aria-label="Planner view" style={{ marginBottom: 20 }}>
        {([['week', 'Week'], ['day', 'Day'], ['events', 'Events'], ['courses', 'Courses']] as [Tab, string][]).map(([k, l]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {(tab === 'week' || tab === 'day') && state.ready && (hidden > 0 || allTerms) && (
        <label className="row muted small" style={{ marginBottom: 12 }}>
          <input type="checkbox" checked={allTerms} onChange={(e) => setAllTerms(e.target.checked)} aria-label="Show classes of other semesters" /> Also show classes of past and future semesters{!allTerms && hidden > 0 ? ` (${hidden} hidden)` : ''}
        </label>
      )}
      {!state.ready ? <Skeleton rows={6} /> : (
        <>
          {tab === 'week' && <Week all={allTerms} onEdit={(e) => setEntry({ e })} todayWd={todayWd} />}
          {tab === 'day' && <Day all={allTerms} wd={dayWd} setWd={setDayWd} todayWd={todayWd} onEdit={(e) => setEntry({ e })} />}
          {tab === 'events' && <Events onEdit={setEvent} />}
          {tab === 'courses' && <Courses onCourse={setCourse} onSemester={setSemester} />}
        </>
      )}
      {entry && <EntryEditor entry={entry.e} weekday={entry.weekday} onClose={() => setEntry(null)} />}
      {event && <EventEditor event={event === 'new' ? null : event} onClose={() => setEvent(null)} />}
      {course && <CourseEditor course={course === 'new' ? null : course} onClose={() => setCourse(null)} />}
      {importing && <ScheduleImport onClose={() => setImporting(false)} />}
      {semester && <SemesterEditor semester={semester === 'new' ? null : semester} onClose={() => setSemester(null)} />}
    </>
  );
}

function useLabels() {
  const { state } = useData();
  return (e: TimetableEntry) => {
    const c = state.courses.find((x) => x.id === e.courseId);
    return { label: c ? `${c.code} ${c.name}`.trim() : e.title, color: c?.color ?? 'var(--accent)' };
  };
}

function Slot({ e, onEdit }: { e: TimetableEntry; onEdit: (e: TimetableEntry) => void }) {
  const label = useLabels()(e);
  return (
    <button className="slot" style={{ borderLeftColor: label.color }} onClick={() => onEdit(e)} data-testid="slot">
      <div className="t">{minToHHMM(e.startMin)}–{minToHHMM(e.endMin)} · {e.kind}</div>
      <div className="n">{label.label}</div>
      {e.room && <div className="t">{e.room}</div>}
    </button>
  );
}

/** The classes on the timetable: this semester's (plus ones with no semester), or everything when asked. */
function useEntries(all: boolean): TimetableEntry[] {
  const { state, now } = useData();
  return all ? state.entries : classesInSession(state.entries, state.courses, state.semesters, now, state.prefs.timezone);
}

function Week({ all, onEdit, todayWd }: { all: boolean; onEdit: (e: TimetableEntry) => void; todayWd: number }) {
  const { state } = useData();
  const entries = useEntries(all);
  if (state.entries.length === 0) return <Empty title="No classes yet" hint="Add your weekly timetable by hand. Each class can remind you before it starts." />;
  return (
    <div className="week">
      {WEEKDAYS.map((d, i) => (
        <div key={d} className={`daycol ${todayWd === i + 1 ? 'today' : ''}`}>
          <h3>{d}</h3>
          {entries.filter((e) => e.weekday === i + 1).sort((a, b) => a.startMin - b.startMin).map((e) => <Slot key={e.id} e={e} onEdit={onEdit} />)}
        </div>
      ))}
    </div>
  );
}

function Day({ all, wd, setWd, todayWd, onEdit }: { all: boolean; wd: number; setWd: (n: number) => void; todayWd: number; onEdit: (e: TimetableEntry) => void }) {
  const { state, now } = useData();
  const nowMin = minutesSinceMidnight(now, state.prefs.timezone);
  const entries = useEntries(all);
  const list = entries.filter((e) => e.weekday === wd).sort((a, b) => a.startMin - b.startMin);
  return (
    <>
      <div className="chips" style={{ marginBottom: 14 }}>{WEEKDAYS.map((d, i) => <button key={d} className="chip" aria-pressed={wd === i + 1} onClick={() => setWd(i + 1)}>{d}{todayWd === i + 1 ? ' •' : ''}</button>)}</div>
      <h2 style={{ marginBottom: 8 }}>{WEEKDAYS_LONG[wd - 1]}</h2>
      {list.length === 0 ? <Empty title="Free day" hint="No classes scheduled." /> : (
        <div style={{ maxWidth: 560 }}>{list.map((e) => <div key={e.id} style={{ opacity: wd === todayWd && nowMin >= e.endMin ? .5 : 1 }}><Slot e={e} onEdit={onEdit} />
          {wd === todayWd && nowMin >= e.startMin && nowMin < e.endMin && <div className="now-tag" style={{ margin: '-2px 0 8px 4px' }}>In progress</div>}</div>)}</div>
      )}
    </>
  );
}

function Events({ onEdit }: { onEdit: (e: AcademicEvent) => void }) {
  const { state, now } = useData();
  const tz = state.prefs.timezone;
  const sorted = [...state.events].sort((a, b) => a.startAt - b.startAt);
  if (!sorted.length) return <Empty title="No academic events" hint="Track assignments, exams and quizzes with reminders." />;
  return <div className="list" style={{ maxWidth: 720 }}>{sorted.map((e) => {
    const c = state.courses.find((x) => x.id === e.courseId);
    return (
      <div className="task" key={e.id} onClick={() => onEdit(e)} style={{ opacity: e.startAt < now ? .55 : 1 }}>
        <span className="course-dot" style={{ background: c?.color ?? 'var(--p-high)' }} />
        <div className="grow"><div className="title">{e.title}</div><div className="meta"><span>{e.kind}</span><span>{fmtWhen(e.startAt, tz, now)}</span>{c && <span>{c.code || c.name}</span>}{e.location && <span>{e.location}</span>}</div></div>
      </div>);
  })}</div>;
}

function PhaseTag({ s }: { s: Semester }) {
  const { state, now } = useData();
  const tz = state.prefs.timezone;
  const ph = semesterPhase(s, now, tz);
  const running = activeSemester(state.semesters, now, tz)?.id === s.id;
  return <span className="tag" data-testid="semester-phase" style={{ marginLeft: 8 }}>{running ? (ph === 'active' ? 'Current' : 'Current (break)') : ph === 'ended' ? 'Ended' : ph === 'upcoming' ? 'Upcoming' : 'Running'}</span>;
}

function Courses({ onCourse, onSemester }: { onCourse: (c: Course) => void; onSemester: (s: Semester) => void }) {
  const { state } = useData();
  if (!state.semesters.length && !state.courses.length) return <Empty title="No courses yet" hint="Add a semester, then the courses you are taking." />;
  const groups = [...state.semesters.map((s) => ({ s, courses: state.courses.filter((c) => c.semesterId === s.id) })),
    { s: null as Semester | null, courses: state.courses.filter((c) => !c.semesterId || !state.semesters.some((s) => s.id === c.semesterId)) }].filter((g) => g.s || g.courses.length);
  return <div className="stack" style={{ maxWidth: 720, gap: 22 }}>{groups.map((g) => (
    <section key={g.s?.id ?? 'none'}>
      <div className="section-head"><h2>{g.s ? g.s.name : 'No semester'}{g.s && <PhaseTag s={g.s} />}</h2>
        {g.s && <button className="btn ghost sm" onClick={() => onSemester(g.s!)}>Edit</button>}</div>
      {g.courses.length === 0 ? <div className="muted small">No courses in this semester.</div> : <div className="list">{g.courses.map((c) => (
        <div className="task" key={c.id} onClick={() => onCourse(c)} data-testid="course-row"><span className="course-dot" style={{ background: c.color }} />
          <div className="grow"><div className="title">{c.code && <b>{c.code} </b>}{c.name}</div><div className="meta">{c.faculty && <span>{c.faculty}</span>}{c.credits != null && <span>{c.credits} credits</span>}
            <span>{state.tasks.filter((t) => t.courseId === c.id && (t.status === 'not_started' || t.status === 'in_progress')).length} open tasks</span></div></div></div>))}</div>}
    </section>))}</div>;
}

function EntryEditor({ entry, weekday, onClose }: { entry: TimetableEntry | null; weekday?: number; onClose: () => void }) {
  const { state, actions } = useData();
  const [courseId, setCourseId] = useState(entry?.courseId ?? '');
  const [title, setTitle] = useState(entry?.title ?? '');
  const [kind, setKind] = useState(entry?.kind ?? 'lecture');
  const [wd, setWd] = useState(entry?.weekday ?? weekday ?? 1);
  const [start, setStart] = useState(minToHHMM(entry?.startMin ?? 9 * 60));
  const [end, setEnd] = useState(minToHHMM(entry?.endMin ?? 10 * 60));
  const [room, setRoom] = useState(entry?.room ?? '');
  const [faculty, setFaculty] = useState(entry?.faculty ?? '');
  const [lead, setLead] = useState<string>(entry ? String(entry.remindBeforeMin) : '10');
  const [error, setError] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    const course = state.courses.find((c) => c.id === courseId);
    const t = title.trim() || (course ? course.name : '');
    if (!t) return setError('Pick a course or enter a title.');
    const s = hhmmToMin(start), en = hhmmToMin(end);
    if (!(en > s)) return setError('End time must be after the start time.');
    const mySem = entrySemester({ courseId: courseId || null }, state.courses, state.semesters);
    // classes of different semesters never meet; a class with no semester belongs to every term, so it can clash with any
    const sameTerm = (a: Semester | null, b: Semester | null) => !a || !b || a.id === b.id;
    const overlap = state.entries.find((x) => x.id !== entry?.id && sameTerm(entrySemester(x, state.courses, state.semesters), mySem) && x.weekday === wd && x.kind !== 'break' && kind !== 'break' && s < x.endMin && en > x.startMin);
    if (overlap) return setError(`Overlaps with “${overlap.title}” (${minToHHMM(overlap.startMin)}–${minToHHMM(overlap.endMin)}).`);
    try {
      actions.saveEntry(entry, { courseId: courseId || null, title: t, kind, weekday: wd, startMin: s, endMin: en, room: room.trim(), faculty: faculty.trim(), remindBeforeMin: lead === 'null' ? null : Number(lead) });
      onClose();
    } catch (err) { setError(err instanceof ValidationError ? err.message : 'Could not save the class.'); }
  }
  return (
    <Modal title={entry ? 'Edit class' : 'Add class'} onClose={onClose} footer={<>
      {entry && <button type="button" className="btn danger" style={{ marginRight: 'auto' }} onClick={() => { actions.deleteEntry(entry); onClose(); }}><Trash /> Delete</button>}
      <button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" form="entry-form" className="btn primary">Save</button></>}>
      <form id="entry-form" className="modal-body" onSubmit={submit} noValidate>
        <Field label="Course"><select className="input" value={courseId} onChange={(e) => setCourseId(e.target.value)} aria-label="Course">
          <option value="">None</option>{state.courses.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ''}{c.name}</option>)}</select></Field>
        <Field label="Title (optional when a course is chosen)"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} aria-label="Class title" /></Field>
        <div className="grid2">
          <Field label="Type"><select className="input" value={kind} onChange={(e) => setKind(e.target.value as never)}>{ENTRY_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}</select></Field>
          <Field label="Day"><select className="input" value={wd} onChange={(e) => setWd(Number(e.target.value))} aria-label="Day">{WEEKDAYS_LONG.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}</select></Field>
        </div>
        <div className="grid2">
          <Field label="Starts"><input className="input" type="time" value={start} onChange={(e) => setStart(e.target.value)} aria-label="Starts" /></Field>
          <Field label="Ends"><input className="input" type="time" value={end} onChange={(e) => setEnd(e.target.value)} aria-label="Ends" /></Field>
        </div>
        <div className="grid2">
          <Field label="Room"><input className="input" value={room} onChange={(e) => setRoom(e.target.value)} maxLength={60} /></Field>
          <Field label="Faculty"><input className="input" value={faculty} onChange={(e) => setFaculty(e.target.value)} maxLength={120} /></Field>
        </div>
        <Field label="Class reminder"><select className="input" value={lead} onChange={(e) => setLead(e.target.value)} aria-label="Class reminder">
          {REMIND_LEAD.map(([l, v]) => <option key={l} value={String(v)}>{l}</option>)}</select></Field>
        {error && <div className="err" role="alert">{error}</div>}
      </form>
    </Modal>
  );
}

function EventEditor({ event, onClose }: { event: AcademicEvent | null; onClose: () => void }) {
  const { state, actions } = useData();
  const tz = state.prefs.timezone;
  const [title, setTitle] = useState(event?.title ?? '');
  const [kind, setKind] = useState(event?.kind ?? 'assignment');
  const [courseId, setCourseId] = useState(event?.courseId ?? '');
  const [start, setStart] = useState(toInputDateTime(event?.startAt ?? null, tz));
  const [location, setLocation] = useState(event?.location ?? '');
  const [notes, setNotes] = useState(event?.notes ?? '');
  const [offsets, setOffsets] = useState<number[]>(event?.reminderOffsetsMin ?? [60, 1440]);
  const [error, setError] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    const at = fromInputDateTime(start, tz);
    if (!title.trim()) return setError('Give the event a title.');
    if (at == null) return setError('Choose a date and time.');
    try {
      actions.saveEvent(event, { courseId: courseId || null, title: title.trim(), kind, startAt: at, endAt: null, location: location.trim(), notes: notes.trim(), reminderOffsetsMin: offsets });
      onClose();
    } catch (err) { setError(err instanceof ValidationError ? err.message : 'Could not save the event.'); }
  }
  return (
    <Modal title={event ? 'Edit event' : 'New academic event'} onClose={onClose} footer={<>
      {event && <button type="button" className="btn danger" style={{ marginRight: 'auto' }} onClick={() => { actions.deleteEvent(event); onClose(); }}><Trash /> Delete</button>}
      <button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" form="event-form" className="btn primary">Save</button></>}>
      <form id="event-form" className="modal-body" onSubmit={submit} noValidate>
        <Field label="Title"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} aria-label="Event title" /></Field>
        <div className="grid2">
          <Field label="Type"><select className="input" value={kind} onChange={(e) => setKind(e.target.value as never)}>{EVENT_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}</select></Field>
          <Field label="Course"><select className="input" value={courseId} onChange={(e) => setCourseId(e.target.value)}><option value="">None</option>
            {state.courses.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ''}{c.name}</option>)}</select></Field>
        </div>
        <div className="grid2">
          <Field label="Date and time"><input className="input" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} aria-label="Event date and time" /></Field>
          <Field label="Location"><input className="input" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={100} /></Field>
        </div>
        <Field label="Notes"><textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} /></Field>
        <div className="field"><span className="label">Reminders</span><div className="chips">
          {[[0, 'At start'], [60, '1 hour before'], [1440, '1 day before'], [4320, '3 days before']].map(([m, l]) => (
            <button type="button" key={m} className="chip" aria-pressed={offsets.includes(m as number)} onClick={() => setOffsets((o) => o.includes(m as number) ? o.filter((x) => x !== m) : [...o, m as number])}>{l}</button>))}</div></div>
        {error && <div className="err" role="alert">{error}</div>}
      </form>
    </Modal>
  );
}

function CourseEditor({ course, onClose }: { course: Course | null; onClose: () => void }) {
  const { state, actions } = useData();
  const [code, setCode] = useState(course?.code ?? '');
  const [name, setName] = useState(course?.name ?? '');
  const [credits, setCredits] = useState(course?.credits != null ? String(course.credits) : '');
  const [faculty, setFaculty] = useState(course?.faculty ?? '');
  const [semesterId, setSemesterId] = useState(course?.semesterId ?? activeSemester(state.semesters, Date.now(), state.prefs.timezone)?.id ?? '');
  const [color, setColor] = useState(course?.color ?? COLORS[state.courses.length % COLORS.length]);
  const [error, setError] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    if (!name.trim()) return setError('Enter the course name.');
    const cr = credits.trim() === '' ? null : Number(credits);
    if (cr != null && (!Number.isFinite(cr) || cr < 0 || cr > 40)) return setError('Credits must be a number between 0 and 40.');
    try { actions.saveCourse(course, { semesterId: semesterId || null, code: code.trim(), name: name.trim(), credits: cr, faculty: faculty.trim(), color }); onClose(); }
    catch (err) { setError(err instanceof ValidationError ? err.message : 'Could not save the course.'); }
  }
  return (
    <Modal title={course ? 'Edit course' : 'New course'} onClose={onClose} footer={<>
      {course && <button type="button" className="btn danger" style={{ marginRight: 'auto' }} onClick={() => { actions.deleteCourse(course); onClose(); }}><Trash /> Delete</button>}
      <button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" form="course-form" className="btn primary">Save</button></>}>
      <form id="course-form" className="modal-body" onSubmit={submit} noValidate>
        <div className="grid2">
          <Field label="Course code"><input className="input" value={code} onChange={(e) => setCode(e.target.value)} maxLength={30} aria-label="Course code" /></Field>
          <Field label="Credits"><input className="input" inputMode="decimal" value={credits} onChange={(e) => setCredits(e.target.value)} aria-label="Credits" /></Field>
        </div>
        <Field label="Course name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} aria-label="Course name" /></Field>
        <div className="grid2">
          <Field label="Faculty"><input className="input" value={faculty} onChange={(e) => setFaculty(e.target.value)} maxLength={120} /></Field>
          <Field label="Semester"><select className="input" value={semesterId} onChange={(e) => setSemesterId(e.target.value)}><option value="">None</option>{state.semesters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        </div>
        <div className="field"><span className="label">Colour</span><div className="chips">{COLORS.map((c) => (
          <button type="button" key={c} aria-label={`Colour ${c}`} aria-pressed={color === c} onClick={() => setColor(c)} style={{ width: 26, height: 26, borderRadius: 8, background: c, border: color === c ? '2px solid var(--text)' : '2px solid transparent' }} />))}</div></div>
        {error && <div className="err" role="alert">{error}</div>}
      </form>
    </Modal>
  );
}

function SemesterEditor({ semester, onClose }: { semester: Semester | null; onClose: () => void }) {
  const { actions, state } = useData();
  const [name, setName] = useState(semester?.name ?? '');
  const [start, setStart] = useState(semester?.startDate ?? '');
  const [end, setEnd] = useState(semester?.endDate ?? '');
  const [current, setCurrent] = useState(semester?.isCurrent ?? true);
  const [error, setError] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    const problem = semesterProblem({ name, startDate: start, endDate: end }, state.semesters, semester?.id);
    if (problem) return setError(problem);
    try { actions.saveSemester(semester, { name: name.trim(), startDate: start, endDate: end, isCurrent: current }); onClose(); }
    catch (err) { setError(err instanceof ValidationError ? err.message : 'Could not save the semester.'); }
  }
  return (
    <Modal title={semester ? 'Edit semester' : 'New semester'} onClose={onClose} footer={<>
      {semester && <button type="button" className="btn danger" style={{ marginRight: 'auto' }} onClick={() => { actions.deleteSemester(semester); onClose(); }}><Trash /> Delete</button>}
      <button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" form="sem-form" className="btn primary">Save</button></>}>
      <form id="sem-form" className="modal-body" onSubmit={submit} noValidate>
        <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Semester 3" maxLength={80} aria-label="Semester name" /></Field>
        <div className="grid2">
          <Field label="Starts"><input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} aria-label="Semester start" /></Field>
          <Field label="Ends"><input className="input" type="date" value={end} onChange={(e) => setEnd(e.target.value)} aria-label="Semester end" /></Field>
        </div>
        {start && end && end > start && semesterOverlap({ startDate: start, endDate: end }, state.semesters, semester?.id).length > 0 && (
          <div className="muted small" role="note">These dates overlap with {semesterOverlap({ startDate: start, endDate: end }, state.semesters, semester?.id).map((o) => o.name).join(', ')}. That is allowed; both terms' classes will show while they overlap.</div>
        )}
        <label className="row"><input type="checkbox" checked={current} onChange={(e) => setCurrent(e.target.checked)} /> Current semester</label>
        {semester && <div className="muted small">Deleting a semester also removes its courses, classes and events.</div>}
        {error && <div className="err" role="alert">{error}</div>}
      </form>
    </Modal>
  );
}

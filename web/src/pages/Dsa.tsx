import { useId, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  activeAlerts, contributionWeeks, dayKey, DSA_DIFFICULTIES, DSA_TAG, inQuietHours, isDsaTask,
  questionDetails, questionLink, questionPlatform, solveActivity, type Task,
} from '@kairo/contracts';
import { useData } from '../data/store';
import { ValidationError } from '../data/actions';
import { fromInputDateTime, toInputDateTime } from '../lib/format';
import { DateTimeInput } from '../ui/DateTime';
import { Field, Modal, Skeleton } from '../ui/common';

type QuestionDraft = { url: string; title: string };
type Editor = { task?: Task; draft?: QuestionDraft };

export function DsaPage() {
  return <DsaPanel />;
}

export function DsaReminder() {
  const { state, now } = useData();
  const { timezone: tz, quietHours, notificationsEnabled } = state.prefs;
  if (!state.ready || !notificationsEnabled || inQuietHours(quietHours, now, tz)) return null;
  const alerts = activeAlerts({ now, tz, tasks: state.tasks.filter(isDsaTask), events: [], entries: [] });
  if (!alerts.length) return null;
  return <div className="banner" role="status">
    {alerts.length === 1 ? alerts[0]!.title + ' · ' + alerts[0]!.body : alerts.length + ' DSA questions are due.'}
    {' '}<Link to="/dsa">Open DSA tracker</Link>
  </div>;
}

export function DsaPanel({ compact = false, trackerUrl, getCurrentPage }: {
  compact?: boolean;
  trackerUrl?: string;
  getCurrentPage?: () => Promise<QuestionDraft | null>;
}) {
  const { state, now, actions } = useData();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [query, setQuery] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [status, setStatus] = useState('');
  const [pageMessage, setPageMessage] = useState('');
  const [readingPage, setReadingPage] = useState(false);
  const tz = state.prefs.timezone;
  const tasks = useMemo(() => state.tasks.filter((task) => isDsaTask(task) && task.status !== 'cancelled'), [state.tasks]);
  const activity = useMemo(() => solveActivity(tasks, now, tz), [tasks, now, tz]);
  const rows = useMemo(() => tasks.map((task) => {
    const { link, notes } = questionDetails(task.description);
    return { task, link, notes, platform: link ? questionPlatform(link) : '' };
  }).sort((a, b) => Number(a.task.status === 'completed') - Number(b.task.status === 'completed') ||
    (b.task.completedAt ?? b.task.createdAt) - (a.task.completedAt ?? a.task.createdAt)), [tasks]);

  const search = query.trim().toLowerCase();
  const visible = rows.filter(({ task, link, notes, platform }) => {
    if (difficulty && task.subcategory !== difficulty) return false;
    if (status && (task.status === 'completed') !== (status === 'solved')) return false;
    return !search || [task.title, link?.href, notes, platform, ...task.tags].join(' ').toLowerCase().includes(search);
  });
  const shown = compact ? visible.slice(0, 5) : visible;
  const Heading = compact ? 'h2' : 'h1';
  const totalToday = activity.counts.get(activity.today) ?? 0;

  async function addCurrentPage() {
    if (!getCurrentPage) return;
    setReadingPage(true);
    setPageMessage('');
    try {
      const draft = await getCurrentPage();
      if (!draft || !questionLink(draft.url)) {
        setPageMessage('Open a question page, or paste its link below.');
        return;
      }
      setEditor({ draft });
    } catch {
      setPageMessage('Could not read this tab. You can paste the question link.');
    } finally {
      setReadingPage(false);
    }
  }

  return <section className={compact ? 'section dsa dsa-compact' : 'dsa stack'} aria-label="DSA tracker">
    <div className={compact ? 'section-head' : 'page-head'}>
      <div><Heading>DSA tracker</Heading><span className="muted">{activity.solved} solved of {tasks.length} {tasks.length === 1 ? 'question' : 'questions'}</span></div>
      <div className="row dsa-actions">
        {getCurrentPage && <button className="btn sm" disabled={!state.ready || readingPage} onClick={() => void addCurrentPage()}>Add current page</button>}
        <button className="btn primary sm" disabled={!state.ready} onClick={() => setEditor({})}>Add question</button>
      </div>
    </div>
    {pageMessage && <p className="muted small" role="status">{pageMessage}</p>}
    {!state.ready ? <Skeleton rows={3} /> : <>
      {compact ? <div className="row dsa-compact-summary"><span>{totalToday} solved today · {activity.current} day streak</span>{trackerUrl && <a href={trackerUrl} target="_blank" rel="noreferrer">Open tracker ↗</a>}</div> :
        <DsaActivity activity={activity} tasks={tasks} />}
      {compact && tasks.length > 0 && <div className="segmented dsa-status" role="group" aria-label="Solve status">
        {([['', 'All'], ['pending', 'To solve'], ['solved', 'Solved']] as const).map(([value, label]) =>
          <button key={value} aria-pressed={status === value} onClick={() => setStatus(value)}>{label}</button>)}
      </div>}
      {!compact && <div className="row dsa-filters">
        <input className="input grow" type="search" aria-label="Search questions" placeholder="Search questions, platforms or topics" value={query} onChange={(event) => setQuery(event.target.value)} />
        <select className="input" aria-label="Difficulty filter" value={difficulty} onChange={(event) => setDifficulty(event.target.value)}>
          <option value="">All difficulties</option>
          {DSA_DIFFICULTIES.map((level) => <option key={level}>{level}</option>)}
        </select>
        <select className="input" aria-label="Solve status filter" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">All statuses</option><option value="pending">To solve</option><option value="solved">Solved</option>
        </select>
      </div>}
      {!shown.length && <p className="muted">{tasks.length ? 'No matching questions.' : 'Add your first question to start tracking your practice.'}</p>}
      <ul className="dsa-questions">
        {shown.map(({ task, link, notes, platform }) => {
          const solved = task.status === 'completed';
          return <li className="dsa-question" key={task.id}>
            <button className={solved ? 'check done' : 'check'} aria-pressed={solved}
              aria-label={solved ? 'Reopen ' + task.title : 'Mark solved: ' + task.title}
              onClick={() => solved ? actions.reopen(task) : actions.complete(task)}>{solved ? '✓' : ''}</button>
            <div className="grow dsa-question-body">
              {link ? <a className="dsa-question-title" href={link.href} target="_blank" rel="noopener noreferrer">{task.title} ↗</a> : <b>{task.title}</b>}
              <div className="row dsa-meta">
                {platform && <span>{platform}</span>}
                {DSA_DIFFICULTIES.some((level) => level === task.subcategory) && <span className={'dsa-level ' + task.subcategory.toLowerCase()}>{task.subcategory}</span>}
                {!compact && task.tags.filter((tag) => tag !== DSA_TAG).map((tag) => <span key={tag}>{tag}</span>)}
                <span>{solved && task.completedAt != null ? 'Solved ' + dayKey(task.completedAt, tz) : solved ? 'Solved' : 'Added ' + dayKey(task.createdAt, tz)}</span>
                {!solved && task.dueAt != null && <span>Reminder {toInputDateTime(task.dueAt, tz).replace('T', ' ')}</span>}
              </div>
              {!compact && notes && <p className="muted small dsa-notes">{notes}</p>}
            </div>
            <button className="btn ghost sm" aria-label={'Edit ' + task.title} onClick={() => setEditor({ task })}>Edit</button>
          </li>;
        })}
      </ul>
    </>}
    {editor && <QuestionEditor editor={editor} onClose={() => setEditor(null)} />}
  </section>;
}

function DsaActivity({ activity, tasks }: { activity: ReturnType<typeof solveActivity>; tasks: Task[] }) {
  const currentYear = Number(activity.today.slice(0, 4));
  const years = useMemo(() => [...new Set([currentYear, ...Array.from(activity.counts.keys(), (day) => Number(day.slice(0, 4)))])].sort((a, b) => b - a), [currentYear, activity.counts]);
  const [selectedYear, setYear] = useState<number | null>(null);
  const year = selectedYear != null && years.includes(selectedYear) ? selectedYear : currentYear;
  const [selectedDay, setDay] = useState('');
  const weeks = useMemo(() => contributionWeeks(year), [year]);
  const total = Array.from(activity.counts).reduce((sum, [day, count]) => day.startsWith(String(year)) ? sum + count : sum, 0);
  const activeDate = selectedDay.startsWith(String(year)) ? selectedDay : '';
  const { state } = useData();
  const solvedQuestions = activeDate ? tasks.filter((task) => task.status === 'completed' && task.completedAt != null &&
    dayKey(task.completedAt, state.prefs.timezone) === activeDate) : [];
  const summaries = [[activity.current, 'Current streak', ' days'], [activity.longest, 'Longest streak', ' days'],
    [activity.activeDays, 'Active days', ''], [activity.solved, 'Questions solved', '']] as const;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  return <section className="stack" aria-label="DSA activity">
    <dl className="dsa-summary">{summaries.map(([value, label, suffix]) => <div key={label}>
      <dt>{label}</dt><dd>{value}{suffix}</dd>
    </div>)}</dl>
    <div className="dsa-activity">
      <div className="row dsa-activity-head">
        <div><h2>Solve activity</h2><p className="muted small">{total} {total === 1 ? 'solve' : 'solves'} in {year}</p></div>
        <select className="input" aria-label="Activity year" value={year} onChange={(event) => setYear(Number(event.target.value))}>
          {years.map((value) => <option key={value}>{value}</option>)}
        </select>
      </div>
      <div className="dsa-heat-scroll">
        <div className="dsa-heatmap" style={{ gridTemplateColumns: 'auto repeat(' + weeks.length + ', var(--dsa-cell))' }}>
          <div aria-hidden="true" />
          {weeks.map((week, index) => {
            const date = week.find((day) => day?.endsWith('-01'));
            return <span className="dsa-month muted" key={index}>{date ? months[Number(date.slice(5, 7)) - 1] : ''}</span>;
          })}
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label, row) =>
            <HeatRow key={label} {...{ label, row, weeks, activeDate, activity, setDay }} />)}
        </div>
      </div>
      <div className="row dsa-legend muted small" aria-hidden="true">Less
        {[0, 1, 2, 3, 4].map((level) => <span key={level} className={'dsa-cell level-' + level} />)} More
      </div>
      {activeDate && <div className="dsa-day" role="status">
        <b>{activeDate}</b>
        {solvedQuestions.length ? <ul>{solvedQuestions.map((task) => <li key={task.id}>{task.title}</li>)}</ul> : <p className="muted small">No solves logged.</p>}
      </div>}
    </div>
  </section>;
}

function HeatRow({ label, row, weeks, activeDate, activity, setDay }: {
  label: string; row: number; weeks: Array<Array<string | null>>; activeDate: string;
  activity: ReturnType<typeof solveActivity>; setDay: (day: string) => void;
}) {
  return <>
    <span className="dsa-weekday muted">{label}</span>
    {weeks.map((week, index) => {
      const day = week[row];
      if (!day || day > activity.today) return <span key={index} aria-hidden="true" />;
      const count = activity.counts.get(day) ?? 0;
      const text = day + ' · ' + count + (count === 1 ? ' solve' : ' solves');
      return count > 0
        ? <button key={day} className={'dsa-cell level-' + Math.min(count, 4)} title={text} aria-label={text}
          aria-pressed={day === activeDate} onClick={() => setDay(day === activeDate ? '' : day)} />
        : <span key={day} className="dsa-cell level-0" title={text} />;
    })}
  </>;
}

function QuestionEditor({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const { actions, state } = useData();
  const formId = useId();
  const task = editor.task;
  const details = questionDetails(task?.description ?? '');
  const [link, setLink] = useState(details.link?.href ?? editor.draft?.url ?? '');
  const [title, setTitle] = useState(task?.title ?? editor.draft?.title.slice(0, 200) ?? '');
  const [difficulty, setDifficulty] = useState(task?.subcategory ?? '');
  const [topics, setTopics] = useState(task?.tags.filter((tag) => tag !== DSA_TAG).join(', ') ?? '');
  const [notes, setNotes] = useState(details.notes);
  const [remindAt, setRemindAt] = useState(toInputDateTime(task?.dueAt ?? null, state.prefs.timezone));
  const [error, setError] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    const url = link.trim() ? questionLink(link) : null;
    if (link.trim() && !url) return setError('Enter an HTTP or HTTPS question link without sign-in details.');
    if (!title.trim()) return setError('Enter a question title.');
    if (url && state.tasks.some((item) => item.id !== task?.id && item.status !== 'cancelled' && isDsaTask(item)
      && questionDetails(item.description).link?.href === url.href)) return setError('This link is already in your tracker.');
    const dueAt = fromInputDateTime(remindAt, state.prefs.timezone);
    if (remindAt && dueAt == null) return setError('Choose a reminder date and time.');
    if (task?.recurrence && dueAt == null) return setError('This repeating practice task needs a reminder date.');
    const description = [url?.href, notes.trim()].filter(Boolean).join('\n\n');
    const labels = [...new Set(topics.split(',').map((tag) => tag.trim()).filter((tag) => tag && tag !== DSA_TAG))];
    if (labels.length > 19 || labels.some((tag) => tag.length > 40)) return setError('Use at most 19 topics, up to 40 characters each.');
    const patch = { title: title.trim(), description, subcategory: difficulty, tags: [DSA_TAG, ...labels], dueAt,
      reminderOffsetsMin: dueAt == null ? [] : task?.dueAt === dueAt ? task.reminderOffsetsMin : [0] };
    try {
      if (task) actions.updateTask(task, patch);
      else actions.createTask({ ...patch, categoryId: 'learning' });
      onClose();
    } catch (err) {
      setError(err instanceof ValidationError ? err.message : 'Could not save the question.');
    }
  }
  return <Modal title={task ? 'Edit question' : 'Add question'} onClose={onClose} footer={<>
    <button className="btn" onClick={onClose}>Cancel</button>
    <button className="btn primary" type="submit" form={formId}>{task ? 'Save' : 'Add question'}</button>
  </>}>
    <form id={formId} className="stack" onSubmit={submit}>
      <Field label="Question title"><input className="input" maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} required /></Field>
      <Field label="Question link"><input className="input" type="url" maxLength={2048} placeholder="https://leetcode.com/problems/…" value={link} onChange={(event) => setLink(event.target.value)} /></Field>
      <Field label="Difficulty"><select className="input" value={difficulty} onChange={(event) => setDifficulty(event.target.value)}>
        <option value="">Unspecified</option>
        {difficulty && !DSA_DIFFICULTIES.some((level) => level === difficulty) && <option>{difficulty}</option>}
        {DSA_DIFFICULTIES.map((level) => <option key={level}>{level}</option>)}
      </select></Field>
      <Field label="Topics"><input className="input" placeholder="Arrays, binary search" value={topics} onChange={(event) => setTopics(event.target.value)} /></Field>
      <Field label="Notes"><textarea className="input" rows={2} maxLength={5000} value={notes} onChange={(event) => setNotes(event.target.value)} /></Field>
      <Field label="Reminder (optional)"><DateTimeInput value={remindAt} onChange={setRemindAt} label="Question reminder" /></Field>
      {error && <p className="field-error" role="alert">{error}</p>}
    </form>
  </Modal>;
}

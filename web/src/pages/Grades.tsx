import { useMemo, useState, type FormEvent } from 'react';
import { ASSESSMENT_KINDS, GRADE_SCALES, courseProgress, gpa, neededOnRemaining, requiredNext, scaleById, type Assessment, type Course, type FinalGrade } from '@kairo/contracts';
import { useData } from '../data/store';
import { ValidationError } from '../data/actions';
import { Empty, Field, ProgressBar, Skeleton } from '../ui/common';
import { Plus, Trash } from '../ui/Icons';

const SCALE_KEY = 'kairo.gradeScale';
const NOF_KEY = 'kairo.gradeExcludeF';
const KIND: Record<string, string> = { quiz: 'Quiz', assignment: 'Assignment', midterm: 'Midterm', final: 'Final exam', lab: 'Lab', project: 'Project', other: 'Other' };
const fmt = (n: number | null, d = 2) => (n == null ? '-' : String(Math.round(n * 10 ** d) / 10 ** d));

export function GradesPage() {
  const { state } = useData();
  const [scaleId, setScaleId] = useState(() => { try { return localStorage.getItem(SCALE_KEY) ?? GRADE_SCALES[0]!.id; } catch { return GRADE_SCALES[0]!.id; } });
  const [noF, setNoF] = useState(() => { try { return localStorage.getItem(NOF_KEY) === '1'; } catch { return false; } });
  const scale = scaleById(scaleId);
  const finalOf = useMemo(() => new Map(state.finalGrades.map((g) => [g.courseId, g])), [state.finalGrades]);
  const items = (cs: Course[]) => cs.map((c) => ({ credits: c.credits, points: finalOf.get(c.id)?.points ?? null, scaleMax: finalOf.get(c.id)?.scaleMax ?? scale.max }));
  const overall = gpa(items(state.courses), { excludeFailed: noF });
  const groups = useMemo(() => {
    const sems = [...state.semesters].sort((a, b) => b.startDate.localeCompare(a.startDate));
    const g = sems.map((s) => ({ key: s.id, name: s.name, courses: state.courses.filter((c) => c.semesterId === s.id) }));
    const loose = state.courses.filter((c) => !c.semesterId || !sems.some((s) => s.id === c.semesterId));
    if (loose.length) g.push({ key: 'none', name: 'No semester', courses: loose });
    return g.filter((x) => x.courses.length);
  }, [state.semesters, state.courses]);

  return (
    <>
      <div className="page-head">
        <div><h1>Grades</h1><div className="sub">Track scores per course, enter final grades and see your GPA.</div></div>
        <Field label="Grade scale"><select className="input" value={scaleId} onChange={(e) => { setScaleId(e.target.value); try { localStorage.setItem(SCALE_KEY, e.target.value); } catch { /* ignore */ } }}>
          {GRADE_SCALES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></Field>
      </div>
      <label className="toggle" style={{ marginBottom: 12 }}><input type="checkbox" checked={noF} onChange={(e) => { setNoF(e.target.checked); try { localStorage.setItem(NOF_KEY, e.target.checked ? '1' : '0'); } catch { /* ignore */ } }} /> Leave failed courses (F) out of the GPA <span className="muted small">(off: an F counts as 0, which is how most institutes average. Check your handbook.)</span></label>
      {!state.ready ? <Skeleton /> : state.courses.length === 0 ? (
        <Empty title="No courses yet" hint="Add your courses (with credits) in the Planner, then come back to track grades." />
      ) : (
        <div className="stack" style={{ gap: 16 }}>
          <div className="grid2">
            <div className="card" data-testid="cgpa-card">
              <div className="kicker">CUMULATIVE GPA</div>
              <div className="focus-time" data-testid="cgpa">{fmt(overall.gpa)}</div>
              <div className="muted small">{overall.gpa == null ? 'Enter a final grade on a course that has credits.' : `out of ${overall.scaleMax}, from ${overall.courses} course${overall.courses === 1 ? '' : 's'} and ${fmt(overall.credits, 1)} credits`}</div>
              <div className="row" style={{ flexWrap: 'wrap', marginTop: 10 }}>
                {groups.map((g) => { const r = gpa(items(g.courses), { excludeFailed: noF }); return r.gpa == null ? null : <span key={g.key} className="chip" data-testid="sgpa">{g.name}: {fmt(r.gpa)}</span>; })}
              </div>
            </div>
            <PlanCard overall={overall} />
          </div>
          {groups.map((g) => (
            <section key={g.key} className="stack" style={{ gap: 10 }}>
              <h2 style={{ margin: 0 }}>{g.name}</h2>
              {g.courses.map((c) => <CourseCard key={c.id} course={c} scaleId={scaleId} assessments={state.assessments.filter((a) => a.courseId === c.id)} final={finalOf.get(c.id) ?? null} />)}
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function PlanCard({ overall }: { overall: ReturnType<typeof gpa> }) {
  const [target, setTarget] = useState('');
  const [credits, setCredits] = useState('');
  const t = Number(target), c = Number(credits);
  const plan = overall.gpa != null && t > 0 && c > 0 ? requiredNext(overall.gpa, overall.credits, c, t, overall.scaleMax) : null;
  return (
    <div className="card">
      <div className="kicker">PLAN AHEAD</div>
      <div className="grid2" style={{ gap: 10 }}>
        <Field label="Target GPA"><input className="input" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder={overall.scaleMax === 10 ? 'e.g. 8.5' : 'e.g. 3.5'} /></Field>
        <Field label="Credits next term"><input className="input" inputMode="decimal" value={credits} onChange={(e) => setCredits(e.target.value)} placeholder="e.g. 20" /></Field>
      </div>
      <div className="small" data-testid="plan-result" style={{ marginTop: 8 }}>
        {overall.gpa == null ? <span className="muted">Needs at least one graded course.</span>
          : !plan ? <span className="muted">Enter a target and the credits you will take.</span>
          : plan.alreadyMet ? <>You would stay at or above {fmt(t)} even with the lowest grades.</>
          : plan.reachable ? <>You need an average of <b>{fmt(plan.required)}</b> over the next {fmt(c, 1)} credits.</>
          : <>That target needs <b>{fmt(plan.required)}</b>, above the scale maximum of {overall.scaleMax}. It cannot be reached in one term.</>}
      </div>
    </div>
  );
}

function CourseCard({ course, scaleId, assessments, final }: { course: Course; scaleId: string; assessments: Assessment[]; final: FinalGrade | null }) {
  const { actions } = useData();
  const scale = scaleById(scaleId);
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState('');
  const prog = courseProgress(assessments);
  const need = target && Number(target) > 0 ? neededOnRemaining(assessments, Number(target)) : null;
  const sameScale = final && final.scaleMax === scale.max;
  return (
    <div className="card" data-testid="course-grade">
      <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
        <div className="grow">
          <div style={{ fontWeight: 600, fontSize: 15 }}>{course.code ? `${course.code} · ` : ''}{course.name}</div>
          <div className="muted small">{course.credits == null ? 'No credits set (not counted in GPA)' : `${course.credits} credits`}{prog.percent != null && <> · <span data-testid="course-percent">{fmt(prog.percent, 1)}%</span> so far ({fmt(prog.gradedWeight, 0)}% graded)</>}</div>
          {prog.percent != null && <div style={{ marginTop: 6, maxWidth: 360 }}><ProgressBar value={Math.min(100, Math.max(0, prog.percent))} /></div>}
        </div>
        <Field label="Final grade">
          <select className="input" aria-label={`Final grade for ${course.name}`} value={final ? (sameScale ? final.label : '__other') : ''}
            onChange={(e) => {
              const v = e.target.value;
              if (!v) return actions.setFinalGrade(course.id, null);
              const g = scale.grades.find((x) => x.label === v);
              if (g) actions.setFinalGrade(course.id, { label: g.label, points: g.points, scaleMax: scale.max });
            }}>
            <option value="">Not graded yet</option>
            {final && !sameScale && <option value="__other">{final.label} ({final.points} of {final.scaleMax})</option>}
            {scale.grades.map((g) => <option key={g.label} value={g.label}>{g.label} ({g.points})</option>)}
          </select>
        </Field>
        <button className="btn sm" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Hide scores' : `Scores (${assessments.length})`}</button>
      </div>
      {open && (
        <div className="stack" style={{ marginTop: 12, gap: 10 }}>
          {assessments.length > 0 && (
            <table className="tbl" aria-label={`Scores for ${course.name}`}>
              <thead><tr><th>Item</th><th>Type</th><th>Weight</th><th>Score</th><th /></tr></thead>
              <tbody>{assessments.map((a) => <AssessmentRow key={a.id} a={a} />)}</tbody>
            </table>
          )}
          {prog.plannedWeight !== 100 && assessments.length > 0 && <div className="muted small">Weights add up to {fmt(prog.plannedWeight, 1)}%, not 100%. That is fine while you are still adding items.</div>}
          <AddAssessment courseId={course.id} />
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <Field label="I want to finish with (%)"><input className="input" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="e.g. 80" style={{ maxWidth: 140 }} /></Field>
            <div className="small" data-testid="need" style={{ alignSelf: 'flex-end', paddingBottom: 8 }}>
              {!need ? (target ? <span className="muted">Everything is graded.</span> : null)
                : need.secured ? <>Already secured: you pass {target}% whatever happens next.</>
                : need.reachable ? <>You need <b>{fmt(need.percent, 1)}%</b> on the remaining {fmt(need.remainingWeight, 0)}% of the course.</>
                : <>Not reachable: even 100% on the remaining {fmt(need.remainingWeight, 0)}% gives less than {target}%.</>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AssessmentRow({ a }: { a: Assessment }) {
  const { actions } = useData();
  const [score, setScore] = useState(a.score == null ? '' : String(a.score));
  const commit = () => {
    const v = score.trim() === '' ? null : Number(score);
    if (v !== null && (Number.isNaN(v) || v < 0)) { setScore(a.score == null ? '' : String(a.score)); return; }
    if (v !== a.score) { try { actions.saveAssessment(a, { courseId: a.courseId, title: a.title, kind: a.kind, weight: a.weight, score: v, maxScore: a.maxScore }); } catch (e) { if (!(e instanceof ValidationError)) throw e; } }
  };
  return (
    <tr>
      <td>{a.title}</td><td>{KIND[a.kind]}</td><td>{a.weight}%</td>
      <td><input className="input" style={{ width: 70 }} inputMode="decimal" aria-label={`Score for ${a.title}`} value={score} onChange={(e) => setScore(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} placeholder="-" /> / {a.maxScore}</td>
      <td><button className="btn sm" aria-label={`Delete ${a.title}`} onClick={() => actions.deleteAssessment(a)}><Trash /></button></td>
    </tr>
  );
}

function AddAssessment({ courseId }: { courseId: string }) {
  const { actions } = useData();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<(typeof ASSESSMENT_KINDS)[number]>('quiz');
  const [weight, setWeight] = useState('');
  const [score, setScore] = useState('');
  const [max, setMax] = useState('100');
  const [err, setErr] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault(); setErr('');
    try {
      actions.saveAssessment(null, { courseId, title: title.trim(), kind, weight: Number(weight), score: score.trim() === '' ? null : Number(score), maxScore: Number(max) });
      setTitle(''); setWeight(''); setScore('');
    } catch (x) { setErr(x instanceof ValidationError ? x.message : 'Check the numbers.'); }
  };
  return (
    <form onSubmit={submit} className="row" style={{ flexWrap: 'wrap', alignItems: 'flex-end', gap: 8 }}>
      <Field label="Item"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Quiz 1" maxLength={120} /></Field>
      <Field label="Type"><select className="input" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>{ASSESSMENT_KINDS.map((k) => <option key={k} value={k}>{KIND[k]}</option>)}</select></Field>
      <Field label="Weight (%)"><input className="input" style={{ width: 90 }} inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} /></Field>
      <Field label="Score"><input className="input" style={{ width: 90 }} inputMode="decimal" value={score} onChange={(e) => setScore(e.target.value)} placeholder="optional" /></Field>
      <Field label="Out of"><input className="input" style={{ width: 90 }} inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} /></Field>
      <button className="btn" type="submit" disabled={!title.trim() || weight.trim() === ''}><Plus /> Add</button>
      {err && <div role="alert" className="error">{err}</div>}
    </form>
  );
}

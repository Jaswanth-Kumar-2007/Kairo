import { pushTaskCreated } from '../lib/api';
import { doc, enableNetwork, getDocFromServer, increment, setDoc, waitForPendingWrites, writeBatch, type WriteBatch } from 'firebase/firestore';
import {
  AcademicEventSchema, AssessmentSchema, FinalGradeSchema, CourseSchema, GoalSchema, SemesterSchema, TaskSchema, TimetableEntrySchema, VaultItemSchema, completeTask,
  diffReminders, entrySemester, newId, planClassReminder, semesterPhase, semesterProblem, semesterWindow, planEventReminders, planTaskReminders, reopenTask, SCHEMA_VERSION,
  type AcademicEvent, type Activity, type Assessment, type FinalGrade, type Course, type Goal, type Reminder, type Semester, type Task, type TimetableEntry,
  type Preferences, PreferencesSchema, type VaultItem, FocusSessionSchema, focusDocId, type FinishedFocus,
} from '@kairo/contracts';
import { db } from '../lib/firebase';
import type { DataState } from './types';
import { reportError } from '../lib/errors';

interface ActionCtx { uid: string; deviceId: string; state: () => DataState; markSynced?: () => void }

export interface ImportItem { title: string; courseCode: string; courseName: string; kind: TimetableEntry['kind']; weekday: number; startMin: number; endMin: number; room: string; faculty: string }

export class ValidationError extends Error {}

type EditableTask = Omit<Task, 'schemaVersion' | 'createdAt' | 'updatedAt' | 'rev' | 'deletedAt' | 'lastWriterDeviceId'>;

/**
 * All writes go through here. Principles:
 *  - field-level updates (never whole-doc overwrite) so concurrent edits on different fields merge;
 *  - `rev: increment(1)` is applied server-side, so offline edits from two devices both count;
 *  - task + its reminders + activity are one atomic batch, so a completed task can never leave live reminders;
 *  - commits are not awaited by the UI (offline writes queue); failures surface through reportError.
 */
export class Actions {
  constructor(private c: ActionCtx) {}

  /** The manual "Sync now" button: reconnect, push everything waiting, then ask the server once to confirm. Returns a message for the user. */
  async syncNow(): Promise<{ ok: boolean; message: string }> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, message: 'No internet connection. Your changes are saved on this device and will sync by themselves.' };
    try {
      await enableNetwork(db).catch(() => {});
      await Promise.race([waitForPendingWrites(db), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 20000))]);
      await getDocFromServer(doc(db, `users/${this.c.uid}/preferences/main`));
      this.c.markSynced?.();
      return { ok: true, message: 'Synced with the server.' };
    } catch {
      return { ok: false, message: 'Could not reach the server yet. Changes stay on this device and sync when the connection is back.' };
    }
  }

  private get s() { return this.c.state(); }
  private get tz() { return this.s.prefs.timezone; }
  private ref(name: string, id: string) { return doc(db, `users/${this.c.uid}/${name}/${id}`); }
  private meta(now: number) { return { updatedAt: now, rev: increment(1), lastWriterDeviceId: this.c.deviceId }; }

  private commit(b: WriteBatch, what: string): void {
    b.commit().catch((e) => reportError(`Couldn't save ${what}`, e));
  }

  private log(b: WriteBatch, kind: Activity['kind'], label: string, refId: string | null, now: number) {
    const id = newId('a');
    b.set(this.ref('activity', id), { id, at: now, kind, label: label.slice(0, 200), refId });
    const old = this.s.activity;
    if (old.length >= 40) old.slice(30).forEach((a) => b.delete(this.ref('activity', a.id)));
  }

  private applyReminders(b: WriteBatch, sourceId: string, desired: Reminder[], now: number) {
    const existing = this.s.reminders.filter((r) => r.source.id === sourceId);
    const diff = diffReminders(existing, desired, now, this.c.deviceId);
    for (const r of diff.upsert) b.set(this.ref('reminders', r.id), r);
    for (const id of diff.cancel) b.update(this.ref('reminders', id), { state: 'cancelled', ...this.meta(now) });
  }

  private cancelAll(b: WriteBatch, sourceId: string, now: number) {
    this.applyReminders(b, sourceId, [], now);
  }

  // ---- tasks ----
  createTask(input: Partial<EditableTask> & { title: string }): string {
    const now = Date.now();
    const base: Task = {
      id: input.id ?? newId('t'), schemaVersion: SCHEMA_VERSION, createdAt: now, updatedAt: now, rev: 0, deletedAt: null,
      lastWriterDeviceId: this.c.deviceId, title: input.title.trim(), description: input.description ?? '',
      categoryId: input.categoryId ?? 'general', subcategory: input.subcategory ?? '', priority: input.priority ?? 'medium',
      status: input.status ?? 'not_started', startAt: input.startAt ?? null, dueAt: input.dueAt ?? null,
      estimateMin: input.estimateMin ?? null, tags: input.tags ?? [], courseId: input.courseId ?? null, goalId: input.goalId ?? null,
      recurrence: input.recurrence ?? null, seriesId: input.seriesId ?? null,
      reminderOffsetsMin: input.reminderOffsetsMin ?? (input.dueAt ? this.s.prefs.defaultReminderOffsetsMin : []), completedAt: null,
    };
    const parsed = TaskSchema.safeParse(base);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0].message);
    const b = writeBatch(db);
    b.set(this.ref('tasks', base.id), base);
    this.applyReminders(b, base.id, planTaskReminders(base, this.tz, now, this.c.deviceId), now);
    this.log(b, 'task_created', `Created “${base.title}”`, base.id, now);
    this.commit(b, 'task');
    pushTaskCreated(base.title);
    return base.id;
  }

  updateTask(prev: Task, patch: Partial<EditableTask>): void {
    const now = Date.now();
    const next = { ...prev, ...patch };
    const parsed = TaskSchema.safeParse({ ...next, title: next.title.trim() });
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0].message);
    const changed: Record<string, unknown> = {};
    for (const k of Object.keys(patch) as (keyof EditableTask)[]) {
      if (JSON.stringify(patch[k]) !== JSON.stringify(prev[k])) changed[k] = k === 'title' ? next.title.trim() : patch[k];
    }
    if (Object.keys(changed).length === 0) return;
    const b = writeBatch(db);
    b.update(this.ref('tasks', prev.id), { ...changed, ...this.meta(now) });
    this.applyReminders(b, prev.id, planTaskReminders({ ...next, title: next.title.trim() }, this.tz, now, this.c.deviceId), now);
    this.commit(b, 'task');
  }

  setStatus(task: Task, status: Task['status']): void {
    if (status === 'completed') return this.complete(task);
    if (task.status === 'completed') return this.reopen(task, status);
    this.updateTask(task, { status });
  }

  complete(task: Task): void {
    const now = Date.now();
    const { completed, next } = completeTask(task, this.tz, this.c.deviceId, now);
    const b = writeBatch(db);
    b.update(this.ref('tasks', task.id), {
      status: 'completed', completedAt: now, ...(completed.seriesId !== task.seriesId ? { seriesId: completed.seriesId } : {}), ...this.meta(now),
    });
    this.cancelAll(b, task.id, now);
    if (next) {
      b.set(this.ref('tasks', next.id), next);
      this.applyReminders(b, next.id, planTaskReminders(next, this.tz, now, this.c.deviceId), now);
    }
    this.log(b, 'task_completed', `Completed “${task.title}”`, task.id, now);
    this.commit(b, 'completion');
  }

  reopen(task: Task, status: Task['status'] = 'not_started'): void {
    const now = Date.now();
    const reopened = { ...reopenTask(task, this.c.deviceId, now), status };
    const b = writeBatch(db);
    b.update(this.ref('tasks', task.id), { status, completedAt: null, ...this.meta(now) });
    this.applyReminders(b, task.id, planTaskReminders(reopened, this.tz, now, this.c.deviceId), now);
    this.log(b, 'task_reopened', `Reopened “${task.title}”`, task.id, now);
    this.commit(b, 'task');
  }

  deleteTask(task: Task): void {
    const now = Date.now();
    const b = writeBatch(db);
    b.update(this.ref('tasks', task.id), { deletedAt: now, ...this.meta(now) });
    this.cancelAll(b, task.id, now);
    this.log(b, 'task_deleted', `Deleted “${task.title}”`, task.id, now);
    this.commit(b, 'deletion');
  }

  // ---- generic synced entities ----
  private upsert<T extends { id: string }>(coll: string, schema: { safeParse: (v: unknown) => { success: boolean; error?: { issues: { message: string }[] } } },
    prev: (T & { rev: number }) | null, full: T, fields: string[], what: string): WriteBatch {
    const parsed = schema.safeParse(full);
    if (!parsed.success) throw new ValidationError(parsed.error!.issues[0].message);
    const now = Date.now();
    const b = writeBatch(db);
    if (!prev) b.set(this.ref(coll, full.id), full);
    else {
      const changed: Record<string, unknown> = {};
      for (const k of fields) if (JSON.stringify((full as never)[k]) !== JSON.stringify((prev as never)[k])) changed[k] = (full as never)[k];
      if (Object.keys(changed).length) b.update(this.ref(coll, full.id), { ...changed, ...this.meta(now) });
    }
    void what;
    return b;
  }

  private stamp(now: number) {
    return { schemaVersion: SCHEMA_VERSION, createdAt: now, updatedAt: now, rev: 0, deletedAt: null, lastWriterDeviceId: this.c.deviceId } as const;
  }

  saveGoal(prev: Goal | null, input: Pick<Goal, 'title' | 'description' | 'category' | 'targetDate' | 'status' | 'manualProgress'>): void {
    const now = Date.now();
    const full: Goal = prev ? { ...prev, ...input } : { id: newId('g'), ...this.stamp(now), ...input };
    const b = this.upsert('goals', GoalSchema, prev, full, ['title', 'description', 'category', 'targetDate', 'status', 'manualProgress'], 'goal');
    if (!prev) this.log(b, 'goal_created', `New goal “${full.title}”`, full.id, now);
    this.commit(b, 'goal');
  }
  deleteGoal(g: Goal): void {
    const now = Date.now(); const b = writeBatch(db);
    b.update(this.ref('goals', g.id), { deletedAt: now, ...this.meta(now) });
    // unlink tasks so they do not reference a deleted goal
    this.s.tasks.filter((t) => t.goalId === g.id).forEach((t) => b.update(this.ref('tasks', t.id), { goalId: null, ...this.meta(now) }));
    this.commit(b, 'goal deletion');
  }

  saveSemester(prev: Semester | null, input: Pick<Semester, 'name' | 'startDate' | 'endDate' | 'isCurrent'>): void {
    const now = Date.now();
    const problem = semesterProblem(input, this.s.semesters, prev?.id);
    if (problem) throw new ValidationError(problem);
    const full: Semester = prev ? { ...prev, ...input, name: input.name.trim() } : { id: newId('s'), ...this.stamp(now), ...input, name: input.name.trim() };
    const b = this.upsert('semesters', SemesterSchema, prev, full, ['name', 'startDate', 'endDate', 'isCurrent'], 'semester');
    if (prev && (prev.startDate !== full.startDate || prev.endDate !== full.endDate)) {
      // the classes of this term follow its new dates (judged with the new semester, not the stored one)
      const ids = new Set(this.s.courses.filter((c) => c.semesterId === full.id).map((c) => c.id));
      const w = semesterWindow(full, this.tz);
      for (const e of this.s.entries) if (e.courseId && ids.has(e.courseId)) this.applyReminders(b, e.id, planClassReminder(e, this.courseLabel(e.courseId, e.title), now, this.c.deviceId, w), now);
    }
    if (input.isCurrent) this.s.semesters.filter((s) => s.id !== full.id && s.isCurrent).forEach((s) => b.update(this.ref('semesters', s.id), { isCurrent: false, ...this.meta(now) }));
    this.commit(b, 'semester');
  }
  deleteSemester(s: Semester): void {
    const now = Date.now(); const b = writeBatch(db);
    b.update(this.ref('semesters', s.id), { deletedAt: now, ...this.meta(now) });
    this.s.courses.filter((c) => c.semesterId === s.id).forEach((c) => this.deleteCourseInto(b, c, now));
    this.commit(b, 'semester deletion');
  }

  saveCourse(prev: Course | null, input: Pick<Course, 'semesterId' | 'code' | 'name' | 'credits' | 'faculty' | 'color'>): void {
    const now = Date.now();
    const full: Course = prev ? { ...prev, ...input } : { id: newId('c'), ...this.stamp(now), ...input };
    const b = this.upsert('courses', CourseSchema, prev, full, ['semesterId', 'code', 'name', 'credits', 'faculty', 'color'], 'course');
    if (!prev) this.log(b, 'course_created', `Added course ${full.code ? full.code + ' ' : ''}${full.name}`, full.id, now);
    if (prev && prev.semesterId !== full.semesterId) {
      // moving a course to another semester moves its classes' reminder window with it
      const sem = this.s.semesters.find((x) => x.id === full.semesterId && !x.deletedAt);
      for (const e of this.s.entries.filter((x) => x.courseId === full.id)) this.applyReminders(b, e.id, planClassReminder(e, this.courseLabel(full.id, e.title), now, this.c.deviceId, sem ? semesterWindow(sem, this.tz) : null), now);
    }
    this.commit(b, 'course');
  }
  private deleteCourseInto(b: WriteBatch, c: Course, now: number) {
    b.update(this.ref('courses', c.id), { deletedAt: now, ...this.meta(now) });
    this.s.entries.filter((e) => e.courseId === c.id).forEach((e) => this.deleteEntryInto(b, e, now));
    this.s.events.filter((e) => e.courseId === c.id).forEach((e) => this.deleteEventInto(b, e, now));
    this.s.tasks.filter((t) => t.courseId === c.id).forEach((t) => b.update(this.ref('tasks', t.id), { courseId: null, ...this.meta(now) }));
    this.s.assessments.filter((a) => a.courseId === c.id).forEach((a) => b.update(this.ref('assessments', a.id), { deletedAt: now, ...this.meta(now) }));
    this.s.finalGrades.filter((g) => g.courseId === c.id).forEach((g) => b.update(this.ref('finalGrades', g.id), { deletedAt: now, ...this.meta(now) }));
  }

  // ---- grades ----
  saveAssessment(prev: Assessment | null, input: Pick<Assessment, 'courseId' | 'title' | 'kind' | 'weight' | 'score' | 'maxScore'>): void {
    const now = Date.now();
    const full: Assessment = prev ? { ...prev, ...input } : { id: newId('as'), ...this.stamp(now), ...input };
    const b = this.upsert('assessments', AssessmentSchema, prev, full, ['title', 'kind', 'weight', 'score', 'maxScore'], 'assessment');
    this.commit(b, 'assessment');
  }
  deleteAssessment(a: Assessment): void {
    const now = Date.now(); const b = writeBatch(db);
    b.update(this.ref('assessments', a.id), { deletedAt: now, ...this.meta(now) });
    this.commit(b, 'assessment deletion');
  }
  /** Sets (or, with null, clears) the grade a course ended with. A course has at most one live final grade. */
  setFinalGrade(courseId: string, grade: { label: string; points: number; scaleMax: 10 | 4 } | null): void {
    const now = Date.now();
    const prev = this.s.finalGrades.find((g) => g.courseId === courseId) ?? null;
    if (!grade) {
      if (!prev) return;
      const b = writeBatch(db); b.update(this.ref('finalGrades', prev.id), { deletedAt: now, ...this.meta(now) }); this.commit(b, 'grade'); return;
    }
    const full: FinalGrade = prev ? { ...prev, ...grade } : { id: newId('fg'), ...this.stamp(now), courseId, ...grade };
    this.commit(this.upsert('finalGrades', FinalGradeSchema, prev, full, ['label', 'points', 'scaleMax'], 'final grade'), 'grade');
  }
  deleteCourse(c: Course): void {
    const now = Date.now(); const b = writeBatch(db);
    this.deleteCourseInto(b, c, now);
    this.commit(b, 'course deletion');
  }

  /**
   * Saves a reviewed schedule in ONE atomic batch: any missing courses, every class, and its reminders.
   * Everything is validated before the first write, so a bad row cannot leave a half-imported timetable.
   */
  importSchedule(items: ImportItem[], remindBeforeMin: number | null, semesterId: string | null): { courses: number; classes: number } {
    if (items.length === 0) throw new ValidationError('Nothing selected to import.');
    if (items.length > 100) throw new ValidationError('Import at most 100 classes at a time.');
    const now = Date.now();
    const palette = ['#e0561b', '#2f7d4f', '#3b6fd4', '#a24bc4', '#c28a10', '#0f8b8d', '#c2372e', '#6b7280'];
    const norm = (v: string) => v.trim().toLowerCase();
    const known = [...this.s.courses];
    const created: Course[] = [];
    const entries: { e: TimetableEntry; label: string }[] = [];
    for (const it of items) {
      let courseId: string | null = null;
      let label = it.title;
      if (it.kind !== 'break' && (it.courseCode.trim() || it.courseName.trim())) {
        const cInTerm = (course: Course) => course.semesterId === semesterId && !course.deletedAt;
        let c = known.find((course) => cInTerm(course) && (it.courseCode.trim()
          ? norm(course.code) === norm(it.courseCode)
          : norm(course.name) === norm(it.courseName)));
        if (!c) {
          c = { id: newId('c'), ...this.stamp(now), semesterId, code: it.courseCode.trim(), name: (it.courseName.trim() || it.title).slice(0, 120), credits: null, faculty: it.faculty.trim(), color: palette[(known.length) % palette.length]! };
          if (!CourseSchema.safeParse(c).success) throw new ValidationError(`“${it.title}” has an invalid course name or code.`);
          known.push(c); created.push(c);
        }
        courseId = c.id; label = `${c.code ? c.code + ' ' : ''}${c.name}`;
      }
      const e: TimetableEntry = { id: newId('e'), ...this.stamp(now), courseId, title: it.title.trim(), kind: it.kind, weekday: it.weekday, startMin: it.startMin, endMin: it.endMin, room: it.room.trim(), faculty: it.faculty.trim(), remindBeforeMin: it.kind === 'break' ? null : remindBeforeMin, tz: this.tz };
      const ok = TimetableEntrySchema.safeParse(e);
      if (!ok.success) throw new ValidationError(`“${it.title}”: ${ok.error.issues[0]?.message ?? 'invalid class'}`);
      entries.push({ e, label });
    }
    const b = writeBatch(db);
    for (const c of created) b.set(this.ref('courses', c.id), c);
    for (const { e, label } of entries) {
      b.set(this.ref('timetableEntries', e.id), e);
      const sem = this.s.semesters.find((x) => x.id === semesterId && !x.deletedAt);
      this.applyReminders(b, e.id, planClassReminder(e, label, now, this.c.deviceId, sem ? semesterWindow(sem, this.tz) : null), now);
    }
    this.log(b, 'entry_created', `Imported ${entries.length} classes from a schedule`, null, now);
    this.commit(b, 'schedule import');
    return { courses: created.length, classes: entries.length };
  }

  // ---- knowledge vault ----
  /** Create or edit a vault entry. A file's bytes are already in storage by the time this is called (see lib/api uploadVaultFile). */
  saveVaultItem(prev: VaultItem | null, input: Pick<VaultItem, 'kind' | 'title' | 'body' | 'tags' | 'courseId' | 'file' | 'url'>): string {
    const now = Date.now();
    const full: VaultItem = prev ? { ...prev, ...input } : { id: newId('v'), ...this.stamp(now), ...input };
    const b = this.upsert('vaultItems', VaultItemSchema, prev, full, ['title', 'body', 'tags', 'courseId', 'url'], 'vault item');
    this.commit(b, 'vault item');
    return full.id;
  }
  /** Empty the activity log (it is only a convenience feed). */
  clearActivity(): void {
    const b = writeBatch(db);
    this.s.activity.forEach((a) => b.delete(this.ref('activity', a.id)));
    this.commit(b, 'activity');
  }
  /** Tombstone the entry; the caller removes the stored file afterwards (best effort). */
  deleteVaultItem(v: VaultItem): void {
    const now = Date.now(); const b = writeBatch(db);
    b.update(this.ref('vaultItems', v.id), { deletedAt: now, ...this.meta(now) });
    this.commit(b, 'vault deletion');
  }

  /** A class's reminder only lives inside its semester: nothing before it starts, nothing after it ends. */
  private classPlan(e: TimetableEntry, now: number, label = this.courseLabel(e.courseId, e.title)): Reminder[] {
    const s = entrySemester(e, this.s.courses, this.s.semesters);
    return planClassReminder(e, label, now, this.c.deviceId, s ? semesterWindow(s, this.tz) : null);
  }
  /**
   * Once a semester has ended its weekly class reminders are switched off, on whichever device is open first (every device sees the
   * change through sync). Safe to call often: it only writes when something is still ringing.
   */
  tidyClassReminders(): void {
    const now = Date.now(); const b = writeBatch(db); let n = 0;
    for (const e of this.s.entries) {
      const s = entrySemester(e, this.s.courses, this.s.semesters);
      if (!s || semesterPhase(s, now, this.tz) !== 'ended') continue;
      for (const r of this.s.reminders.filter((x) => x.source.id === e.id && x.state !== 'cancelled' && x.state !== 'completed')) { b.update(this.ref('reminders', r.id), { state: 'cancelled', ...this.meta(now) }); n++; }
    }
    if (n) this.commit(b, 'semester ended');
  }

  private courseLabel(courseId: string | null, fallback: string): string {
    const c = this.s.courses.find((x) => x.id === courseId);
    return c ? `${c.code ? c.code + ' ' : ''}${c.name}` : fallback;
  }

  saveEntry(prev: TimetableEntry | null, input: Pick<TimetableEntry, 'courseId' | 'title' | 'kind' | 'weekday' | 'startMin' | 'endMin' | 'room' | 'faculty' | 'remindBeforeMin'>): void {
    const now = Date.now();
    const full: TimetableEntry = prev ? { ...prev, ...input, tz: this.tz } : { id: newId('e'), ...this.stamp(now), ...input, tz: this.tz };
    const b = this.upsert('timetableEntries', TimetableEntrySchema, prev, { ...full }, ['courseId', 'title', 'kind', 'weekday', 'startMin', 'endMin', 'room', 'faculty', 'remindBeforeMin', 'tz'], 'class');
    this.applyReminders(b, full.id, this.classPlan(full, now), now);
    if (!prev) this.log(b, 'entry_created', `Added class ${full.title}`, full.id, now);
    this.commit(b, 'class');
  }
  private deleteEntryInto(b: WriteBatch, e: TimetableEntry, now: number) {
    b.update(this.ref('timetableEntries', e.id), { deletedAt: now, ...this.meta(now) });
    this.cancelAll(b, e.id, now);
  }
  deleteEntry(e: TimetableEntry): void {
    const now = Date.now(); const b = writeBatch(db);
    this.deleteEntryInto(b, e, now); this.commit(b, 'class deletion');
  }

  saveEvent(prev: AcademicEvent | null, input: Pick<AcademicEvent, 'courseId' | 'title' | 'kind' | 'startAt' | 'endAt' | 'location' | 'notes' | 'reminderOffsetsMin'>): void {
    const now = Date.now();
    const full: AcademicEvent = prev ? { ...prev, ...input } : { id: newId('v'), ...this.stamp(now), ...input };
    const b = this.upsert('academicEvents', AcademicEventSchema, prev, full, ['courseId', 'title', 'kind', 'startAt', 'endAt', 'location', 'notes', 'reminderOffsetsMin'], 'event');
    this.applyReminders(b, full.id, planEventReminders(full, this.tz, now, this.c.deviceId), now);
    if (!prev) this.log(b, 'event_created', `Added ${full.kind} “${full.title}”`, full.id, now);
    this.commit(b, 'event');
  }
  private deleteEventInto(b: WriteBatch, e: AcademicEvent, now: number) {
    b.update(this.ref('academicEvents', e.id), { deletedAt: now, ...this.meta(now) });
    this.cancelAll(b, e.id, now);
  }
  deleteEvent(e: AcademicEvent): void {
    const now = Date.now(); const b = writeBatch(db);
    this.deleteEventInto(b, e, now); this.commit(b, 'event deletion');
  }

  // ---- focus ----
  /** Saves one finished focus block. The id comes from the start time, so saving the same block twice (two windows, a crash) is a no-op. */
  saveFocusSession(f: FinishedFocus, source: 'web' | 'desktop'): void {
    const id = focusDocId(f.startedAt, this.c.deviceId);
    if (this.s.focusSessions.some((x) => x.id === id)) return;
    const now = Date.now();
    const doc_ = { id, ...this.stamp(now), startedAt: f.startedAt, endedAt: f.endedAt, plannedMin: f.plannedMin, completed: f.completed, taskId: f.taskId, courseId: f.courseId, source, label: f.label };
    const parsed = FocusSessionSchema.safeParse(doc_);
    if (!parsed.success) return reportError("Couldn't save focus session", new Error(parsed.error.issues[0].message));
    const b = writeBatch(db);
    b.set(this.ref('focusSessions', id), parsed.data);
    this.commit(b, 'focus session');
  }

  // ---- preferences ----
  savePreferences(p: Preferences): void {
    const parsed = PreferencesSchema.safeParse({ ...p, updatedAt: Date.now() });
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0].message);
    const timezoneChanged = p.timezone !== this.s.prefs.timezone;
    setDoc(this.ref('preferences', 'main'), parsed.data).catch((e) => reportError("Couldn't save settings", e));
    if (timezoneChanged) this.replanClassReminders(p.timezone);
  }

  /** Class reminders carry their own tz; after a timezone change they are re-resolved in the new zone. */
  private replanClassReminders(tz: string) {
    const now = Date.now(); const b = writeBatch(db);
    for (const e of this.s.entries) {
      const moved: TimetableEntry = { ...e, tz };
      b.update(this.ref('timetableEntries', e.id), { tz, ...this.meta(now) });
      this.applyReminders(b, e.id, this.classPlan(moved, now), now);
    }
    this.commit(b, 'timezone change');
  }
}

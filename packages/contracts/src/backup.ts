import type { ZodTypeAny } from 'zod';
import { AcademicEventSchema, AssessmentSchema, CourseSchema, FinalGradeSchema, FocusSessionSchema, GoalSchema, SemesterSchema, TaskSchema, TimetableEntrySchema, VaultItemSchema } from './schemas';

/** A portable copy of a person's Kairo data: plain JSON, one list per kind, validated against the same schemas the apps use. */
export const BACKUP_FORMAT = 'kairo-backup';
export const BACKUP_VERSION = 1;

/** Backup key -> Firestore collection and schema. Reminders, deliveries, activity, devices and AI keys are deliberately left out. */
export const BACKUP_SETS = [
  { key: 'semesters', collection: 'semesters', schema: SemesterSchema },
  { key: 'courses', collection: 'courses', schema: CourseSchema },
  { key: 'goals', collection: 'goals', schema: GoalSchema },
  { key: 'tasks', collection: 'tasks', schema: TaskSchema },
  { key: 'assessments', collection: 'assessments', schema: AssessmentSchema },
  { key: 'finalGrades', collection: 'finalGrades', schema: FinalGradeSchema },
  { key: 'timetableEntries', collection: 'timetableEntries', schema: TimetableEntrySchema },
  { key: 'academicEvents', collection: 'academicEvents', schema: AcademicEventSchema },
  { key: 'vaultItems', collection: 'vaultItems', schema: VaultItemSchema },
  { key: 'focusSessions', collection: 'focusSessions', schema: FocusSessionSchema },
] as const;
export type BackupKey = (typeof BACKUP_SETS)[number]['key'];

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: number;
  app: string;
  /** vault files are not inside this file: the entry says where the original lives; download each original from the Vault */
  note: string;
  data: Record<BackupKey, unknown[]>;
}

export function buildBackup(data: Partial<Record<BackupKey, { deletedAt?: number | null }[]>>, app: string, now = Date.now()): BackupFile {
  const out = {} as Record<BackupKey, unknown[]>;
  for (const s of BACKUP_SETS) out[s.key] = (data[s.key] ?? []).filter((d) => !d.deletedAt);
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now, app, note: 'Vault files are stored separately; open each file entry in Kairo to download the original. Reminders are rebuilt from tasks, classes and events.', data: out };
}

export interface ParsedBackup {
  ok: boolean;
  /** why the whole file was refused, if it was */
  fatal: string | null;
  /** documents that passed validation, by collection */
  docs: Record<BackupKey, Record<string, unknown>[]>;
  counts: Record<BackupKey, number>;
  /** documents that were skipped, and why */
  problems: string[];
  /** references to items that are not in the file; they were cleared so nothing points at a missing item */
  repaired: number;
}

const REFS: Record<string, { field: string; target: BackupKey; required: boolean }[]> = {
  tasks: [{ field: 'courseId', target: 'courses', required: false }, { field: 'goalId', target: 'goals', required: false }],
  courses: [{ field: 'semesterId', target: 'semesters', required: false }],
  assessments: [{ field: 'courseId', target: 'courses', required: true }],
  finalGrades: [{ field: 'courseId', target: 'courses', required: true }],
  timetableEntries: [{ field: 'courseId', target: 'courses', required: false }],
  academicEvents: [{ field: 'courseId', target: 'courses', required: false }],
  vaultItems: [{ field: 'courseId', target: 'courses', required: false }],
  focusSessions: [{ field: 'courseId', target: 'courses', required: false }, { field: 'taskId', target: 'tasks', required: false }],
};

/** Read and check a backup. Never throws: a bad file gives `fatal`, bad entries are skipped and listed. Nothing is written here. */
export function parseBackup(text: string): ParsedBackup {
  const empty = () => Object.fromEntries(BACKUP_SETS.map((s) => [s.key, [] as Record<string, unknown>[]])) as Record<BackupKey, Record<string, unknown>[]>;
  const result: ParsedBackup = { ok: false, fatal: null, docs: empty(), counts: Object.fromEntries(BACKUP_SETS.map((s) => [s.key, 0])) as Record<BackupKey, number>, problems: [], repaired: 0 };
  let j: unknown;
  try { j = JSON.parse(text); } catch { result.fatal = 'This is not a JSON file.'; return result; }
  const f = j as Partial<BackupFile> | null;
  if (!f || f.format !== BACKUP_FORMAT || typeof f.data !== 'object' || f.data === null) { result.fatal = 'This is not a Kairo backup file.'; return result; }
  if (typeof f.version !== 'number' || f.version > BACKUP_VERSION) { result.fatal = `This backup was made by a newer Kairo (format ${String(f.version)}). Update the app and try again.`; return result; }

  for (const s of BACKUP_SETS) {
    const list = (f.data as Record<string, unknown>)[s.key];
    if (list === undefined) continue;
    if (!Array.isArray(list)) { result.problems.push(`${s.key}: expected a list.`); continue; }
    const seen = new Set<string>();
    list.forEach((raw, n) => {
      const r = (s.schema as ZodTypeAny).safeParse(raw);
      if (!r.success) { result.problems.push(`${s.key} #${n + 1}: ${r.error.issues[0]?.message ?? 'invalid'} (${r.error.issues[0]?.path.join('.') ?? ''}).`); return; }
      const d = r.data as Record<string, unknown>;
      if (seen.has(d.id as string)) { result.problems.push(`${s.key} #${n + 1}: duplicate id ${String(d.id)}.`); return; }
      seen.add(d.id as string); result.docs[s.key].push(d);
    });
  }
  // no dangling references: clear optional ones, drop entries whose required parent is missing
  for (const s of BACKUP_SETS) {
    const refs = REFS[s.key] ?? [];
    result.docs[s.key] = result.docs[s.key].filter((d) => {
      for (const r of refs) {
        const v = d[r.field] as string | null | undefined;
        if (v == null) continue;
        if (result.docs[r.target].some((x) => x.id === v)) continue;
        if (r.required) { result.problems.push(`${s.key} ${String(d.id)}: its ${r.target.slice(0, -1)} is not in the file, so it was skipped.`); return false; }
        d[r.field] = null; result.repaired += 1;
      }
      return true;
    });
    result.counts[s.key] = result.docs[s.key].length;
  }
  result.ok = true;
  return result;
}

import { z } from 'zod';

export const SCHEMA_VERSION = 1;

export const TASK_CATEGORIES = [
  'academics', 'career', 'learning', 'personal', 'projects', 'opensource', 'clubs', 'general',
] as const;
export const GOAL_CATEGORIES = [
  'academics', 'career', 'learning', 'aiml', 'opensource', 'projects', 'personal', 'lifestyle',
] as const;
export const PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export const TASK_STATUSES = ['not_started', 'in_progress', 'completed', 'deferred', 'cancelled'] as const;
export const GOAL_STATUSES = ['active', 'paused', 'achieved', 'dropped'] as const;
export const ENTRY_KINDS = ['lecture', 'tutorial', 'lab', 'break', 'other'] as const;
export const EVENT_KINDS = ['assignment', 'exam', 'quiz', 'event', 'holiday'] as const;
export const REMINDER_STATES = [
  'scheduled', 'delivered', 'acknowledged', 'snoozed', 'completed', 'cancelled', 'delivery_failed',
] as const;

export type TaskCategory = (typeof TASK_CATEGORIES)[number];
export type GoalCategory = (typeof GOAL_CATEGORIES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];

const ms = z.number().int().nonnegative();
const id = z.string().min(1).max(128).regex(/^[A-Za-z0-9_\-:.]+$/);
const shortText = (max: number) => z.string().trim().max(max);

/** Fields on every synced document. Times are epoch ms set by the writing client. */
export const baseFields = {
  schemaVersion: z.literal(SCHEMA_VERSION),
  createdAt: ms,
  updatedAt: ms,
  rev: z.number().int().nonnegative(),
  deletedAt: ms.nullable(),
  lastWriterDeviceId: z.string().max(128),
};

export const RecurrenceSchema = z.object({
  freq: z.enum(['daily', 'weekly', 'monthly']),
  interval: z.number().int().min(1).max(52),
  byWeekday: z.array(z.number().int().min(1).max(7)).max(7).optional(), // ISO 1=Mon
});
export type Recurrence = z.infer<typeof RecurrenceSchema>;

export const TaskSchema = z.object({
  id,
  ...baseFields,
  title: shortText(200).min(1),
  description: shortText(5000),
  categoryId: z.enum(TASK_CATEGORIES),
  subcategory: shortText(80),
  priority: z.enum(PRIORITIES),
  status: z.enum(TASK_STATUSES),
  startAt: ms.nullable(),
  dueAt: ms.nullable(),
  estimateMin: z.number().int().min(0).max(100000).nullable(),
  tags: z.array(shortText(40)).max(20),
  courseId: id.nullable(),
  goalId: id.nullable(),
  recurrence: RecurrenceSchema.nullable(),
  seriesId: id.nullable(),
  reminderOffsetsMin: z.array(z.number().int().min(0).max(525600)).max(5),
  completedAt: ms.nullable(),
});
export type Task = z.infer<typeof TaskSchema>;

export const SemesterSchema = z.object({
  id, ...baseFields,
  name: shortText(80).min(1),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isCurrent: z.boolean(),
});
export type Semester = z.infer<typeof SemesterSchema>;

export const CourseSchema = z.object({
  id, ...baseFields,
  semesterId: id.nullable(),
  code: shortText(30),
  name: shortText(120).min(1),
  credits: z.number().min(0).max(40).nullable(),
  faculty: shortText(120),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});
export type Course = z.infer<typeof CourseSchema>;

export const ASSESSMENT_KINDS = ['quiz', 'assignment', 'midterm', 'final', 'lab', 'project', 'other'] as const;
/** One graded piece of a course (a quiz, the midterm...). `weight` is its share of the course in percent; `score` is null until it is graded. */
export const AssessmentSchema = z.object({
  id, ...baseFields,
  courseId: id,
  title: shortText(120).min(1),
  kind: z.enum(ASSESSMENT_KINDS),
  weight: z.number().min(0).max(100),
  score: z.number().min(0).max(100000).nullable(),
  maxScore: z.number().gt(0).max(100000),
});
export type Assessment = z.infer<typeof AssessmentSchema>;

/** The grade a course ended with. The document id is the course id, so a course has at most one. `points` is on a scale topping out at `scaleMax` (10 or 4). */
export const FinalGradeSchema = z.object({
  id, ...baseFields,
  courseId: id,
  label: shortText(4),
  points: z.number().min(0).max(10),
  scaleMax: z.union([z.literal(10), z.literal(4)]),
});
export type FinalGrade = z.infer<typeof FinalGradeSchema>;

export const TimetableEntrySchema = z.object({
  id, ...baseFields,
  courseId: id.nullable(),
  title: shortText(120).min(1),
  kind: z.enum(ENTRY_KINDS),
  weekday: z.number().int().min(1).max(7),
  startMin: z.number().int().min(0).max(1439),
  endMin: z.number().int().min(1).max(1440),
  room: shortText(60),
  faculty: shortText(120),
  remindBeforeMin: z.number().int().min(0).max(1440).nullable(),
  tz: z.string().max(64),
}).refine((e) => e.endMin > e.startMin, { message: 'endMin must be after startMin', path: ['endMin'] });
export type TimetableEntry = z.infer<typeof TimetableEntrySchema>;

export const AcademicEventSchema = z.object({
  id, ...baseFields,
  courseId: id.nullable(),
  title: shortText(160).min(1),
  kind: z.enum(EVENT_KINDS),
  startAt: ms,
  endAt: ms.nullable(),
  location: shortText(100),
  notes: shortText(2000),
  reminderOffsetsMin: z.array(z.number().int().min(0).max(525600)).max(5),
});
export type AcademicEvent = z.infer<typeof AcademicEventSchema>;

export const GoalSchema = z.object({
  id, ...baseFields,
  title: shortText(160).min(1),
  description: shortText(3000),
  category: z.enum(GOAL_CATEGORIES),
  targetDate: ms.nullable(),
  status: z.enum(GOAL_STATUSES),
  manualProgress: z.number().int().min(0).max(100),
});
export type Goal = z.infer<typeof GoalSchema>;

export const ReminderSourceSchema = z.object({
  type: z.enum(['task', 'event', 'class']),
  id,
});

export const ReminderSchema = z.object({
  id, ...baseFields,
  source: ReminderSourceSchema,
  title: shortText(200).min(1),
  body: shortText(300),
  fireAtUtc: ms,
  tz: z.string().max(64),
  state: z.enum(REMINDER_STATES),
  weekly: z.object({
    weekday: z.number().int().min(1).max(7),
    startMin: z.number().int().min(0).max(1439),
    leadMin: z.number().int().min(0).max(1440),
  }).nullable(),
});
export type Reminder = z.infer<typeof ReminderSchema>;

export const DeliverySchema = z.object({
  reminderId: id,
  deviceId: z.string().max(128),
  state: z.enum(REMINDER_STATES),
  deliveredAt: ms.nullable(),
  acknowledgedAt: ms.nullable(),
  snoozedUntil: ms.nullable(),
  failureReason: z.string().max(200).nullable(),
  updatedAt: ms,
});
export type Delivery = z.infer<typeof DeliverySchema>;

export const PreferencesSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  updatedAt: ms,
  displayName: shortText(80),
  timezone: z.string().max(64),
  theme: z.enum(['system', 'light', 'dark']),
  notificationsEnabled: z.boolean(),
  quietHours: z.object({ enabled: z.boolean(), startMin: z.number().int().min(0).max(1439), endMin: z.number().int().min(0).max(1439) }),
  defaultReminderOffsetsMin: z.array(z.number().int().min(0).max(525600)).max(5),
  snoozeMinutes: z.number().int().min(1).max(1440),
});
export type Preferences = z.infer<typeof PreferencesSchema>;

export const ActivitySchema = z.object({
  id, at: ms,
  kind: z.enum(['task_created', 'task_completed', 'task_reopened', 'task_deleted', 'goal_created', 'course_created', 'entry_created', 'event_created']),
  label: shortText(200),
  refId: id.nullable(),
});
export type Activity = z.infer<typeof ActivitySchema>;

export const DEFAULT_PREFERENCES = (timezone: string, displayName = ''): Preferences => ({
  schemaVersion: SCHEMA_VERSION, updatedAt: Date.now(), displayName, timezone, theme: 'system',
  notificationsEnabled: true,
  quietHours: { enabled: false, startMin: 22 * 60, endMin: 7 * 60 },
  defaultReminderOffsetsMin: [60], snoozeMinutes: 10,
});

export const VAULT_KINDS = ['note', 'file', 'link'] as const;
/** Files allowed in the vault. Mirrors the allowlist on the Supabase bucket and the API. */
export const VAULT_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain', 'text/markdown'] as const;
export const VAULT_MAX_FILE_BYTES = 12_000_000;

export const VaultFileSchema = z.object({
  /** Object path in the storage bucket. Always `<uid>/<id>-<name>`: enforced by the API and the Firestore rules. */
  path: z.string().min(3).max(300),
  name: shortText(200).min(1),
  mimeType: z.enum(VAULT_MIME_TYPES),
  sizeBytes: z.number().int().min(0).max(VAULT_MAX_FILE_BYTES),
});

/** Knowledge Vault entry: a note (rich text kept as Markdown in Firestore), a file (bytes live in Supabase Storage) or a saved link. */
export const VaultItemSchema = z.object({
  id, ...baseFields,
  kind: z.enum(VAULT_KINDS),
  title: shortText(200).min(1),
  body: shortText(20000),
  tags: z.array(shortText(40)).max(20),
  courseId: id.nullable(),
  file: VaultFileSchema.nullable(),
  /** A saved web page or video (kind 'link'): an http(s) address. Older entries have none. */
  url: z.string().max(2000).regex(/^https?:\/\/\S+$/, 'Use a full web address starting with http:// or https://').nullable().default(null),
}).refine((v) => (v.kind === 'file') === (v.file !== null), { message: 'A file entry needs a file, a note must not have one', path: ['file'] })
  .refine((v) => (v.kind === 'link') === (v.url !== null), { message: 'A link entry needs a web address, other entries must not have one', path: ['url'] });
export type VaultItem = z.infer<typeof VaultItemSchema>;

export const FOCUS_SOURCES = ['android', 'desktop', 'web'] as const;
export const FOCUS_MAX_MIN = 480;

/** One finished focus block (a Pomodoro round or a free-length session), written when it ends or is stopped. Breaks are not stored. */
export const FocusSessionSchema = z.object({
  id, ...baseFields,
  startedAt: ms,
  endedAt: ms,
  plannedMin: z.number().int().min(1).max(FOCUS_MAX_MIN),
  /** true when it ran to the planned end, false when the user stopped early */
  completed: z.boolean(),
  taskId: id.nullable(),
  courseId: id.nullable(),
  source: z.enum(FOCUS_SOURCES),
  label: shortText(120),
}).refine((f) => f.endedAt > f.startedAt && f.endedAt - f.startedAt <= 24 * 3600 * 1000, { message: 'A session must end after it starts and last under 24 hours', path: ['endedAt'] });
export type FocusSession = z.infer<typeof FocusSessionSchema>;

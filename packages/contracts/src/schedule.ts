import { ENTRY_KINDS } from './schemas';

/** One class as proposed by OCR/AI. Never saved directly: the user reviews and confirms first. */
export interface ProposedClass {
  title: string;
  courseCode: string;
  courseName: string;
  kind: (typeof ENTRY_KINDS)[number];
  weekday: number; // 1 = Monday .. 7 = Sunday
  startMin: number;
  endMin: number;
  room: string;
  faculty: string;
}

export interface NormalizedSchedule {
  classes: ProposedClass[];
  warnings: string[];
}

const DAY_NAMES: Record<string, number> = {
  mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, weds: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6, sun: 7, sunday: 7,
};

/** Accepts "9:30", "09:30", "9.30", "0930", "9:30 PM", "9 am". Returns minutes since midnight or null. */
export function parseClockTime(input: unknown): number | null {
  if (typeof input === 'number' && Number.isInteger(input) && input >= 0 && input <= 1440) return input;
  if (typeof input !== 'string') return null;
  const m = input.trim().toLowerCase().replace(/\./g, ':').match(/^(\d{1,2})(?::?(\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (min > 59) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (m[3] === 'pm' ? 12 : 0);
  } else if (h > 24 || (h === 24 && min > 0)) return null;
  const total = h * 60 + min;
  return total <= 1440 ? total : null;
}

export function parseWeekday(input: unknown): number | null {
  if (typeof input === 'number' && Number.isInteger(input) && input >= 1 && input <= 7) return input;
  if (typeof input !== 'string') return null;
  const k = input.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (DAY_NAMES[k]) return DAY_NAMES[k]!;
  if (/^[1-7]$/.test(input.trim())) return Number(input.trim());
  return null;
}

function parseKind(input: unknown, title: string): ProposedClass['kind'] {
  const s = `${typeof input === 'string' ? input : ''} ${title}`.toLowerCase();
  if (/\b(break|lunch|recess)\b/.test(s)) return 'break';
  if (/\b(lab|laboratory|practical)\b/.test(s)) return 'lab';
  if (/\b(tut|tutorial)\b/.test(s)) return 'tutorial';
  if (/\b(lec|lecture|theory)\b/.test(s)) return 'lecture';
  return 'other';
}

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');

/**
 * Turns the loosely-typed model output into valid proposals. Anything unusable is dropped with a warning
 * so the review screen can say so; nothing is guessed silently (e.g. a class with no end time is dropped).
 */
export function normalizeExtraction(raw: unknown): NormalizedSchedule {
  const warnings: string[] = [];
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && Array.isArray((raw as { classes?: unknown }).classes) ? (raw as { classes: unknown[] }).classes : null;
  if (!list) return { classes: [], warnings: ['The AI response did not contain a list of classes.'] };

  const out: ProposedClass[] = [];
  const seen = new Set<string>();
  list.slice(0, 200).forEach((item, i) => {
    const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const label = `Row ${i + 1}`;
    const weekday = parseWeekday(r.weekday ?? r.day);
    const startMin = parseClockTime(r.start ?? r.startTime);
    const endMin = parseClockTime(r.end ?? r.endTime);
    const courseName = str(r.courseName, 120);
    const courseCode = str(r.courseCode, 30);
    const title = str(r.title, 120) || courseName || courseCode;
    if (!title) return void warnings.push(`${label}: no course name, skipped.`);
    if (weekday === null) return void warnings.push(`${label} (${title}): day not recognised, skipped.`);
    if (startMin === null || endMin === null) return void warnings.push(`${label} (${title}): start or end time missing, skipped.`);
    if (endMin <= startMin) return void warnings.push(`${label} (${title}): end time is not after start time, skipped.`);
    if (endMin > 1440 || startMin > 1439) return void warnings.push(`${label} (${title}): time out of range, skipped.`);
    const key = `${weekday}|${startMin}|${endMin}|${title.toLowerCase()}`;
    if (seen.has(key)) return void warnings.push(`${label} (${title}): duplicate, skipped.`);
    seen.add(key);
    out.push({
      title, courseCode, courseName: courseName || title, kind: parseKind(r.kind, title), weekday, startMin, endMin,
      room: str(r.room, 60), faculty: str(r.faculty, 120),
    });
  });

  for (let a = 0; a < out.length; a++) for (let b = a + 1; b < out.length; b++) {
    const x = out[a]!, y = out[b]!;
    if (x.weekday === y.weekday && x.kind !== 'break' && y.kind !== 'break' && x.startMin < y.endMin && y.startMin < x.endMin) {
      warnings.push(`“${x.title}” and “${y.title}” overlap on the same day. Check both.`);
    }
  }
  return { classes: out, warnings };
}

/** JSON schema for Gemini's structured output (OpenAPI subset). Times are asked as 24h "HH:MM" strings. */
export const SCHEDULE_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    classes: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          courseCode: { type: 'STRING' }, courseName: { type: 'STRING' },
          kind: { type: 'STRING', enum: [...ENTRY_KINDS] },
          weekday: { type: 'STRING', description: 'Monday..Sunday' },
          start: { type: 'STRING', description: '24-hour HH:MM' }, end: { type: 'STRING', description: '24-hour HH:MM' },
          room: { type: 'STRING' }, faculty: { type: 'STRING' },
        },
        required: ['courseName', 'weekday', 'start', 'end'],
      },
    },
  },
  required: ['classes'],
} as const;

export const SCHEDULE_PROMPT =
  'You read a weekly class timetable (an image, PDF or pasted text) and list every class slot. ' +
  'Return one item per class per day. Convert times to 24-hour HH:MM. If a cell spans several periods, use the first start and last end. ' +
  'Do not invent classes, rooms or faculty: leave a field empty when it is not shown. ' +
  'Mark lunch or free breaks as kind "break". Ignore headers, logos and legends.';

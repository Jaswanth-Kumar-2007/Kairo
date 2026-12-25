import type { Assessment } from './schemas';

/** Letter grade tables. Universities differ, so the user picks one; the choice is stored on each final grade as plain points. */
export interface GradeScale { id: string; name: string; max: 10 | 4; grades: { label: string; points: number }[] }
export const GRADE_SCALES: GradeScale[] = [
  { id: 'iit-bhilai', name: 'IIT Bhilai: A+ 10, A 10, A- 9, B 8, B- 7, C 6, C- 5, D 4, F 0', max: 10, grades: [['A+', 10], ['A', 10], ['A-', 9], ['B', 8], ['B-', 7], ['C', 6], ['C-', 5], ['D', 4], ['F', 0]].map(([label, points]) => ({ label: label as string, points: points as number })) },
  { id: 'ten-o', name: '10 point: O, A+, A, B+, B, C, P, F', max: 10, grades: [['O', 10], ['A+', 9], ['A', 8], ['B+', 7], ['B', 6], ['C', 5], ['P', 4], ['F', 0]].map(([label, points]) => ({ label: label as string, points: points as number })) },
  { id: 'four', name: '4.0 scale: A to F with plus and minus', max: 4, grades: [['A', 4], ['A-', 3.7], ['B+', 3.3], ['B', 3], ['B-', 2.7], ['C+', 2.3], ['C', 2], ['C-', 1.7], ['D+', 1.3], ['D', 1], ['F', 0]].map(([label, points]) => ({ label: label as string, points: points as number })) },
];
export const scaleById = (id: string): GradeScale => GRADE_SCALES.find((s) => s.id === id) ?? GRADE_SCALES[0]!;

export interface CourseProgress {
  /** Sum of the weights that already have a score. */
  gradedWeight: number;
  /** Sum of every assessment's weight, graded or not. */
  plannedWeight: number;
  /** Weighted percentage over what is graded so far; null when nothing is graded. */
  percent: number | null;
  /** Points of the course (out of 100) already secured. */
  earned: number;
}

const live = (a: Assessment) => a.deletedAt == null;
const r2 = (n: number) => Math.round(n * 100) / 100;

export function courseProgress(all: Assessment[]): CourseProgress {
  let graded = 0, planned = 0, earned = 0;
  for (const a of all.filter(live)) {
    planned += a.weight;
    if (a.score != null && a.maxScore > 0) { graded += a.weight; earned += a.weight * Math.min(a.score / a.maxScore, 1e6); }
  }
  return { gradedWeight: r2(graded), plannedWeight: r2(planned), percent: graded > 0 ? r2((earned / graded) * 100) : null, earned: r2(earned) };
}

export interface Needed {
  /** Average percentage needed on everything not yet graded. */
  percent: number;
  /** false when even 100% on the rest is not enough. */
  reachable: boolean;
  /** true when the target is already secured whatever happens. */
  secured: boolean;
  remainingWeight: number;
}

/** What average the rest of the course must reach to finish at `targetPercent`. Counts all of the 100% not yet graded, planned or not. */
export function neededOnRemaining(all: Assessment[], targetPercent: number): Needed | null {
  const p = courseProgress(all);
  const remaining = r2(100 - p.gradedWeight);
  if (remaining <= 0) return null;
  const need = r2(((targetPercent - p.earned) / remaining) * 100);
  return { percent: Math.max(0, need), reachable: need <= 100, secured: need <= 0, remainingWeight: remaining };
}

export interface GpaItem { credits: number | null; points: number | null; scaleMax: number }
export interface GpaResult { gpa: number | null; credits: number; courses: number; scaleMax: number }

/** Credit-weighted average. Courses with no grade or no credits are left out; `excludeFailed` also leaves out courses graded 0 (F), for institutes that average only cleared courses. Mixed scales are converted to the most common one. */
export function gpa(items: GpaItem[], opts: { excludeFailed?: boolean } = {}): GpaResult {
  const rows = items.filter((i) => i.points != null && i.credits != null && i.credits > 0 && !(opts.excludeFailed && i.points === 0));
  if (!rows.length) return { gpa: null, credits: 0, courses: 0, scaleMax: items[0]?.scaleMax ?? 10 };
  const count = new Map<number, number>();
  for (const r of rows) count.set(r.scaleMax, (count.get(r.scaleMax) ?? 0) + 1);
  const scaleMax = [...count.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]![0];
  let sum = 0, credits = 0;
  for (const r of rows) { sum += r.credits! * (r.points! / r.scaleMax) * scaleMax; credits += r.credits!; }
  return { gpa: Math.round((sum / credits) * 100) / 100, credits: r2(credits), courses: rows.length, scaleMax };
}

export interface Plan { required: number; reachable: boolean; alreadyMet: boolean }
/** The average points the next `nextCredits` credits must earn so the overall result becomes `target`. */
export function requiredNext(currentGpa: number, doneCredits: number, nextCredits: number, target: number, scaleMax: number): Plan | null {
  if (nextCredits <= 0 || doneCredits < 0) return null;
  const required = Math.round(((target * (doneCredits + nextCredits) - currentGpa * doneCredits) / nextCredits) * 100) / 100;
  return { required: Math.max(0, required), reachable: required <= scaleMax, alreadyMet: required <= 0 };
}

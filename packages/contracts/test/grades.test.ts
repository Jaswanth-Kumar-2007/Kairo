import { describe, expect, it } from 'vitest';
import { courseProgress, gpa, neededOnRemaining, requiredNext, scaleById, type Assessment } from '../src';

const A = (weight: number, score: number | null, maxScore = 100, deletedAt: number | null = null): Assessment => ({
  id: 'a' + Math.random(), schemaVersion: 1, createdAt: 1, updatedAt: 1, rev: 0, deletedAt, lastWriterDeviceId: 'd',
  courseId: 'c', title: 't', kind: 'quiz', weight, score, maxScore,
});

describe('course progress', () => {
  it('weights only what is graded', () => {
    const p = courseProgress([A(20, 18, 20), A(30, 60), A(50, null)]);
    expect(p).toEqual({ gradedWeight: 50, plannedWeight: 100, percent: 72, earned: 36 });
  });
  it('is empty when nothing is graded, and ignores deleted items', () => {
    expect(courseProgress([A(50, null)]).percent).toBeNull();
    expect(courseProgress([A(50, 50, 100, 5)]).plannedWeight).toBe(0);
  });
});

describe('needed on the rest', () => {
  it('computes the average the remaining weight must reach', () => {
    const n = neededOnRemaining([A(50, 60)], 80)!; // 30 secured of 100, 50% left, needs 50 more -> 100%
    expect(n.percent).toBe(100); expect(n.reachable).toBe(true);
    expect(neededOnRemaining([A(50, 60)], 85)!.reachable).toBe(false);
    expect(neededOnRemaining([A(50, 100)], 40)!.secured).toBe(true);
  });
  it('counts unplanned weight as remaining and returns null when all is graded', () => {
    expect(neededOnRemaining([A(20, 20, 20)], 90)!.remainingWeight).toBe(80);
    expect(neededOnRemaining([A(100, 80)], 90)).toBeNull();
  });
});

describe('GPA', () => {
  it('is credit weighted and skips ungraded or zero-credit courses', () => {
    const r = gpa([{ credits: 4, points: 10, scaleMax: 10 }, { credits: 2, points: 7, scaleMax: 10 }, { credits: 3, points: null, scaleMax: 10 }, { credits: 0, points: 10, scaleMax: 10 }, { credits: null, points: 9, scaleMax: 10 }]);
    expect(r).toEqual({ gpa: 9, credits: 6, courses: 2, scaleMax: 10 });
  });
  it('is null with nothing to count and converts mixed scales to the most common', () => {
    expect(gpa([]).gpa).toBeNull();
    const r = gpa([{ credits: 2, points: 8, scaleMax: 10 }, { credits: 2, points: 9, scaleMax: 10 }, { credits: 2, points: 2, scaleMax: 4 }]);
    expect(r.scaleMax).toBe(10); expect(r.gpa).toBe(7.33);
  });
});

describe('failed courses', () => {
  const rows = [{ credits: 4, points: 10, scaleMax: 10 }, { credits: 4, points: 0, scaleMax: 10 }];
  it('count as zero by default and can be left out', () => {
    expect(gpa(rows).gpa).toBe(5);
    expect(gpa(rows, { excludeFailed: true })).toMatchObject({ gpa: 10, credits: 4, courses: 1 });
  });
});

describe('what the next semester needs', () => {
  it('solves for the required average', () => {
    expect(requiredNext(8, 60, 20, 8.5, 10)).toEqual({ required: 10, reachable: true, alreadyMet: false });
    expect(requiredNext(8, 60, 20, 9, 10)!.reachable).toBe(false);
    expect(requiredNext(9, 60, 20, 6, 10)!.alreadyMet).toBe(true);
    expect(requiredNext(8, 60, 0, 9, 10)).toBeNull();
  });
  it('has the expected scale tables', () => {
    const iit = scaleById('iit-bhilai');
    expect(iit.grades.map((g) => [g.label, g.points])).toEqual([['A+', 10], ['A', 10], ['A-', 9], ['B', 8], ['B-', 7], ['C', 6], ['C-', 5], ['D', 4], ['F', 0]]);
    expect(scaleById('nope').id).toBe('iit-bhilai');
    expect(scaleById('four').max).toBe(4);
  });
});

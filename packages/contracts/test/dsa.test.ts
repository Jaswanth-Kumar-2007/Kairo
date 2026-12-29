import { describe, expect, it } from 'vitest';
import { contributionWeeks, questionDetails, questionLink, questionPlatform, solveActivity } from '../src/dsa';
import type { Task } from '../src/schemas';

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: 'question', schemaVersion: 1, title: 'Two Sum', description: '', categoryId: 'learning', subcategory: 'Easy',
    priority: 'medium', status: 'not_started', startAt: null, dueAt: null, estimateMin: null, tags: ['dsa'],
    courseId: null, goalId: null, recurrence: null, seriesId: null, reminderOffsetsMin: [], completedAt: null,
    createdAt: 0, updatedAt: 0, rev: 0, deletedAt: null, lastWriterDeviceId: 'test', ...overrides,
  };
}

describe('DSA tracker', () => {
  it('opens ordinary question links and keeps legacy notes intact', () => {
    const details = questionDetails('https://leetcode.com/problems/two-sum/\n\nTry a hash map.');
    expect(questionPlatform(details.link!)).toBe('LeetCode');
    expect(details.notes).toBe('Try a hash map.');
    expect(questionDetails('Old practice notes')).toEqual({ link: null, notes: 'Old practice notes' });
    expect(questionLink('javascript:alert(1)')).toBeNull();
    expect(questionLink('https://account:secret@example.com/')).toBeNull();
  });

  it('uses local solve dates and ignores reopened, removed and unrelated tasks', () => {
    const recent = Date.parse('2026-12-30T05:30:00Z');
    const before = Date.parse('2026-12-28T20:00:00Z');
    const done = (completedAt: number, overrides: Partial<Task> = {}) => task({ status: 'completed', completedAt, ...overrides });
    const activity = solveActivity([
      done(before), done(before + 1), done(recent),
      done(recent, { status: 'not_started' }), done(recent, { tags: [] }), done(recent, { deletedAt: recent }),
    ], recent + 10, 'Asia/Kolkata');
    expect([...activity.counts]).toEqual([['2026-12-29', 2], ['2026-12-30', 1]]);
    expect(activity).toMatchObject({ solved: 3, activeDays: 2, longest: 2, current: 2 });
    expect(solveActivity([done(recent)], recent + 3 * 86_400_000, 'Asia/Kolkata').current).toBe(0);
    expect(solveActivity([done(recent + 1)], recent, 'Asia/Kolkata').counts.get('2026-12-30')).toBe(1);
  });

  it('keeps every leap day and places January 1 in its Sunday-based column', () => {
    const weeks = contributionWeeks(2024);
    expect(weeks[0]?.slice(0, 3)).toEqual([null, '2024-01-01', '2024-01-02']);
    expect(weeks.flat().filter(Boolean)).toHaveLength(366);
    expect(weeks.flat()).toContain('2024-02-29');
    expect(weeks.at(-1)?.filter(Boolean).at(-1)).toBe('2024-12-31');
  });
});

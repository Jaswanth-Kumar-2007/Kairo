import { describe, expect, it } from 'vitest';
import { BACKUP_VERSION, SCHEMA_VERSION, buildBackup, parseBackup, type Course, type Task } from '../src';

const base = { schemaVersion: SCHEMA_VERSION, createdAt: 1, updatedAt: 1, rev: 0, deletedAt: null, lastWriterDeviceId: 'd' };
const course = (id: string, semesterId: string | null = null): Course => ({ id, semesterId, code: 'CS', name: 'DS', credits: 4, faculty: '', color: '#e0561b', ...base });
const task = (id: string, courseId: string | null): Task => ({ id, title: 't', description: '', categoryId: 'academics', subcategory: '', priority: 'medium', status: 'not_started', startAt: null, dueAt: null, estimateMin: null, tags: [], courseId, goalId: null, recurrence: null, seriesId: null, reminderOffsetsMin: [], completedAt: null, ...base } as Task);

describe('backup', () => {
  it('round-trips: what is exported is what is parsed, deleted items stay out', () => {
    const f = buildBackup({ courses: [course('c1'), { ...course('c2'), deletedAt: 9 }], tasks: [task('t1', 'c1')] }, 'Kairo 2.2.0', 123);
    expect(f.version).toBe(BACKUP_VERSION); expect(f.data.courses).toHaveLength(1);
    const p = parseBackup(JSON.stringify(f));
    expect(p.ok).toBe(true); expect(p.counts.courses).toBe(1); expect(p.counts.tasks).toBe(1); expect(p.problems).toEqual([]); expect(p.repaired).toBe(0);
  });
  it('refuses files that are not backups, are not JSON or come from a newer version', () => {
    expect(parseBackup('hello').fatal).toMatch(/JSON/);
    expect(parseBackup('{"a":1}').fatal).toMatch(/not a Kairo backup/);
    expect(parseBackup(JSON.stringify({ format: 'kairo-backup', version: 99, data: {} })).fatal).toMatch(/newer/);
  });
  it('skips invalid and duplicate entries and says why, keeping the good ones', () => {
    const f = buildBackup({ courses: [course('c1')] }, 'x');
    (f.data.courses as unknown[]).push({ id: 'bad', name: '' }, course('c1'));
    const p = parseBackup(JSON.stringify(f));
    expect(p.counts.courses).toBe(1); expect(p.problems).toHaveLength(2); expect(p.problems.join(' ')).toContain('duplicate');
  });
  it('clears references to items that are not in the file instead of leaving broken links', () => {
    const f = buildBackup({ courses: [course('c1', 'gone-semester')], tasks: [task('t1', 'gone-course')] }, 'x');
    const p = parseBackup(JSON.stringify(f));
    expect(p.repaired).toBe(2);
    expect(p.docs.courses[0]!.semesterId).toBeNull(); expect(p.docs.tasks[0]!.courseId).toBeNull();
  });
  it('drops grades whose course is missing (they cannot be shown without it)', () => {
    const grade = { id: 'g1', courseId: 'missing', label: 'A', points: 10, scaleMax: 10, ...base };
    const f = buildBackup({ finalGrades: [grade] } as never, 'x');
    const p = parseBackup(JSON.stringify(f));
    expect(p.counts.finalGrades).toBe(0); expect(p.problems.join(' ')).toContain('skipped');
  });
});

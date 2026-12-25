import { describe, expect, it } from 'vitest';
import { normalizeAssistantReply } from '../src/assistant';

const ctx = { tasks: [{ id: 't1', title: 'Lab report', dueLocal: null, dueDay: null, priority: 'high', status: 'not_started', course: null }] };

describe('normalizeAssistantReply', () => {
  it('accepts valid proposals', () => {
    const r = normalizeAssistantReply({ reply: 'Done.',
      completeTasks: [{ taskId: 't1' }], rescheduleTasks: [{ taskId: 't1', dueLocal: '2026-12-28T09:00' }],
      newTasks: [{ title: 'Submit form', dueLocal: '2026-12-26T17:00', priority: 'urgent', notes: 'n' }],
      newNotes: [{ title: 'Idea', body: 'text' }] }, ctx);
    expect(r.warnings).toEqual([]);
    expect(r.actions.map((a) => a.type)).toEqual(['complete_task', 'reschedule_task', 'create_task', 'create_note']);
    expect(r.actions[0]).toMatchObject({ title: 'Lab report' }); // title comes from our data, not the model
  });
  it('never trusts the model: unknown ids, bad dates and junk are dropped with a reason', () => {
    const r = normalizeAssistantReply({ reply: 'x',
      completeTasks: [{ taskId: 'ghost' }, 'junk', null],
      rescheduleTasks: [{ taskId: 't1', dueLocal: 'soon' }, { taskId: 'ghost', dueLocal: '2026-12-28T09:00' }],
      newTasks: [{ title: 'Bad date', dueLocal: '2026-02-31T10:00' }, { title: 'Bad format', dueLocal: 'tomorrow' }, { title: '' }],
      newNotes: [{ title: 'only title', body: '' }] }, ctx);
    expect(r.actions).toEqual([]);
    expect(r.warnings.length).toBe(7);
  });
  it('defaults priority, allows no date, caps the number of actions, survives garbage', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ title: `T${i}`, dueLocal: '', priority: 'whatever', notes: '' }));
    const r = normalizeAssistantReply({ reply: 'ok', newTasks: many }, ctx);
    expect(r.actions).toHaveLength(6);
    expect(r.actions[0]).toMatchObject({ priority: 'medium', dueLocal: null });
    expect(r.warnings.some((w) => /first 6/.test(w))).toBe(true);
    expect(normalizeAssistantReply(null, ctx).reply).toMatch(/could not/);
    expect(normalizeAssistantReply('string', ctx).actions).toEqual([]);
    expect(normalizeAssistantReply({ reply: 'hi', newTasks: 'not a list' }, ctx).actions).toEqual([]);
  });
});

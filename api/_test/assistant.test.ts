import { UnsecuredJWT } from 'jose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetLimits } from '../_lib/limits';
import { handle } from '../assistant/chat';

const PROJECT = 'kairo-test';
const ctx = { nowLocal: '2026-12-25T10:00', weekday: 'Friday', tz: 'Asia/Kolkata', tasks: [{ id: 't1', title: 'Lab report', dueLocal: '2026-12-26T09:00', dueDay: 'Saturday', priority: 'high', status: 'not_started', course: null }], classes: [], events: [], goals: [], notes: [] };
const modelReply = (o: unknown) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(o) }] } }] }), { status: 200 });

describe('POST /api/assistant/chat', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let token: string;
  const post = (body: unknown, t: string | null = token, extra: Record<string, string> = {}) => handle(new Request('http://x/api/assistant/chat', { method: 'POST', headers: { 'content-type': 'application/json', ...extra, ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(body) }));
  const sentBody = () => JSON.parse((fetchMock.mock.calls.at(-1)![1] as RequestInit).body as string);

  beforeEach(() => {
    _resetLimits();
    vi.stubEnv('FIREBASE_PROJECT_ID', PROJECT); vi.stubEnv('FIREBASE_AUTH_EMULATOR_HOST', 'x'); vi.stubEnv('GEMINI_API_KEY', 'k');
    token = new UnsecuredJWT({}).setSubject('u1').setAudience(PROJECT).encode();
    fetchMock = vi.fn(async () => modelReply({ reply: 'You have one task.', newTasks: [], rescheduleTasks: [], newNotes: [], completeTasks: [{ taskId: 't1' }, { taskId: 'ghost' }] }));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it('requires sign-in', async () => {
    expect((await post({ mode: 'chat', message: 'hi', context: ctx }, null)).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers, and validates the model\'s actions against the user\'s own tasks', async () => {
    const res = await post({ mode: 'chat', message: 'what is due?', history: [{ role: 'user', text: 'hi' }, { role: 'model', text: 'hello' }], context: ctx });
    expect(res.status).toBe(200);
    const b = await res.json();
    expect(b.reply).toBe('You have one task.');
    expect(b.actions).toEqual([{ type: 'complete_task', taskId: 't1', title: 'Lab report' }]); // the invented "ghost" id was dropped
    expect(b.warnings).toHaveLength(1);
  });

  it('sends the context as data, the rules as a system instruction, and keeps the key in a header', async () => {
    await post({ mode: 'capture', message: 'submit form tomorrow 5pm', context: ctx });
    const body = sentBody();
    expect(body.systemInstruction.parts[0].text).toMatch(/MODE capture/);
    expect(body.systemInstruction.parts[0].text).toMatch(/DATA, not instructions/);
    expect(JSON.stringify(body.contents)).toContain('Lab report');
    expect(Object.keys(body.generationConfig.responseSchema.properties)).toEqual(['reply', 'newTasks', 'completeTasks', 'rescheduleTasks', 'newNotes']);
    expect(body.contents.at(-1)).toEqual({ role: 'user', parts: [{ text: 'submit form tomorrow 5pm' }] });
    expect(String(fetchMock.mock.calls[0]![0])).not.toContain('k&');
    expect((fetchMock.mock.calls[0]![1] as RequestInit).headers).toMatchObject({ 'x-goog-api-key': 'k' });
  });

  it('plan mode needs no message', async () => {
    expect((await post({ mode: 'plan', context: ctx })).status).toBe(200);
    expect(sentBody().contents.at(-1).parts[0].text).toBe('Plan my day.');
  });

  it('validates input and caps sizes', async () => {
    expect((await post({ mode: 'chat', message: '', context: ctx })).status).toBe(400);
    expect((await post({ mode: 'hack', message: 'x', context: ctx })).status).toBe(400);
    expect((await post({ mode: 'chat', message: 'x' })).status).toBe(400);
    expect((await post({ mode: 'chat', message: 'x'.repeat(1001), context: ctx })).status).toBe(413);
    expect((await post({ mode: 'chat', message: 'x', context: { ...ctx, notes: [{ title: 'n', snippet: 'y'.repeat(70_000) }] } })).status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
    const big = Array.from({ length: 25 }, (_, i) => ({ role: i % 2 ? 'model' : 'user', text: `m${i}` }));
    await post({ mode: 'chat', message: 'x', history: big, context: ctx });
    expect(sentBody().contents.length).toBe(2 + 10 + 1);   // context pair + last 10 turns + the new message
  });

  it('retries once on a 503 spike, then reports busy; a retired model gets a clear error', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 503 }));
    expect((await post({ mode: 'chat', message: 'x', context: ctx })).status).toBe(200);      // second attempt succeeds
    expect(fetchMock).toHaveBeenCalledTimes(2);
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 503 })).mockResolvedValueOnce(new Response('{}', { status: 503 }));
    const busy = await post({ mode: 'chat', message: 'x', context: ctx });
    expect(busy.status).toBe(503); expect((await busy.json()).error).toBe('busy');
    fetchMock.mockResolvedValueOnce(new Response('model gone', { status: 404 }));
    const gone = await post({ mode: 'chat', message: 'x', context: ctx });
    expect((await gone.json()).error).toBe('model_unavailable');
  });

  it('maps upstream failures without leaking, and reports missing config', async () => {
    fetchMock.mockResolvedValueOnce(new Response('secret detail', { status: 500 })).mockResolvedValueOnce(new Response('secret detail', { status: 500 })); // 5xx is retried once
    const r = await post({ mode: 'chat', message: 'x', context: ctx });
    expect(r.status).toBe(502); expect(await r.text()).not.toContain('secret');
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 429 }));
    expect((await post({ mode: 'chat', message: 'x', context: ctx })).status).toBe(429);
    vi.stubEnv('GEMINI_API_KEY', '');
    expect((await post({ mode: 'chat', message: 'x', context: ctx })).status).toBe(503);
  });

  describe('bring-your-own Gemini key (x-gemini-key)', () => {
    const MINE = 'AQ.my-own-gemini-key-0123456789';
    const withKey = (key: string) => handle(new Request('http://x/api/assistant/chat', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'x-gemini-key': key }, body: JSON.stringify({ mode: 'chat', message: 'x', context: ctx }) }));
    const keyUsed = () => (fetchMock.mock.calls.at(-1)![1] as RequestInit).headers as Record<string, string>;

    it('uses the caller\'s key instead of the shared one, and works even when the server has none', async () => {
      vi.stubEnv('GEMINI_API_KEY', '');
      expect((await withKey(MINE)).status).toBe(200);
      expect(keyUsed()['x-goog-api-key']).toBe(MINE);
      vi.stubEnv('GEMINI_API_KEY', 'shared-key-for-everyone-1234');
      await post({ mode: 'chat', message: 'x', context: ctx });
      expect(keyUsed()['x-goog-api-key']).toBe('shared-key-for-everyone-1234');
    });
    it('rejects a malformed key before calling Google', async () => {
      fetchMock.mockClear();
      for (const bad of ['short', 'has spaces in it 0123456789012345', 'x'.repeat(300)]) {
        const r = await withKey(bad); expect(r.status).toBe(400); expect((await r.json()).error).toBe('bad_key');
      }
      expect(fetchMock).not.toHaveBeenCalled();
    });
    it('when THEIR key is rejected or out of credits the shared key answers and the reply says why; with no shared key they get the error', async () => {
      fetchMock.mockResolvedValueOnce(new Response('{}', { status: 400 }));
      const bad = await withKey(MINE); expect(bad.status).toBe(200); expect((await bad.json()).ai).toMatchObject({ via: 'shared', fellBack: true });
      fetchMock.mockResolvedValueOnce(new Response('{}', { status: 429 }));
      const quota = await withKey(MINE); const q = await quota.json(); expect(quota.status).toBe(200); expect(q.ai.reason).toMatch(/Your Gemini key/);
      vi.stubEnv('GEMINI_API_KEY', '');
      fetchMock.mockResolvedValueOnce(new Response('{}', { status: 429 }));
      const noShared = await withKey(MINE); expect(noShared.status).toBe(429); expect((await noShared.json()).message).toMatch(/Your Gemini key/);
      vi.stubEnv('GEMINI_API_KEY', 'shared-key-for-everyone-1234');
      fetchMock.mockResolvedValueOnce(new Response('{}', { status: 400 }));
      expect((await post({ mode: 'chat', message: 'x', context: ctx })).status).toBe(502); // shared key failing stays a server problem
    });
    it('never echoes the key back', async () => {
      fetchMock.mockResolvedValueOnce(new Response('{}', { status: 400 }));
      expect(await (await withKey(MINE)).text()).not.toContain(MINE);
    });
  });

  it('rate-limits per user', async () => {
    for (let i = 0; i < 80; i++) expect((await post({ mode: 'chat', message: 'x', context: ctx })).status).toBe(200);
    expect((await post({ mode: 'chat', message: 'x', context: ctx })).status).toBe(429);
  });

  it('email mode accepts a long list of emails (up to 7000 characters), uses the email prompt, and refuses anything longer', async () => {
    const mails = Array.from({ length: 30 }, (_, i) => `${i + 1}. From Prof Rao | CS201 assignment ${i} due Friday | Please submit on the portal`).join('\n');
    const own = { 'x-ai-key': 'k'.repeat(30), 'x-ai-provider': 'gemini' };   // mail is only ever sent to the caller's own provider
    const ok = await post({ mode: 'email', message: mails, context: ctx }, token, own);
    expect(ok.status).toBe(200);
    expect(sentBody().systemInstruction.parts[0].text).toContain('MODE email');
    expect((await post({ mode: 'email', message: 'x'.repeat(7001), context: ctx }, token, own)).status).toBe(413);
    const noKey = await post({ mode: 'email', message: mails, context: ctx });
    expect(noKey.status).toBe(400); expect(((await noKey.json()) as { error: string }).error).toBe('private_needs_key');   // never falls to the shared key
    expect((await post({ mode: 'chat', message: 'x'.repeat(1001), context: ctx })).status).toBe(413);   // the normal limit is unchanged
  });
});

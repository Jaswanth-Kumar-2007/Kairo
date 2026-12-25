import { UnsecuredJWT } from 'jose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetLimits } from '../_lib/limits';
import { parseJsonLoose, resolveAi } from '../_lib/ai';
import { handle as chat } from '../assistant/chat';

const PROJECT = 'kairo-test';
const tok = () => new UnsecuredJWT({}).setSubject('u1').setAudience(PROJECT).encode();
const ctx = { nowLocal: '2026-12-25T10:00', weekday: 'Friday', tz: 'Asia/Kolkata', tasks: [], classes: [], events: [], goals: [], notes: [] };
const REPLY = { reply: 'hello', newTasks: [], completeTasks: [], rescheduleTasks: [], newNotes: [] };
const post = (headers: Record<string, string> = {}) => chat(new Request('http://x/api/assistant/chat', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${tok()}`, ...headers }, body: JSON.stringify({ mode: 'chat', message: 'hi', context: ctx }) }));
const gemini = (text: unknown) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(text) }] } }] }), { status: 200 });
const KEY = 'k'.repeat(30);

describe('resolveAi', () => {
  it('reads provider, model and key; accepts the older Gemini header; rejects junk', () => {
    const r = (h: Record<string, string>) => resolveAi(new Request('http://x', { headers: h }), { GEMINI_API_KEY: 'shared-key-value-123456' });
    expect(r({ 'x-ai-provider': 'openai', 'x-ai-model': 'gpt-4o', 'x-ai-key': KEY }).user).toEqual({ provider: 'openai', model: 'gpt-4o', apiKey: KEY });
    expect(r({ 'x-ai-key': KEY, 'x-ai-provider': 'anthropic' }).user?.model).toBe('claude-haiku-5-5');
    expect(r({ 'x-gemini-key': KEY }).user?.provider).toBe('gemini');
    expect(r({}).user).toBeUndefined();
    expect(r({}).shared?.apiKey).toBe('shared-key-value-123456');
    expect(() => r({ 'x-ai-key': KEY, 'x-ai-provider': 'evil' })).toThrowError(expect.objectContaining({ status: 400 }));
    expect(() => r({ 'x-ai-key': 'short' })).toThrowError(expect.objectContaining({ status: 400 }));
    expect(() => r({ 'x-ai-key': KEY, 'x-ai-model': 'bad model;rm -rf' })).toThrowError(expect.objectContaining({ status: 400 }));
  });
  it('strict mode drops the shared key; private mode never uses it and needs the caller\'s own key', () => {
    const r = (h: Record<string, string>) => resolveAi(new Request('http://x', { headers: h }), { GEMINI_API_KEY: 'shared-key-value-123456' });
    expect(r({ 'x-ai-key': KEY, 'x-ai-strict': '1' }).shared).toBeUndefined();
    expect(r({ 'x-ai-strict': '1' }).shared?.apiKey).toBe('shared-key-value-123456');   // strict without a key of one's own changes nothing
    expect(r({ 'x-ai-key': KEY, 'x-ai-private': '1' }).shared).toBeUndefined();
    expect(() => r({ 'x-ai-private': '1' })).toThrowError(expect.objectContaining({ status: 400, code: 'private_needs_key' }));
  });
  it('parses JSON wrapped in prose or a fence', () => {
    expect(parseJsonLoose('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonLoose('Sure! {"a":1} hope that helps')).toEqual({ a: 1 });
    expect(() => parseJsonLoose('no json')).toThrowError(expect.objectContaining({ code: 'bad_json' }));
  });
});

describe('assistant with the user\'s own AI first and the shared key as backup', () => {
  let calls: string[];
  let impl: (url: string, init: RequestInit) => Response | Promise<Response>;
  beforeEach(() => {
    _resetLimits(); calls = [];
    vi.stubEnv('FIREBASE_PROJECT_ID', PROJECT); vi.stubEnv('FIREBASE_AUTH_EMULATOR_HOST', 'x'); vi.stubEnv('GEMINI_API_KEY', 'shared-key-value-123456'); vi.stubEnv('GEMINI_MODEL', 'gemini-shared');
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => { calls.push(String(url)); return impl(String(url), init); }));
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it('uses OpenAI with the chosen model and key, and never touches the shared key when it works', async () => {
    let seen: { model?: string; auth?: string } = {};
    impl = (url, init) => { seen = { model: JSON.parse(String(init.body)).model, auth: (init.headers as Record<string, string>).authorization }; return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(REPLY) } }] }), { status: 200 }); };
    const res = await post({ 'x-ai-provider': 'openai', 'x-ai-model': 'gpt-4o', 'x-ai-key': KEY });
    const j = await res.json();
    expect(res.status).toBe(200); expect(j.reply).toBe('hello');
    expect(j.ai).toMatchObject({ via: 'user', provider: 'openai', model: 'gpt-4o', fellBack: false });
    expect(calls).toEqual(['https://api.openai.com/v1/chat/completions']);
    expect(seen).toEqual({ model: 'gpt-4o', auth: `Bearer ${KEY}` });
  });
  it('uses Anthropic with its own headers and reads fenced JSON', async () => {
    let hdr: Record<string, string> = {};
    impl = (_u, init) => { hdr = init.headers as Record<string, string>; return new Response(JSON.stringify({ content: [{ type: 'text', text: '```json\n' + JSON.stringify(REPLY) + '\n```' }] }), { status: 200 }); };
    const j = await (await post({ 'x-ai-provider': 'anthropic', 'x-ai-key': KEY })).json();
    expect(j.reply).toBe('hello'); expect(j.ai).toMatchObject({ via: 'user', provider: 'anthropic', model: 'claude-haiku-5-5' });
    expect(calls).toEqual(['https://api.anthropic.com/v1/messages']);
    expect(hdr['x-api-key']).toBe(KEY); expect(hdr['anthropic-version']).toBeTruthy();
  });
  it.each([[401, 'bad_key'], [429, 'quota'], [500, 'upstream_error'], [404, 'model']])('falls back to the shared Gemini key when the own provider answers %i, and says why', async (status) => {
    impl = (url) => url.startsWith('https://generativelanguage') ? gemini(REPLY) : new Response('{}', { status });
    const res = await post({ 'x-ai-provider': 'groq', 'x-ai-key': KEY });
    const j = await res.json();
    expect(res.status).toBe(200); expect(j.reply).toBe('hello');
    expect(j.ai).toMatchObject({ via: 'shared', provider: 'gemini', model: 'gemini-shared', fellBack: true });
    expect(j.ai.reason).toMatch(/Groq/);
    expect(calls[0]).toBe('https://api.groq.com/openai/v1/chat/completions'); expect(calls.at(-1)).toContain('generativelanguage.googleapis.com');
  });
  it('falls back when the user\'s own Gemini key fails, and when the answer is not JSON', async () => {
    impl = (url, init) => url.includes('generativelanguage') && (init.headers as Record<string, string>)['x-goog-api-key'] === KEY ? new Response('{}', { status: 429 }) : gemini(REPLY);
    expect((await (await post({ 'x-gemini-key': KEY })).json()).ai).toMatchObject({ via: 'shared', fellBack: true });
    impl = (url) => url.startsWith('https://api.openai') ? new Response(JSON.stringify({ choices: [{ message: { content: 'sorry, I cannot' } }] }), { status: 200 }) : gemini(REPLY);
    expect((await (await post({ 'x-ai-provider': 'openai', 'x-ai-key': KEY })).json()).ai).toMatchObject({ via: 'shared', fellBack: true });
  });
  it('reports the error when there is no shared key to fall back on, and when both fail', async () => {
    impl = () => new Response('{}', { status: 401 });
    vi.stubEnv('GEMINI_API_KEY', '');
    const none = await post({ 'x-ai-provider': 'openai', 'x-ai-key': KEY });
    expect(none.status).toBe(400); expect((await none.json()).error).toBe('bad_key');
    vi.stubEnv('GEMINI_API_KEY', 'shared-key-value-123456');
    const both = await post({ 'x-ai-provider': 'openai', 'x-ai-key': KEY });
    expect(both.status).toBeGreaterThanOrEqual(400); // shared Gemini also answered 401 in this stub
  });
  it('does not retry the shared key after a safety refusal, and never contacts a host the client names', async () => {
    impl = (url) => url.includes('generativelanguage') ? new Response(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } }), { status: 200 }) : new Response('{}', { status: 200 });
    expect((await post({ 'x-gemini-key': KEY })).status).toBe(422);
    expect(calls).toHaveLength(1);
    calls.length = 0;
    await post({ 'x-ai-provider': 'openai', 'x-ai-key': KEY, 'x-ai-base': 'https://evil.example' });
    expect(calls.every((c) => /^https:\/\/(api\.openai\.com|generativelanguage\.googleapis\.com)\//.test(c))).toBe(true);
  });
});

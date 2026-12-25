import { UnsecuredJWT } from 'jose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetLimits } from '../_lib/limits';
import { listModels } from '../_lib/ai';
import { handle as models } from '../ai/models';
import { handle as test } from '../ai/test';

const tok = () => new UnsecuredJWT({}).setSubject('u1').setAudience('kairo-test').encode();
const KEY = 'k'.repeat(30);
const call = (h: (r: Request) => Promise<Response>, headers: Record<string, string>) => h(new Request('http://x/api/ai', { method: 'POST', headers: { authorization: `Bearer ${tok()}`, ...headers } }));
const reply = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

describe('model list and key test', () => {
  beforeEach(() => { _resetLimits(); vi.stubEnv('FIREBASE_PROJECT_ID', 'kairo-test'); vi.stubEnv('FIREBASE_AUTH_EMULATOR_HOST', 'x'); });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it('lists Gemini models that can generate text, with the key in a header and not in the address', async () => {
    const f = vi.fn(async () => reply({ models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }, { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] }] }));
    expect(await listModels({ provider: 'gemini', apiKey: KEY }, f as never)).toEqual(['gemini-2.5-flash']);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain(KEY); expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(KEY);
  });
  it('lists NVIDIA Nemotron and OpenAI-style models, drops embedding and audio models, sorts, de-duplicates', async () => {
    const f = vi.fn(async () => reply({ data: [{ id: 'nvidia/nemotron-3.5-lightning-30b-a3b' }, { id: 'nvidia/nv-embedqa-e5-v5' }, { id: 'meta/llama-3.1-8b-instruct' }, { id: 'meta/llama-3.1-8b-instruct' }, { id: 'whisper-1' }, { id: 'gemini-2.5-flash-image' }, { id: 'nvidia/llama-3.1-nemotron-safety-guard-8b-v3' }] }));
    const out = await listModels({ provider: 'nvidia', apiKey: KEY }, f as never);
    expect(out).toEqual(['meta/llama-3.1-8b-instruct', 'nvidia/nemotron-3.5-lightning-30b-a3b']);
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe('https://integrate.api.nvidia.com/v1/models');
  });
  it('maps a rejected key, a retired model (HTTP 410) and a missing key to clear errors', async () => {
    await expect(listModels({ provider: 'nvidia', apiKey: KEY }, (async () => reply({}, 410)) as never)).rejects.toMatchObject({ code: 'model_unavailable' });
    await expect(listModels({ provider: 'openai', apiKey: KEY }, (async () => reply({}, 401)) as never)).rejects.toMatchObject({ code: 'bad_key' });
    vi.stubGlobal('fetch', vi.fn());
    const r = await call(models, {});
    expect(r.status).toBe(400);
    expect((await r.json()).error).toBe('bad_key');
  });
  it('the endpoint returns the list for the chosen provider', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply({ data: [{ id: 'gpt-4o-mini' }] })));
    const r = await call(models, { 'x-ai-provider': 'openai', 'x-ai-key': KEY });
    expect(await r.json()).toEqual({ provider: 'openai', models: ['gpt-4o-mini'] });
  });
  it('key test uses only the user\'s own provider and never falls back; success reports provider and model', async () => {
    const f = vi.fn(async () => reply({ choices: [{ message: { content: '{"ok":true}' } }] }));
    vi.stubGlobal('fetch', f);
    vi.stubEnv('GEMINI_API_KEY', 'shared-key-value-123456');
    const ok = await call(test, { 'x-ai-provider': 'nvidia', 'x-ai-model': 'nvidia/nemotron-3.5-lightning-30b-a3b', 'x-ai-key': KEY });
    const body = await ok.json();
    expect(body).toMatchObject({ ok: true, provider: 'nvidia', model: 'nvidia/nemotron-3.5-lightning-30b-a3b' });
    expect(String((f.mock.calls[0] as unknown as [string])[0])).toContain('integrate.api.nvidia.com');
    f.mockImplementation(async () => reply({}, 401));
    const bad = await call(test, { 'x-ai-provider': 'openai', 'x-ai-key': KEY });
    expect(bad.status).toBe(400); expect((await bad.json()).error).toBe('bad_key');
    expect(f.mock.calls.every((c) => !String((c as unknown as [string])[0]).includes('generativelanguage'))).toBe(true);
  });
  it('needs a signed-in user', async () => {
    expect((await models(new Request('http://x', { method: 'POST' }))).status).toBe(401);
  });
});

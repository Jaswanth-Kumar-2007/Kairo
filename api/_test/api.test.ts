import { SignJWT, UnsecuredJWT, generateKeyPair, type KeyLike } from 'jose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { verifyIdToken } from '../_lib/auth';
import { _resetLimits } from '../_lib/limits';
import { handle as extract } from '../schedule/extract';
import { handle as health } from '../health';

const PROJECT = 'kairo-test';

describe('verifyIdToken (real signatures)', () => {
  it('accepts a valid token and rejects forged/expired/mis-targeted ones', async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const other = await generateKeyPair('RS256');
    const resolver = async () => publicKey;
    const mk = (key: KeyLike, o: { aud?: string; iss?: string; exp?: string | number; sub?: string } = {}) =>
      new SignJWT({}).setProtectedHeader({ alg: 'RS256', kid: 'k' }).setSubject(o.sub ?? 'user1').setAudience(o.aud ?? PROJECT)
        .setIssuer(o.iss ?? `https://securetoken.google.com/${PROJECT}`).setIssuedAt().setExpirationTime(o.exp ?? '1h').sign(key);

    await expect(verifyIdToken(await mk(privateKey), { projectId: PROJECT, keyResolver: resolver })).resolves.toBe('user1');
    for (const bad of [
      await mk(other.privateKey),                       // signed with a different key
      await mk(privateKey, { aud: 'orbit-assistant' }), // token for another Firebase project
      await mk(privateKey, { iss: 'https://evil.example' }),
      await mk(privateKey, { exp: Math.floor(Date.now() / 1000) - 60 }),
      await mk(privateKey, { sub: '' }),
      'not.a.jwt',
    ]) await expect(verifyIdToken(bad, { projectId: PROJECT, keyResolver: resolver })).rejects.toMatchObject({ status: 401 });
  });
  it('rejects an unsigned token when emulator mode is off', async () => {
    const t = new UnsecuredJWT({}).setSubject('u').setAudience(PROJECT).encode();
    await expect(verifyIdToken(t, { projectId: PROJECT })).rejects.toMatchObject({ status: 401 });
  });
});

const goodModelReply = { candidates: [{ content: { parts: [{ text: JSON.stringify({ classes: [
  { courseCode: 'CS101', courseName: 'Intro', kind: 'lecture', weekday: 'Monday', start: '09:00', end: '10:00', room: 'L1', faculty: '' },
  { courseName: 'Broken', weekday: 'Monday', start: '', end: '' },
] }) }] } }] };

function req(body: unknown, token: string | null = 'ok', method = 'POST') {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  return new Request('http://x/api/schedule/extract', { method, headers, body: method === 'POST' ? JSON.stringify(body) : undefined });
}

describe('POST /api/schedule/extract', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let token: string;
  beforeEach(() => {
    _resetLimits();
    vi.stubEnv('FIREBASE_PROJECT_ID', PROJECT);
    vi.stubEnv('FIREBASE_AUTH_EMULATOR_HOST', 'localhost:9099');
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    token = new UnsecuredJWT({}).setSubject('u1').setAudience(PROJECT).encode();
    fetchMock = vi.fn(async () => new Response(JSON.stringify(goodModelReply), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it('requires sign-in', async () => {
    expect((await extract(req({ text: 'x' }, null))).status).toBe(401);
    expect((await extract(req({ text: 'x' }, 'garbage'))).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('returns normalised classes and warnings, sending the key only as a header', async () => {
    const res = await extract(req({ mimeType: 'image/png', dataBase64: 'aGVsbG8=' }, token));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.classes).toHaveLength(1);
    expect(body.warnings).toHaveLength(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).not.toContain('test-key');
    expect((init as RequestInit).headers).toMatchObject({ 'x-goog-api-key': 'test-key' });
  });
  it('validates input', async () => {
    expect((await extract(req({}, token))).status).toBe(400);
    expect((await extract(req({ mimeType: 'text/html', dataBase64: 'aGVsbG8=' }, token))).status).toBe(415);
    expect((await extract(req({ mimeType: 'image/png', dataBase64: 'a'.repeat(4_000_001) }, token))).status).toBe(413);
    expect((await extract(req({ mimeType: 'image/png', dataBase64: '<script>' }, token))).status).toBe(400);
    expect((await extract(req({ text: 'x'.repeat(20_001) }, token))).status).toBe(413);
    expect((await extract(req({ text: 'x' }, token, 'GET'))).status).toBe(405);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('says so when the key is not configured', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    const res = await extract(req({ text: 'Mon 9-10 Maths' }, token));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe('not_configured');
  });
  it('maps upstream failures without leaking upstream content', async () => {
    fetchMock.mockResolvedValueOnce(new Response('secret upstream detail', { status: 429 }));
    let res = await extract(req({ text: 'a' }, token));
    expect(res.status).toBe(429);
    fetchMock.mockResolvedValueOnce(new Response('secret upstream detail', { status: 500 })).mockResolvedValueOnce(new Response('secret upstream detail', { status: 500 })); // 5xx is retried once
    res = await extract(req({ text: 'a' }, token));
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain('secret');
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'not json' }] } }] }), { status: 200 }));
    expect((await extract(req({ text: 'a' }, token))).status).toBe(502);
    fetchMock.mockRejectedValueOnce(new Error('network'));
    expect((await extract(req({ text: 'a' }, token))).status).toBe(504);
  });
  it('rate-limits per user', async () => {
    for (let i = 0; i < 15; i++) expect((await extract(req({ text: 'a' }, token))).status).toBe(200);
    expect((await extract(req({ text: 'a' }, token))).status).toBe(429);
  });
  it('answers CORS preflight', async () => {
    const res = await extract(new Request('http://x', { method: 'OPTIONS' }));
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-headers')).toContain('authorization');
  });
});

describe('GET /api/health', () => {
  it('reports booleans only', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'super-secret');
    const text = await (await health(new Request('http://x/api/health'))).text();
    expect(JSON.parse(text).configured.gemini).toBe(true);
    expect(text).not.toContain('super-secret');
    vi.unstubAllEnvs();
  });
});

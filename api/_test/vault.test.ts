import { UnsecuredJWT } from 'jose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetLimits } from '../_lib/limits';
import { ownedPath, safeName } from '../_lib/supabase';
import { handle as upload } from '../vault/upload-url';
import { handle as download } from '../vault/download-url';
import { handle as remove } from '../vault/delete';

const PROJECT = 'kairo-test';
const tokenFor = (uid: string) => new UnsecuredJWT({}).setSubject(uid).setAudience(PROJECT).encode();
const post = (body: unknown, token: string | null) => new Request('http://x/api/vault', { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });

describe('path safety', () => {
  it('only accepts <uid>/<simple name>', () => {
    expect(ownedPath('u1', 'u1/abc-file.pdf')).toBe('u1/abc-file.pdf');
    for (const bad of ['u2/x.pdf', 'u1/../u2/x.pdf', 'u1/a/b.pdf', 'u1/', '/u1/x', 'u1/a b.pdf', 'u1/..', 'u1/a..b', '', null, 5, 'u1/%2e%2e']) {
      expect(() => ownedPath('u1', bad), String(bad)).toThrowError(expect.objectContaining({ status: 403 }));
    }
  });
  it('sanitises file names', () => {
    expect(safeName('My Notes (final).pdf')).toBe('My_Notes_final_.pdf');
    expect(safeName('../../etc/passwd')).toBe('etc_passwd');
    expect(safeName('....')).toBe('file');
    expect(safeName('x'.repeat(300)).length).toBe(80);
  });
});

describe('vault endpoints', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let used = 0;
  beforeEach(() => {
    _resetLimits(); used = 0;
    vi.stubEnv('FIREBASE_PROJECT_ID', PROJECT);
    vi.stubEnv('FIREBASE_AUTH_EMULATOR_HOST', 'x');
    vi.stubEnv('SUPABASE_URL', 'https://proj.supabase.co');
    vi.stubEnv('SUPABASE_SECRET_KEY', 'sb_secret_test');
    vi.stubEnv('SUPABASE_BUCKET', 'kairo-files');
    fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const u = String(url);
      // Real Supabase answers 400 to a JSON content-type with no body (found by the live test).
      const h = (init?.headers ?? {}) as Record<string, string>;
      if (h['content-type'] && !init?.body) return new Response('{"error":"empty body"}', { status: 400 });
      if (u.includes('/object/list/')) return new Response(JSON.stringify([{ metadata: { size: used } }]), { status: 200 });
      if (u.includes('/object/upload/sign/')) return new Response(JSON.stringify({ url: '/object/upload/sign/kairo-files/p?token=T' }), { status: 200 });
      if (u.includes('/object/sign/')) return new Response(JSON.stringify({ signedURL: '/object/sign/kairo-files/p?token=D' }), { status: 200 });
      if (init?.method === 'DELETE') return new Response('{}', { status: 200 });
      return new Response('nope', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it('requires sign-in on all three', async () => {
    for (const h of [upload, download, remove]) expect((await h(post({}, null))).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('issues a signed upload URL inside the caller’s own folder', async () => {
    const res = await upload(post({ name: 'My Notes.pdf', mimeType: 'application/pdf', sizeBytes: 1000 }, tokenFor('u1')));
    expect(res.status).toBe(200);
    const b = await res.json();
    expect(b.path).toMatch(/^u1\/[0-9a-f]{12}-My_Notes\.pdf$/);
    expect(b.uploadUrl).toBe('https://proj.supabase.co/storage/v1/object/upload/sign/kairo-files/p?token=T');
    const signCall = fetchMock.mock.calls.find((c) => String(c[0]).includes('/upload/sign/'))!;
    expect(String(signCall[0])).toContain(`/kairo-files/${b.path}`);
    expect((signCall[1] as RequestInit).headers).toMatchObject({ apikey: 'sb_secret_test' });
  });

  it('enforces type, size and quota', async () => {
    const t = tokenFor('u1');
    expect((await upload(post({ name: 'a.exe', mimeType: 'application/x-msdownload', sizeBytes: 5 }, t))).status).toBe(415);
    expect((await upload(post({ name: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 12_000_001 }, t))).status).toBe(413);
    expect((await upload(post({ name: 'a.pdf', mimeType: 'application/pdf', sizeBytes: -1 }, t))).status).toBe(400);
    expect((await upload(post({ mimeType: 'application/pdf', sizeBytes: 1 }, t))).status).toBe(400);
    used = 49_500_000;
    const full = await upload(post({ name: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 600_000 }, t));
    expect(full.status).toBe(413);
    expect((await full.json()).error).toBe('quota');
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes('/upload/sign/'))).toBe(false);
  });

  it('download and delete refuse other users’ files and traversal, never touching storage', async () => {
    const t = tokenFor('u1');
    for (const h of [download, remove]) {
      for (const path of ['u2/secret.pdf', 'u1/../u2/secret.pdf', 'u2/../u1/x', 'u1/a/b']) {
        expect((await h(post({ path }, t))).status, path).toBe(403);
      }
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('signs and deletes the caller’s own file', async () => {
    const t = tokenFor('u1');
    const d = await download(post({ path: 'u1/abc-x.pdf' }, t));
    expect((await d.json()).url).toBe('https://proj.supabase.co/storage/v1/object/sign/kairo-files/p?token=D');
    expect((await remove(post({ path: 'u1/abc-x.pdf' }, t))).status).toBe(200);
    expect(fetchMock.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'DELETE' && String(c[0]).endsWith('/kairo-files/u1/abc-x.pdf'))).toBe(true);
  });

  it('deleting a file that is already gone succeeds (idempotent)', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"error":"not_found"}', { status: 400 }));
    expect((await remove(post({ path: 'u1/abc-x.pdf' }, tokenFor('u1')))).status).toBe(200);
  });

  it('does not leak storage errors, and reports missing config', async () => {
    fetchMock.mockResolvedValueOnce(new Response('secret upstream detail', { status: 500 }));
    const res = await upload(post({ name: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 5 }, tokenFor('u1')));
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain('secret');
    vi.stubEnv('SUPABASE_SECRET_KEY', ''); vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
    expect((await upload(post({ name: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 5 }, tokenFor('u1')))).status).toBe(503);
  });
});

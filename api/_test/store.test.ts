import { beforeEach, describe, expect, it, vi } from 'vitest';
import { presign } from '../_lib/b2';
import { _resetSpeed, order, storeSignDownload, storeSignUpload, type Providers } from '../_lib/store';

describe('B2 signing', () => {
  it('matches the AWS Signature V4 pre-signed URL example from the AWS documentation', () => {
    const u = presign({ keyId: 'AKIAIOSFODNN7EXAMPLE', appKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', bucket: 'examplebucket', endpoint: 's3.amazonaws.com', region: 'us-east-1', virtualHost: true, now: () => new Date('2013-05-24T00:00:00Z') }, 'GET', 'test.txt', {}, 86400);
    expect(u).toContain('X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404');
    expect(u.startsWith('https://examplebucket.s3.amazonaws.com/test.txt?')).toBe(true);
  });
  it('uses path-style addressing for B2', () => {
    const u = presign({ keyId: 'k', appKey: 's', bucket: 'Kairo-File', endpoint: 's3.eu-central-003.backblazeb2.com', region: 'eu-central-003' }, 'PUT', 'u1/abc-file.pdf');
    expect(u.startsWith('https://s3.eu-central-003.backblazeb2.com/Kairo-File/u1/abc-file.pdf?')).toBe(true);
  });
});

describe('provider order and fallback', () => {
  const b2 = { keyId: 'k', appKey: 's', bucket: 'b', endpoint: 's3.eu-central-003.backblazeb2.com', region: 'eu-central-003' };
  const both = (sbFetch: typeof fetch, b2Fetch: typeof fetch): Providers => ({ supabase: { url: 'https://p.supabase.co', key: 'x', bucket: 'f', fetchImpl: sbFetch }, b2: { ...b2, fetchImpl: b2Fetch } });
  beforeEach(() => _resetSpeed());
  const ok = (body: unknown = {}, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  const slowOk = (ms: number) => vi.fn(async () => { await new Promise((r) => setTimeout(r, ms)); return new Response('<ListBucketResult/>', { status: 200 }); }) as unknown as typeof fetch;

  it('puts the faster provider first in auto mode', async () => {
    expect(await order(both(slowOk(80), slowOk(5)), {})).toEqual(['b2', 'supabase']);
    _resetSpeed();
    expect(await order(both(slowOk(5), slowOk(80)), {})).toEqual(['supabase', 'b2']);
  });
  it('a failing provider is last, STORAGE_PRIMARY forces the order', async () => {
    expect(await order(both(ok({}, 500), slowOk(5)), {})).toEqual(['b2', 'supabase']);
    expect(await order(both(slowOk(1), slowOk(50)), { STORAGE_PRIMARY: 'b2' })).toEqual(['b2', 'supabase']);
  });
  it('uploads to B2 when Supabase fails', async () => {
    const p = both(ok({}, 500), ok());
    const url = await storeSignUpload(p, 'u1/x.pdf');
    expect(url).toContain('backblazeb2.com');
  });
  it('downloads from B2 when the file is only there', async () => {
    const sb = vi.fn(async () => new Response('{}', { status: 404 })) as unknown as typeof fetch;
    const b = vi.fn(async (_u: string, init?: RequestInit) => new Response(null, { status: init?.method === 'HEAD' ? 200 : 200 })) as unknown as typeof fetch;
    const url = await storeSignDownload(both(sb, b), 'u1/x.pdf');
    expect(url).toContain('X-Amz-Signature=');
  });
  it('404 when neither has it', async () => {
    const none = vi.fn(async () => new Response('{}', { status: 404 })) as unknown as typeof fetch;
    await expect(storeSignDownload(both(none, none), 'u1/x.pdf')).rejects.toMatchObject({ status: 404 });
  });
});

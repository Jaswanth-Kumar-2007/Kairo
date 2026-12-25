import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handle } from '../cron/keepalive';

const SECRET = 'a-long-random-cron-secret-123';
const fetchMock = vi.fn();
const get = (auth?: string) => handle(new Request('http://x/api/cron/keepalive', { method: 'GET', headers: auth ? { authorization: auth } : {} }));

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('SUPABASE_URL', 'https://p.supabase.co'); vi.stubEnv('SUPABASE_SECRET_KEY', 'sb_secret_x'); vi.stubEnv('SUPABASE_BUCKET', 'kairo-files');
  vi.stubEnv('CRON_SECRET', SECRET);
});
afterEach(() => vi.unstubAllEnvs());

describe('GET /api/cron/keepalive', () => {
  it('pings storage when the cron secret matches', async () => {
    fetchMock.mockResolvedValue(new Response('[]', { status: 200 }));
    const res = await get(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]![0])).toBe('https://p.supabase.co/storage/v1/object/list/kairo-files');
  });
  it('refuses everyone else without touching Supabase', async () => {
    for (const auth of [undefined, 'Bearer nope', `Bearer ${SECRET}x`, SECRET]) expect((await get(auth)).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('fails closed when CRON_SECRET is unset or weak', async () => {
    vi.stubEnv('CRON_SECRET', '');
    expect((await get('Bearer ')).status).toBe(401);
    vi.stubEnv('CRON_SECRET', 'short');
    expect((await get('Bearer short')).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('reports a Supabase failure so a missed ping is visible in the cron log', async () => {
    fetchMock.mockResolvedValue(new Response('boom', { status: 500 }));
    expect((await get(`Bearer ${SECRET}`)).status).toBe(502);
  });
});

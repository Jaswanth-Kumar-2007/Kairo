import { UnsecuredJWT } from 'jose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetLimits } from '../_lib/limits';
import { exchangeCode, fetchRecentMail, GMAIL_SCOPE, googleClientFromEnv } from '../_lib/gmail';
import { handle } from '../gmail/mail';

const C = { id: 'cid.apps.googleusercontent.com', secret: 'SECRET-VALUE-123' };
const res = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

describe('gmail', () => {
  beforeEach(() => { _resetLimits(); vi.stubEnv('FIREBASE_PROJECT_ID', 'kairo-test'); vi.stubEnv('FIREBASE_AUTH_EMULATOR_HOST', 'x'); });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it('reads the client from the environment and needs both id and secret', () => {
    expect(googleClientFromEnv({ GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b' })).toEqual({ id: 'a', secret: 'b' });
    expect(googleClientFromEnv({ VITE_GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b' })?.id).toBe('a');
    expect(googleClientFromEnv({ GOOGLE_CLIENT_ID: 'a' })).toBeNull();
  });
  it('swaps the code for a token with the secret in the request body, and insists on the Gmail scope', async () => {
    let body = '';
    const f = vi.fn(async (_u: string, init?: RequestInit) => { body = String(init!.body); return res({ access_token: 'tok', scope: `openid ${GMAIL_SCOPE}` }); });
    expect(await exchangeCode(C, 'code-1234567890', f as never)).toBe('tok');
    expect(body).toContain('client_secret=SECRET-VALUE-123'); expect(body).toContain('redirect_uri=postmessage'); expect(body).toContain('grant_type=authorization_code');
    await expect(exchangeCode(C, 'code-1234567890', (async () => res({ access_token: 't', scope: 'openid' })) as never)).rejects.toMatchObject({ code: 'scope_denied' });
    await expect(exchangeCode(C, 'code-1234567890', (async () => res({ error: 'invalid_grant' }, 400)) as never)).rejects.toMatchObject({ code: 'bad_code' });
    await expect(exchangeCode(C, 'code-1234567890', (async () => res({ error: 'invalid_client' }, 401)) as never)).rejects.toMatchObject({ code: 'not_configured' });
  });
  it('lists recent primary mail as sender, subject and preview only, skipping ones already seen', async () => {
    const f = vi.fn(async (u: string) => {
      if (u.includes('/messages?')) { expect(decodeURIComponent(u)).toContain('category:primary newer_than:7d'); return res({ messages: [{ id: 'a1' }, { id: 'b2' }] }); }
      return res({ snippet: ' Please   submit by Friday ', payload: { headers: [{ name: 'From', value: 'Prof Rao <rao@iitbhilai.ac.in>' }, { name: 'Subject', value: 'CS201 assignment 3' }] } });
    });
    const out = await fetchRecentMail('tok', { days: 7, max: 20, seen: new Set(['b2']) }, f as never);
    expect(out).toEqual([{ id: 'a1', from: 'Prof Rao', subject: 'CS201 assignment 3', snippet: 'Please submit by Friday' }]);
    await expect(fetchRecentMail('tok', { days: 7, max: 20, seen: new Set() }, (async () => res({}, 403)) as never)).rejects.toMatchObject({ code: 'gmail_denied' });
  });
  it('the endpoint needs sign-in, configuration and a plausible code, and never returns the token or the secret', async () => {
    const t = new UnsecuredJWT({}).setSubject('u1').setAudience('kairo-test').encode();
    const post = async (b: unknown, auth = true) => handle(new Request('http://x/api/gmail/mail', { method: 'POST', headers: { ...(auth ? { authorization: `Bearer ${await t}` } : {}) }, body: JSON.stringify(b) }));
    expect((await post({ code: 'x'.repeat(20) }, false)).status).toBe(401);
    expect((await post({ code: 'x'.repeat(20) })).status).toBe(503);        // no client configured
    vi.stubEnv('GOOGLE_CLIENT_ID', C.id); vi.stubEnv('GOOGLE_CLIENT_SECRET', C.secret);
    expect((await post({ code: 'bad code!' })).status).toBe(400);
    vi.stubGlobal('fetch', vi.fn(async (u: string) => u.startsWith('https://oauth2.googleapis.com') ? res({ access_token: 'SECRET-TOKEN-ABC', scope: GMAIL_SCOPE }) : u.includes('/messages?') ? res({ messages: [] }) : res({})));
    const ok = await post({ code: 'abcdefghij1234567890' });
    const text = await ok.text();
    expect(ok.status).toBe(200); expect(JSON.parse(text)).toEqual({ mail: [] });
    expect(text).not.toContain('SECRET');
  });
});

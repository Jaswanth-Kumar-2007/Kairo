import { UnsecuredJWT, exportPKCS8, generateKeyPair } from 'jose';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetLimits } from '../_lib/limits';
import { serviceAccountFromEnv, tokenId } from '../_lib/push';
import { handle as register } from '../push/register';
import { handle as send } from '../push/send';

const PROJECT = 'kairo-test';
const tokenFor = (uid: string) => new UnsecuredJWT({}).setSubject(uid).setAudience(PROJECT).encode();
const post = (body: unknown, token: string | null) => new Request('http://x/api/push', { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const T1 = 'a'.repeat(30), T2 = 'b'.repeat(30), T3 = 'c'.repeat(30);

let sa: string;
beforeAll(async () => {
  const { privateKey } = await generateKeyPair('RS256', { extractable: true });
  sa = JSON.stringify({ type: 'service_account', project_id: PROJECT, client_email: 'svc@kairo-test.iam.gserviceaccount.com', private_key: await exportPKCS8(privateKey) });
});

describe('push endpoints', () => {
  let store: Map<string, Record<string, string>>; // doc path -> fields
  let sentTo: string[]; let deadTokens: Set<string>;
  beforeEach(() => {
    _resetLimits(); store = new Map(); sentTo = []; deadTokens = new Set();
    vi.stubEnv('FIREBASE_PROJECT_ID', PROJECT); vi.stubEnv('FIREBASE_AUTH_EMULATOR_HOST', 'x'); vi.stubEnv('FIREBASE_SERVICE_ACCOUNT', sa);
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const u = String(url); const m = init?.method ?? 'GET';
      if (u === 'https://oauth2.googleapis.com/token') return new Response(JSON.stringify({ access_token: 'at', expires_in: 3600 }), { status: 200 });
      const fs = /documents\/users\/([^/]+)\/pushTokens(?:\/([^/?]+))?/.exec(u);
      if (fs) {
        const [, uid, id] = fs;
        if (m === 'PATCH') { store.set(`${uid}/${id}`, JSON.parse(String(init!.body)).fields.token.stringValue); return new Response('{}', { status: 200 }); }
        if (m === 'DELETE') { store.delete(`${uid}/${id}`); return new Response('{}', { status: 200 }); }
        const documents = [...store.entries()].filter(([k]) => k.startsWith(`${uid}/`)).map(([, v]) => ({ fields: { token: { stringValue: v } } }));
        return new Response(JSON.stringify({ documents }), { status: 200 });
      }
      if (u === `https://fcm.googleapis.com/v1/projects/${PROJECT}/messages:send`) {
        const t = JSON.parse(String(init!.body)).message.token as string;
        if (deadTokens.has(t)) return new Response('{}', { status: 404 });
        sentTo.push(t); return new Response('{}', { status: 200 });
      }
      throw new Error(`unexpected fetch ${u}`);
    }));
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it('parses the service account from JSON or base64 and refuses junk', () => {
    expect(serviceAccountFromEnv({ FIREBASE_SERVICE_ACCOUNT: sa })?.project_id).toBe(PROJECT);
    expect(serviceAccountFromEnv({ FIREBASE_SERVICE_ACCOUNT: Buffer.from(sa).toString('base64') })?.project_id).toBe(PROJECT);
    expect(serviceAccountFromEnv({ FIREBASE_SERVICE_ACCOUNT: 'nope' })).toBeNull();
    expect(serviceAccountFromEnv({})).toBeNull();
  });
  it('needs sign-in and a configured server', async () => {
    expect((await register(post({ token: T1 }, null))).status).toBe(401);
    expect((await send(post({ title: 'a', body: 'b' }, null))).status).toBe(401);
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT', '');
    expect((await register(post({ token: T1 }, tokenFor('u1')))).status).toBe(503);
  });
  it('registers a device under the caller only and rejects bad tokens', async () => {
    expect((await register(post({ token: T1 }, tokenFor('u1')))).status).toBe(200);
    expect(store.get(`u1/${tokenId(T1)}`)).toBe(T1);
    for (const bad of ['', 'short', 'has space '.repeat(5), 'x'.repeat(500), 5]) expect((await register(post({ token: bad }, tokenFor('u1')))).status).toBe(400);
    expect([...store.keys()].every((k) => k.startsWith('u1/'))).toBe(true);
  });
  it('sends to the other devices of the same user only, never to another user', async () => {
    await register(post({ token: T1 }, tokenFor('u1'))); await register(post({ token: T2 }, tokenFor('u1'))); await register(post({ token: T3 }, tokenFor('u2')));
    const res = await send(post({ title: 'New task', body: 'Buy milk', except: T1 }, tokenFor('u1')));
    expect(await res.json()).toEqual({ sent: 1, removed: 0, devices: 1 });
    expect(sentTo).toEqual([T2]);
  });
  it('removes tokens that Google says are dead', async () => {
    await register(post({ token: T1 }, tokenFor('u1'))); await register(post({ token: T2 }, tokenFor('u1')));
    deadTokens.add(T2);
    expect(await (await send(post({ title: 'x', body: 'y' }, tokenFor('u1')))).json()).toEqual({ sent: 1, removed: 1, devices: 2 });
    expect(store.has(`u1/${tokenId(T2)}`)).toBe(false);
  });
  it('unregisters one device or all of them', async () => {
    await register(post({ token: T1 }, tokenFor('u1'))); await register(post({ token: T2 }, tokenFor('u1')));
    await register(post({ token: T1, enabled: false }, tokenFor('u1')));
    expect(store.size).toBe(1);
    expect(await (await register(post({ all: true, enabled: false }, tokenFor('u1')))).json()).toEqual({ ok: true, removed: 1 });
    expect(store.size).toBe(0);
  });
  it('requires a title and message, and rate limits', async () => {
    expect((await send(post({ title: '', body: 'x' }, tokenFor('u1')))).status).toBe(400);
    let last = 200; for (let i = 0; i < 41; i++) last = (await send(post({ title: 'a', body: 'b' }, tokenFor('u1')))).status;
    expect(last).toBe(429);
  });
});

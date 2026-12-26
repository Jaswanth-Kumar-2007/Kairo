import { HttpError } from './http';
import { b2Exists, b2FromEnv, b2Ping, b2Remove, b2SignDownload, b2SignUpload, b2Used, type B2 } from './b2';
import { pingStorage, removeObject, signDownload, signUpload, usedBytes, type Storage } from './supabase';

/**
 * File storage with two providers: Supabase Storage and Backblaze B2 (backup). Either one alone works.
 *  - STORAGE_PRIMARY=auto (default): the provider that answered fastest in the last few minutes goes first, and the other one is the fallback.
 *  - STORAGE_PRIMARY=supabase | b2 forces the order.
 * A file lives in the provider that was first choice when it was uploaded, so a download looks in the providers in that order and
 * a delete removes it from both. If the preferred provider errors, the next one is used. Nothing here ever returns an upstream error body.
 */
type Name = 'supabase' | 'b2';
export interface Providers { supabase: Storage | null; b2: B2 | null }

export function providersFromEnv(env: NodeJS.ProcessEnv = process.env): Providers {
  const url = env.SUPABASE_URL?.replace(/\/$/, ''), key = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  const supabase = url && key ? { url, key, bucket: env.SUPABASE_BUCKET || 'kairo-files' } : null;
  const b2 = b2FromEnv(env);
  if (!supabase && !b2) throw new HttpError(503, 'File storage is not configured on the server yet.', 'not_configured');
  return { supabase, b2 };
}

const speed: { at: number; ms: Partial<Record<Name, number>> } = { at: 0, ms: {} };
const SPEED_TTL = 10 * 60_000;
export function _resetSpeed() { speed.at = 0; speed.ms = {}; }

async function time(f: () => Promise<unknown>): Promise<number> { const t = Date.now(); try { await f(); return Date.now() - t; } catch { return Infinity; } }

export async function order(p: Providers, env: NodeJS.ProcessEnv = process.env): Promise<Name[]> {
  const have: Name[] = [...(p.supabase ? ['supabase' as const] : []), ...(p.b2 ? ['b2' as const] : [])];
  if (have.length < 2) return have;
  const want = (env.STORAGE_PRIMARY ?? 'auto').toLowerCase();
  if (want === 'supabase' || want === 'b2') return [want, ...have.filter((n) => n !== want)];
  if (Date.now() - speed.at > SPEED_TTL) { // measure both once in a while; a failed provider counts as infinitely slow
    const [a, b] = await Promise.all([time(() => pingStorage(p.supabase!)), time(() => b2Ping(p.b2!))]);
    speed.at = Date.now(); speed.ms = { supabase: a, b2: b };
  }
  return [...have].sort((x, y) => (speed.ms[x] ?? Infinity) - (speed.ms[y] ?? Infinity));
}

async function firstOk<T>(names: Name[], f: (n: Name) => Promise<T>): Promise<T> {
  let last: unknown;
  for (const n of names) { try { return await f(n); } catch (e) { last = e; } }
  throw last instanceof HttpError ? last : new HttpError(502, 'File storage returned an error.', 'upstream_error');
}

export async function storeSignUpload(p: Providers, path: string): Promise<string> {
  return firstOk(await order(p), async (n) => (n === 'supabase' ? signUpload(p.supabase!, path) : b2SignUpload(p.b2!, path)));
}

/** Used space is the sum over the providers that answer, so the quota holds even when files are split between them. */
export async function storeUsed(p: Providers, uid: string): Promise<number> {
  const jobs: Promise<number>[] = [];
  if (p.supabase) jobs.push(usedBytes(p.supabase, uid));
  if (p.b2) jobs.push(b2Used(p.b2, uid));
  const parts = await Promise.allSettled(jobs);
  if (parts.every((x) => x.status === 'rejected')) throw (parts[0] as PromiseRejectedResult).reason;
  return parts.reduce((n, x) => n + (x.status === 'fulfilled' ? x.value : 0), 0);
}

export async function storeSignDownload(p: Providers, path: string): Promise<string> {
  const names = await order(p);
  let notFound = false;
  for (const n of names) {
    try {
      if (n === 'supabase') return await signDownload(p.supabase!, path);
      if (await b2Exists(p.b2!, path)) return b2SignDownload(p.b2!, path);
    } catch (e) { if (e instanceof HttpError && e.status === 404) notFound = true; }
  }
  throw new HttpError(404, 'File not found.', notFound ? 'not_found' : 'not_found');
}

export async function storeRemove(p: Providers, path: string): Promise<void> {
  const jobs: Promise<void>[] = [];
  if (p.supabase) jobs.push(removeObject(p.supabase, path));
  if (p.b2) jobs.push(b2Remove(p.b2, path));
  const r = await Promise.allSettled(jobs);
  if (r.every((x) => x.status === 'rejected')) throw (r[0] as PromiseRejectedResult).reason;
}

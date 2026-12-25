import { HttpError } from './http';
import type { Env } from './auth';

export const VAULT_MIME = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain', 'text/markdown'];
export const MAX_FILE_BYTES = 12_000_000;
export const DEFAULT_QUOTA_BYTES = 50_000_000; // per user. Supabase free tier is 1 GB in total

export interface Storage { url: string; key: string; bucket: string; fetchImpl?: typeof fetch }

export function storageFromEnv(env: Env = process.env): Storage {
  const url = env.SUPABASE_URL?.replace(/\/$/, '');
  const key = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY; // new "secret key" or the legacy service-role key
  if (!url || !key) throw new HttpError(503, 'File storage is not configured on the server yet.', 'not_configured');
  return { url, key, bucket: env.SUPABASE_BUCKET || 'kairo-files' };
}

/** Object paths are always `<uid>/<file>`. Anything else (nesting, '..', odd characters) is refused before it reaches Supabase. */
export function ownedPath(uid: string, path: unknown): string {
  if (typeof path !== 'string' || !/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]{1,200}$/.test(path) || path.includes('..') || path.split('/')[0] !== uid) {
    throw new HttpError(403, 'That file is not yours.', 'forbidden');
  }
  return path;
}

export function safeName(name: string): string {
  const base = name.normalize('NFKD').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+/, '').slice(-80);
  return base || 'file';
}

async function sb<T>(s: Storage, path: string, init: RequestInit = {}, alsoOk: number[] = []): Promise<T> {
  let res: Response;
  try {
    res = await (s.fetchImpl ?? fetch)(`${s.url}/storage/v1${path}`, {
      ...init,
      // Supabase rejects a JSON content-type on a request with no body, so only set it when there is one.
      headers: { apikey: s.key, authorization: `Bearer ${s.key}`, ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers as Record<string, string> | undefined) },
      signal: AbortSignal.timeout(20_000),
    });
  } catch { throw new HttpError(504, 'File storage did not respond. Try again.', 'upstream_timeout'); }
  if (!res.ok && !alsoOk.includes(res.status)) throw new HttpError(502, 'File storage returned an error.', 'upstream_error'); // never forward the upstream body
  return (await res.json().catch(() => ({}))) as T;
}

const enc = (p: string) => p.split('/').map(encodeURIComponent).join('/');

export async function usedBytes(s: Storage, uid: string): Promise<number> {
  const list = await sb<{ metadata?: { size?: number } | null }[]>(s, `/object/list/${encodeURIComponent(s.bucket)}`, { method: 'POST', body: JSON.stringify({ prefix: uid, limit: 1000 }) });
  return (Array.isArray(list) ? list : []).reduce((n, o) => n + (o.metadata?.size ?? 0), 0);
}

/** One cheap authenticated read. The storage list runs a query on the project's database, which counts as activity for the free-tier inactivity pause. */
export async function pingStorage(s: Storage): Promise<number> {
  const list = await sb<unknown[]>(s, `/object/list/${encodeURIComponent(s.bucket)}`, { method: 'POST', body: JSON.stringify({ prefix: '', limit: 1 }) });
  return Array.isArray(list) ? list.length : 0;
}

export async function signUpload(s: Storage, path: string): Promise<string> {
  const r = await sb<{ url?: string }>(s, `/object/upload/sign/${encodeURIComponent(s.bucket)}/${enc(path)}`, { method: 'POST' });
  if (!r.url) throw new HttpError(502, 'File storage returned an error.', 'upstream_error');
  return `${s.url}/storage/v1${r.url}`;
}

export async function signDownload(s: Storage, path: string, seconds = 120): Promise<string> {
  const r = await sb<{ signedURL?: string }>(s, `/object/sign/${encodeURIComponent(s.bucket)}/${enc(path)}`, { method: 'POST', body: JSON.stringify({ expiresIn: seconds }) });
  if (!r.signedURL) throw new HttpError(404, 'File not found.', 'not_found');
  return `${s.url}/storage/v1${r.signedURL}`;
}

export async function removeObject(s: Storage, path: string): Promise<void> {
  // Deleting is idempotent: Supabase answers 400/404 for an object that is already gone, which is the state we want.
  await sb(s, `/object/${encodeURIComponent(s.bucket)}/${enc(path)}`, { method: 'DELETE' }, [400, 404]);
}

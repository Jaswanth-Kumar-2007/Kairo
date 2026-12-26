import { createHash, createHmac } from 'node:crypto';
import { HttpError } from './http';
import type { Env } from './auth';

/**
 * Backblaze B2 through its S3-compatible API, using AWS Signature V4 query-string signing (pre-signed URLs) and no SDK.
 * The browser and the Android app upload with a plain PUT to a pre-signed URL, exactly as they do with Supabase.
 * Needs a CORS rule on the bucket that allows PUT/GET from the app origins (B2 console, Bucket Settings, CORS Rules).
 */
export interface B2 { keyId: string; appKey: string; bucket: string; endpoint: string; region: string; fetchImpl?: typeof fetch; virtualHost?: boolean; now?: () => Date }

/** null when B2 is not configured. Secrets come only from the environment. */
export function b2FromEnv(env: Env = process.env): B2 | null {
  const keyId = env.B2_KEY_ID, appKey = env.B2_APPLICATION_KEY, bucket = env.B2_BUCKET;
  if (!keyId || !appKey || !bucket) return null;
  const endpoint = (env.B2_ENDPOINT || 's3.eu-central-003.backblazeb2.com').replace(/^https?:\/\//, '').replace(/\/$/, '');
  const region = env.B2_REGION || /^s3\.([^.]+)\./.exec(endpoint)?.[1] || 'eu-central-003';
  return { keyId, appKey, bucket, endpoint, region };
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const hmac = (k: string | Buffer, s: string) => createHmac('sha256', k).update(s).digest();
const rfc3986 = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const encPath = (p: string) => p.split('/').map(rfc3986).join('/');

/** Pre-signed URL for one S3 request. `key` '' = the bucket itself (list). */
export function presign(b: B2, method: 'GET' | 'PUT' | 'HEAD' | 'DELETE', key: string, extra: Record<string, string> = {}, expires = 300): string {
  const d = (b.now?.() ?? new Date()).toISOString().replace(/[-:]|\.\d{3}/g, ''); // 20130524T000000Z
  const day = d.slice(0, 8), scope = `${day}/${b.region}/s3/aws4_request`;
  const host = b.virtualHost ? `${b.bucket}.${b.endpoint}` : b.endpoint;
  const path = '/' + (b.virtualHost ? '' : b.bucket + (key ? '/' : '')) + encPath(key);
  const q: Record<string, string> = { ...extra, 'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${b.keyId}/${scope}`, 'X-Amz-Date': d, 'X-Amz-Expires': String(expires), 'X-Amz-SignedHeaders': 'host' };
  const query = Object.keys(q).sort().map((k) => `${rfc3986(k)}=${rfc3986(q[k])}`).join('&');
  const canonical = [method, path, query, `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', d, scope, sha(canonical)].join('\n');
  const kSigning = hmac(hmac(hmac(hmac('AWS4' + b.appKey, day), b.region), 's3'), 'aws4_request');
  return `https://${host}${path}?${query}&X-Amz-Signature=${hmac(kSigning, toSign).toString('hex')}`;
}

async function call(b: B2, method: 'GET' | 'HEAD' | 'DELETE', key: string, extra: Record<string, string> = {}): Promise<Response> {
  try { return await (b.fetchImpl ?? fetch)(presign(b, method, key, extra, 60), { method, signal: AbortSignal.timeout(15_000) }); }
  catch { throw new HttpError(504, 'Backup file storage did not respond.', 'upstream_timeout'); }
}

export const b2SignUpload = (b: B2, path: string) => presign(b, 'PUT', path, {}, 900);
export const b2SignDownload = (b: B2, path: string, seconds = 120) => presign(b, 'GET', path, {}, seconds);

export async function b2Exists(b: B2, path: string): Promise<boolean> {
  const r = await call(b, 'HEAD', path);
  if (r.status === 404) return false;
  if (!r.ok) throw new HttpError(502, 'Backup file storage returned an error.', 'upstream_error');
  return true;
}

export async function b2Used(b: B2, uid: string): Promise<number> {
  const r = await call(b, 'GET', '', { 'list-type': '2', prefix: `${uid}/`, 'max-keys': '1000' });
  if (!r.ok) throw new HttpError(502, 'Backup file storage returned an error.', 'upstream_error');
  return [...(await r.text()).matchAll(/<Size>(\d+)<\/Size>/g)].reduce((n, m) => n + Number(m[1]), 0);
}

export async function b2Remove(b: B2, path: string): Promise<void> {
  const r = await call(b, 'DELETE', path);
  if (!r.ok && r.status !== 404) throw new HttpError(502, 'Backup file storage returned an error.', 'upstream_error');
}

/** Cheap reachability probe used to decide which provider is faster. */
export async function b2Ping(b: B2): Promise<void> {
  const r = await call(b, 'GET', '', { 'list-type': '2', 'max-keys': '1' });
  if (!r.ok) throw new HttpError(502, 'Backup file storage returned an error.', 'upstream_error');
}

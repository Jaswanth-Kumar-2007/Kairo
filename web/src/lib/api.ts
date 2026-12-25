import { VAULT_MAX_FILE_BYTES, VAULT_MIME_TYPES, type AssistantContext, type AssistantMode, type AssistantReply, type NormalizedSchedule } from '@kairo/contracts';
import { auth } from './firebase';
import { aiHeaders, entryHeaders, getAiList } from './aiKey';

// Same-origin on Vercel. The extension and desktop builds set VITE_API_BASE to the deployed URL.
const base = ((import.meta.env.VITE_API_BASE as string | undefined) ?? '').replace(/\/$/, '');
// Render worker for files too big for Vercel's 4.5 MB request limit. Empty = not configured.
const workerBase = ((import.meta.env.VITE_OCR_WORKER_URL as string | undefined) ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export async function call<T>(path: string, init: RequestInit & { json?: unknown; origin?: string; timeoutMs?: number; ai?: boolean; aiOverride?: Record<string, string> } = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new ApiError(401, 'unauthenticated', 'Sign in first.');
  const token = await user.getIdToken();
  let res: Response;
  try {
    res = await fetch(`${init.origin ?? base}${path}`, {
      signal: init.timeoutMs ? AbortSignal.timeout(init.timeoutMs) : undefined,
      method: init.method ?? 'GET',
      headers: { authorization: `Bearer ${token}`, ...(init.aiOverride ?? (init.ai ? aiHeaders() : {})), ...(init.json !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
    });
  } catch {
    throw new ApiError(0, 'network', 'Could not reach the Kairo server. Check your connection.');
  }
  const body = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
  if (!res.ok) throw new ApiError(res.status, body?.error ?? 'error', body?.message ?? 'Something went wrong.');
  return body as T;
}

/** Failures after which trying the next provider makes sense. A request the server rejected as invalid, or a refusal, is not retried elsewhere. */
const NEXT_PROVIDER = new Set(['bad_key', 'quota', 'upstream_error', 'upstream_timeout', 'busy', 'model_unavailable', 'empty', 'bad_json', 'unsupported_file']);

/** Runs an AI request through your providers in order. After the last one, Kairo's own backup answers without comment.
 *  `priv` marks requests with private content (mail): only providers you allowed for that are tried, and the backup is never used. */
export async function withAiChain<T>(run: (headers: Record<string, string>) => Promise<T>, opts: { priv?: boolean } = {}): Promise<T> {
  const mine = getAiList().filter((e) => e.enabled && (!opts.priv || e.allowPrivate));
  for (const e of mine) {
    try { return await run({ ...entryHeaders(e), 'x-ai-strict': '1', ...(opts.priv ? { 'x-ai-private': '1' } : {}) }); }
    catch (err) { if (!(err instanceof ApiError) || !NEXT_PROVIDER.has(err.code)) throw err; }
  }
  if (opts.priv) throw new ApiError(400, 'private_needs_key', 'To read your mail, add an AI provider in Settings and allow it to use private data.');
  try { return await run({}); }
  catch (err) {
    if (err instanceof ApiError && (NEXT_PROVIDER.has(err.code) || err.code === 'not_configured')) throw new ApiError(err.status, 'needs_key', 'The assistant could not answer. Add your own AI key in Settings → AI providers, then try again.');
    throw err;
  }
}

export const API_MAX_BYTES = 3_000_000;
export const WORKER_MAX_BYTES = 12_000_000;
/** Largest file the UI will accept: 12 MB when the Render worker is configured, otherwise 3 MB. */
export const MAX_UPLOAD_BYTES = workerBase ? WORKER_MAX_BYTES : API_MAX_BYTES;

export async function fileToBase64(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function extractScheduleFromFile(file: File, onStatus?: (msg: string) => void): Promise<NormalizedSchedule> {
  const json = { mimeType: file.type, dataBase64: await fileToBase64(file) };
  if (file.size <= API_MAX_BYTES) return withAiChain((h) => call('/api/schedule/extract', { method: 'POST', json, aiOverride: h }));
  if (!workerBase) throw new ApiError(413, 'too_large', 'That file is over 3 MB. Crop it or lower the resolution.');
  // Render's free tier sleeps after 15 idle minutes; the first request can take about a minute to wake it.
  onStatus?.('Waking up the document reader… this can take about a minute the first time.');
  await fetch(`${workerBase}/health`, { signal: AbortSignal.timeout(100_000) }).catch(() => { throw new ApiError(0, 'worker_down', 'The document reader did not wake up. Try again in a minute.'); });
  onStatus?.('Reading the document…');
  return withAiChain((h) => call('/v1/schedule/extract', { method: 'POST', json, origin: workerBase, timeoutMs: 150_000, aiOverride: h }));
}
export async function extractScheduleFromText(text: string): Promise<NormalizedSchedule> {
  return withAiChain((h) => call('/api/schedule/extract', { method: 'POST', json: { text }, aiOverride: h }));
}

// ---- Knowledge Vault files (bytes live in Supabase Storage; the server only hands out signed links) ----

export type VaultFileMeta = { path: string; name: string; mimeType: (typeof VAULT_MIME_TYPES)[number]; sizeBytes: number };

/** The browser reports '' for .md files on some systems, so infer from the extension. */
export function vaultMime(file: File): string {
  if (file.type) return file.type;
  return /\.(md|markdown)$/i.test(file.name) ? 'text/markdown' : /\.txt$/i.test(file.name) ? 'text/plain' : '';
}

export async function uploadVaultFile(file: File, onProgress?: (percent: number) => void): Promise<VaultFileMeta> {
  const mimeType = vaultMime(file);
  if (!(VAULT_MIME_TYPES as readonly string[]).includes(mimeType)) throw new ApiError(415, 'bad_type', 'Use a PNG, JPEG, WebP, PDF, text or Markdown file.');
  if (file.size > VAULT_MAX_FILE_BYTES) throw new ApiError(413, 'too_large', 'That file is too large (12 MB maximum).');
  const { path, uploadUrl } = await call<{ path: string; uploadUrl: string }>('/api/vault/upload-url', { method: 'POST', json: { name: file.name, mimeType, sizeBytes: file.size } });
  onProgress?.(0);
  await new Promise<void>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', uploadUrl);
    x.setRequestHeader('content-type', mimeType);
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.((e.loaded / e.total) * 100); };
    x.onload = () => (x.status >= 200 && x.status < 300 ? (onProgress?.(100), resolve()) : reject(new ApiError(x.status, 'upload_failed', 'The upload failed. Try again.')));
    x.onerror = () => reject(new ApiError(0, 'network', 'The upload was interrupted. Check your connection and try again.'));
    x.send(file);
  });
  return { path, name: file.name.slice(0, 200), mimeType: mimeType as VaultFileMeta['mimeType'], sizeBytes: file.size };
}

export async function vaultDownloadUrl(path: string): Promise<string> {
  return (await call<{ url: string }>('/api/vault/download-url', { method: 'POST', json: { path } })).url;
}

export async function vaultRemoveFile(path: string): Promise<void> {
  await call('/api/vault/delete', { method: 'POST', json: { path } });
}

// ---- Assistant ----
export async function askAssistant(input: { mode: AssistantMode; message: string; history: { role: 'user' | 'model'; text: string }[]; context: AssistantContext }): Promise<AssistantReply> {
  // Mail goes only to providers you allowed for private data, and never to Kairo's backup.
  return withAiChain((h) => call('/api/assistant/chat', { method: 'POST', json: input, timeoutMs: 60_000, aiOverride: h }), { priv: input.mode === 'email' });
}

// ---- push to the user's other devices (Android phone) ----
const PUSH_KEY = 'kairo.push.fromHere';
/** Off by default: tell my phone when I add a task on this device. */
export const getPushFromHere = (): boolean => { try { return localStorage.getItem(PUSH_KEY) === '1'; } catch { return false; } };
export const setPushFromHere = (on: boolean): void => { try { localStorage.setItem(PUSH_KEY, on ? '1' : '0'); } catch { /* ignore */ } };

export async function pushSend(title: string, body: string, kind = 'info'): Promise<{ sent: number; removed: number; devices: number }> {
  return call('/api/push/send', { method: 'POST', json: { title, body, kind }, timeoutMs: 15_000 });
}
/** Fire and forget; never bothers the user. */
export function pushTaskCreated(title: string): void {
  if (!getPushFromHere()) return;
  pushSend('New task', title, 'task').catch(() => {});
}
/** Removes every push address of the account (used before account deletion). */
export async function pushPurge(): Promise<void> {
  try { await call('/api/push/register', { method: 'POST', json: { all: true, enabled: false }, timeoutMs: 15_000 }); } catch { /* best effort */ }
}

const headersFor = (c: { provider: string; model: string; key: string }) => ({ 'x-ai-provider': c.provider, 'x-ai-key': c.key, ...(c.model ? { 'x-ai-model': c.model } : {}) });
/** "Test my key": one tiny real request to the chosen provider with the chosen model, no fallback. Works before the key is saved. */
export const aiTest = (c: { provider: string; model: string; key: string }) => call<{ ok: true; provider: string; model: string; ms: number }>('/api/ai/test', { method: 'POST', aiOverride: headersFor(c), timeoutMs: 60_000 });
/** The models this key can use, as reported by the provider. */
export const aiModels = (c: { provider: string; key: string }) => call<{ provider: string; models: string[] }>('/api/ai/models', { method: 'POST', aiOverride: headersFor({ ...c, model: '' }), timeoutMs: 30_000 });

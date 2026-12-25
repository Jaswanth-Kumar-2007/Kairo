import type { NormalizedSchedule } from '@kairo/contracts';
import { auth } from './firebase';

// Same-origin on Vercel. The extension and desktop builds set VITE_API_BASE to the deployed URL.
const base = ((import.meta.env.VITE_API_BASE as string | undefined) ?? '').replace(/\/$/, '');
// Render worker for files too big for Vercel's 4.5 MB request limit. Empty = not configured.
const workerBase = ((import.meta.env.VITE_OCR_WORKER_URL as string | undefined) ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

async function call<T>(path: string, init: RequestInit & { json?: unknown; origin?: string; timeoutMs?: number } = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new ApiError(401, 'unauthenticated', 'Sign in first.');
  const token = await user.getIdToken();
  let res: Response;
  try {
    res = await fetch(`${init.origin ?? base}${path}`, {
      signal: init.timeoutMs ? AbortSignal.timeout(init.timeoutMs) : undefined,
      method: init.method ?? 'GET',
      headers: { authorization: `Bearer ${token}`, ...(init.json !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
    });
  } catch {
    throw new ApiError(0, 'network', 'Could not reach the Kairo server. Check your connection.');
  }
  const body = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
  if (!res.ok) throw new ApiError(res.status, body?.error ?? 'error', body?.message ?? 'Something went wrong.');
  return body as T;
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
  if (file.size <= API_MAX_BYTES) return call('/api/schedule/extract', { method: 'POST', json });
  if (!workerBase) throw new ApiError(413, 'too_large', 'That file is over 3 MB. Crop it or lower the resolution.');
  // Render's free tier sleeps after 15 idle minutes; the first request can take about a minute to wake it.
  onStatus?.('Waking up the document reader… this can take about a minute the first time.');
  await fetch(`${workerBase}/health`, { signal: AbortSignal.timeout(100_000) }).catch(() => { throw new ApiError(0, 'worker_down', 'The document reader did not wake up. Try again in a minute.'); });
  onStatus?.('Reading the document…');
  return call('/v1/schedule/extract', { method: 'POST', json, origin: workerBase, timeoutMs: 150_000 });
}
export async function extractScheduleFromText(text: string): Promise<NormalizedSchedule> {
  return call('/api/schedule/extract', { method: 'POST', json: { text } });
}

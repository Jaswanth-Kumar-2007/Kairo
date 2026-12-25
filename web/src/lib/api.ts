import type { NormalizedSchedule } from '@kairo/contracts';
import { auth } from './firebase';

// Same-origin on Vercel. The extension and desktop builds set VITE_API_BASE to the deployed URL.
const base = ((import.meta.env.VITE_API_BASE as string | undefined) ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

async function call<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new ApiError(401, 'unauthenticated', 'Sign in first.');
  const token = await user.getIdToken();
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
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

export const MAX_UPLOAD_BYTES = 3_000_000;

export async function fileToBase64(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function extractScheduleFromFile(file: File): Promise<NormalizedSchedule> {
  return call('/api/schedule/extract', { method: 'POST', json: { mimeType: file.type, dataBase64: await fileToBase64(file) } });
}
export async function extractScheduleFromText(text: string): Promise<NormalizedSchedule> {
  return call('/api/schedule/extract', { method: 'POST', json: { text } });
}

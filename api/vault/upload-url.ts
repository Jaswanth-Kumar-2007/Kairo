import { randomBytes } from 'node:crypto';
import { requireUser } from '../_lib/auth';
import { HttpError, json, route } from '../_lib/http';
import { rateLimit } from '../_lib/limits';
import { DEFAULT_QUOTA_BYTES, MAX_FILE_BYTES, VAULT_MIME, safeName } from '../_lib/supabase';
import { providersFromEnv, storeSignUpload, storeUsed } from '../_lib/store';

/** Step 1 of an upload: checks type, size and the user's quota, then returns a one-time signed URL the browser PUTs the file to. */
export const handle = route('POST', async (req) => {
  const uid = await requireUser(req);
  rateLimit(`vault-up:${uid}`, 60, 60 * 60 * 1000);
  const s = providersFromEnv();
  const b = (await req.json().catch(() => null)) as { name?: unknown; mimeType?: unknown; sizeBytes?: unknown } | null;
  const name = typeof b?.name === 'string' ? b.name.trim() : '';
  const size = b?.sizeBytes;
  if (!name || typeof size !== 'number' || !Number.isInteger(size) || size < 0) throw new HttpError(400, 'Invalid request.', 'bad_request');
  if (!VAULT_MIME.includes(b?.mimeType as string)) throw new HttpError(415, 'Use a PNG, JPEG, WebP, PDF, text or Markdown file.', 'bad_type');
  if (size > MAX_FILE_BYTES) throw new HttpError(413, 'That file is too large (12 MB maximum).', 'too_large');
  const quota = Number(process.env.VAULT_QUOTA_BYTES) || DEFAULT_QUOTA_BYTES;
  if ((await storeUsed(s, uid)) + size > quota) throw new HttpError(413, `Your vault is full (${Math.round(quota / 1e6)} MB). Delete something first.`, 'quota');
  const path = `${uid}/${randomBytes(6).toString('hex')}-${safeName(name)}`;
  return json({ path, uploadUrl: await storeSignUpload(s, path), maxBytes: MAX_FILE_BYTES });
});

export const POST = handle;
export const OPTIONS = handle;

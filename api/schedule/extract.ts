import { requireUser } from '../_lib/auth';
import { ALLOWED_MIME, extractSchedule, resolveGeminiKey } from '../_lib/gemini';
import { HttpError, json, route } from '../_lib/http';
import { rateLimit } from '../_lib/limits';

// Vercel Hobby request bodies are capped at 4.5 MB; base64 inflates by 4/3, so the file limit is ~3 MB.
const MAX_BASE64 = 4_000_000;
const MAX_TEXT = 20_000;

export const handle = route('POST', async (req) => {
  const uid = await requireUser(req);
  rateLimit(`extract:${uid}`, 15, 60 * 60 * 1000);
  const key = resolveGeminiKey(req);
  if (!key) throw new HttpError(503, 'AI import is not configured on the server yet.', 'not_configured');

  const body = (await req.json().catch(() => null)) as { mimeType?: unknown; dataBase64?: unknown; text?: unknown } | null;
  if (!body || typeof body !== 'object') throw new HttpError(400, 'Invalid request.', 'bad_request');
  const dataBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64 : undefined;
  const text = typeof body.text === 'string' ? body.text.trim() : undefined;
  if (!dataBase64 && !text) throw new HttpError(400, 'Send a file or some text.', 'bad_request');
  if (dataBase64) {
    if (!ALLOWED_MIME.includes(body.mimeType as never)) throw new HttpError(415, 'Use a PNG, JPEG, WebP or PDF file.', 'bad_type');
    if (dataBase64.length > MAX_BASE64) throw new HttpError(413, 'That file is too large (about 3 MB maximum).', 'too_large');
    if (!/^[A-Za-z0-9+/=]+$/.test(dataBase64)) throw new HttpError(400, 'File data is not valid base64.', 'bad_request');
  }
  if (text && text.length > MAX_TEXT) throw new HttpError(413, 'That text is too long.', 'too_large');

  const result = await extractSchedule(
    { mimeType: body.mimeType as string | undefined, dataBase64, text },
    { ...key, model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite' },
  );
  return json(result);
});

export const POST = handle;
export const OPTIONS = handle;

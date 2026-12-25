import { extractSchedule, resolveGeminiKey } from '../../api/_lib/gemini';
import { requireUser } from '../../api/_lib/auth';
import { HttpError, json, route } from '../../api/_lib/http';
import { rateLimit } from '../../api/_lib/limits';
import type { NormalizedSchedule } from '../../packages/contracts/src/schedule';

// Render free instances have 512 MB RAM and no request-body cap like Vercel's 4.5 MB, so larger files are handled here.
export const MAX_FILE_BYTES = 12_000_000;
const MIMES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
const MIN_TEXT_LAYER = 200; // below this a PDF is treated as a scan and sent to Gemini as a file

export type PdfText = (bytes: Uint8Array) => Promise<string>;

export async function pdfText(bytes: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: true });
  return text;
}

export interface Deps { getPdfText?: PdfText; fetchImpl?: typeof fetch }

export function makeExtractHandler(deps: Deps = {}) {
  return route('POST', async (req) => {
    const uid = await requireUser(req);
    rateLimit(`worker-extract:${uid}`, 10, 60 * 60 * 1000);
    const key = resolveGeminiKey(req);
    if (!key) throw new HttpError(503, 'AI import is not configured on the server yet.', 'not_configured');

    const body = (await req.json().catch(() => null)) as { mimeType?: unknown; dataBase64?: unknown } | null;
    const b64 = typeof body?.dataBase64 === 'string' ? body.dataBase64 : '';
    if (!b64) throw new HttpError(400, 'Send a file.', 'bad_request');
    if (!MIMES.includes(body?.mimeType as string)) throw new HttpError(415, 'Use a PNG, JPEG, WebP or PDF file.', 'bad_type');
    if (b64.length > MAX_FILE_BYTES * 1.4) throw new HttpError(413, 'That file is too large (12 MB maximum).', 'too_large');
    if (!/^[A-Za-z0-9+/=]+$/.test(b64)) throw new HttpError(400, 'File data is not valid base64.', 'bad_request');
    const mimeType = body!.mimeType as string;

    const cfg = { ...key, model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite', timeoutMs: 100_000, fetchImpl: deps.fetchImpl };
    let result: NormalizedSchedule;
    if (mimeType === 'application/pdf') {
      let text = '';
      try { text = (await (deps.getPdfText ?? pdfText)(new Uint8Array(Buffer.from(b64, 'base64')))).trim(); }
      catch { throw new HttpError(422, 'That PDF could not be opened.', 'bad_pdf'); }
      // A real text layer is cheaper and more accurate than reading page images, and costs no vision quota.
      result = text.length >= MIN_TEXT_LAYER
        ? await extractSchedule({ text: text.slice(0, 20_000) }, cfg)
        : await extractSchedule({ mimeType, dataBase64: b64 }, cfg);
    } else {
      result = await extractSchedule({ mimeType, dataBase64: b64 }, cfg);
    }
    return json(result);
  });
}

import { SCHEDULE_PROMPT, SCHEDULE_RESPONSE_SCHEMA, normalizeExtraction, type NormalizedSchedule } from '../../packages/contracts/src/schedule';
import { HttpError } from './http';

export const ALLOWED_MIME = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'] as const;

export interface ExtractInput { mimeType?: string; dataBase64?: string; text?: string }
export interface GeminiConfig { apiKey: string; model: string; fetchImpl?: typeof fetch; timeoutMs?: number }

export async function extractSchedule(input: ExtractInput, cfg: GeminiConfig): Promise<NormalizedSchedule> {
  const parts: unknown[] = [{ text: SCHEDULE_PROMPT }];
  if (input.dataBase64) parts.push({ inline_data: { mime_type: input.mimeType, data: input.dataBase64 } });
  if (input.text) parts.push({ text: `Timetable text:\n${input.text}` });

  const doFetch = cfg.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.apiKey },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEDULE_RESPONSE_SCHEMA, temperature: 0 },
      }),
      signal: AbortSignal.timeout(cfg.timeoutMs ?? 50_000),
    });
  } catch {
    throw new HttpError(504, 'The AI service did not respond in time. Try again.', 'upstream_timeout');
  }
  // Upstream bodies can echo user content or key hints, so they are never forwarded.
  if (res.status === 429) throw new HttpError(429, 'The free AI quota is used up for now. Try again later.', 'quota');
  if (!res.ok) throw new HttpError(502, 'The AI service returned an error.', 'upstream_error');

  const body = (await res.json().catch(() => null)) as { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[]; promptFeedback?: { blockReason?: string } } | null;
  if (body?.promptFeedback?.blockReason) throw new HttpError(422, 'The file was refused by the AI safety filter.', 'blocked');
  const text = body?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('');
  if (!text) throw new HttpError(502, 'The AI service returned nothing.', 'empty');
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new HttpError(502, 'The AI response could not be read.', 'bad_json'); }
  return normalizeExtraction(parsed);
}

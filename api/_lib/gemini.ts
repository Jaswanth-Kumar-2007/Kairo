import { SCHEDULE_PROMPT, SCHEDULE_RESPONSE_SCHEMA, normalizeExtraction, type NormalizedSchedule } from '../../packages/contracts/src/schedule';
import { ASSISTANT_RESPONSE_SCHEMA, assistantContextText, assistantSystemPrompt, normalizeAssistantReply, type AssistantContext, type AssistantMode, type AssistantReply } from '../../packages/contracts/src/assistant';
import { HttpError } from './http';

export const ALLOWED_MIME = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'] as const;

export interface ExtractInput { mimeType?: string; dataBase64?: string; text?: string }
/**
 * Picks the Gemini key for a request: the user's own key (header `x-gemini-key`, set per app in Settings so they can swap it when
 * credits run out) or the server's shared key. The key is used for this one call and is never stored or logged.
 */
export function resolveGeminiKey(req: Request, env: Record<string, string | undefined> = process.env): { apiKey: string; userKey: boolean } | null {
  const given = req.headers.get('x-gemini-key')?.trim();
  if (given) {
    if (!/^[A-Za-z0-9._-]{20,256}$/.test(given)) throw new HttpError(400, 'That does not look like a Gemini API key.', 'bad_key');
    return { apiKey: given, userKey: true };
  }
  return env.GEMINI_API_KEY ? { apiKey: env.GEMINI_API_KEY, userKey: false } : null;
}

export interface GeminiConfig { apiKey: string; /** true when the key is the user's own (sent by their device) */ userKey?: boolean; model: string; fetchImpl?: typeof fetch; timeoutMs?: number; retryDelayMs?: number }

/** One Gemini call that returns the model's JSON text. All upstream failures are mapped to safe errors; upstream bodies are never forwarded. */
export async function callGemini(cfg: GeminiConfig, body: Record<string, unknown>): Promise<unknown> {
  const doFetch = cfg.fetchImpl ?? fetch;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`;
  const send = () => doFetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.apiKey },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(cfg.timeoutMs ?? 50_000),
  });
  let res: Response;
  try {
    res = await send();
    // Gemini returns 503 during demand spikes; one quick retry usually succeeds.
    if (res.status === 503 || res.status === 500) { await new Promise((r) => setTimeout(r, cfg.retryDelayMs ?? 1200)); res = await send(); }
  } catch {
    throw new HttpError(504, 'The AI service did not respond in time. Try again.', 'upstream_timeout');
  }
  if (cfg.userKey && (res.status === 400 || res.status === 401 || res.status === 403)) throw new HttpError(400, 'Gemini rejected your AI key. Check it in Settings, or remove it to use the shared key.', 'bad_key');
  if (res.status === 429) throw new HttpError(429, cfg.userKey ? 'Your Gemini key has no quota left. Replace it in Settings, or remove it to use the shared key.' : 'The free AI quota is used up for now. Try again later.', 'quota');
  if (res.status === 404) { console.error('gemini model not available:', cfg.model); throw new HttpError(502, 'The AI model is not available. The server needs a new model name.', 'model_unavailable'); }
  if (res.status === 503) throw new HttpError(503, 'The AI service is busy right now. Try again in a moment.', 'busy');
  if (!res.ok) throw new HttpError(502, 'The AI service returned an error.', 'upstream_error');

  const reply = (await res.json().catch(() => null)) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; promptFeedback?: { blockReason?: string } } | null;
  if (reply?.promptFeedback?.blockReason) throw new HttpError(422, 'The request was refused by the AI safety filter.', 'blocked');
  const text = reply?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('');
  if (!text) throw new HttpError(502, 'The AI service returned nothing.', 'empty');
  try { return JSON.parse(text); } catch { throw new HttpError(502, 'The AI response could not be read.', 'bad_json'); }
}

export async function extractSchedule(input: ExtractInput, cfg: GeminiConfig): Promise<NormalizedSchedule> {
  const parts: unknown[] = [{ text: SCHEDULE_PROMPT }];
  if (input.dataBase64) parts.push({ inline_data: { mime_type: input.mimeType, data: input.dataBase64 } });
  if (input.text) parts.push({ text: `Timetable text:\n${input.text}` });
  const parsed = await callGemini(cfg, {
    contents: [{ role: 'user', parts }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEDULE_RESPONSE_SCHEMA, temperature: 0 },
  });
  return normalizeExtraction(parsed);
}

export async function askAssistant(input: { mode: AssistantMode; message: string; history: { role: 'user' | 'model'; text: string }[]; context: AssistantContext }, cfg: GeminiConfig): Promise<AssistantReply> {
  const turns = input.history.map((h) => ({ role: h.role, parts: [{ text: h.text }] }));
  const last = input.mode === 'plan' ? 'Plan my day.' : input.message;
  const parsed = await callGemini(cfg, {
    systemInstruction: { parts: [{ text: assistantSystemPrompt(input.mode) }] },
    contents: [
      { role: 'user', parts: [{ text: assistantContextText(input.context) }] },
      { role: 'model', parts: [{ text: '{"reply":"Context received.","actions":[]}' }] },
      ...turns,
      { role: 'user', parts: [{ text: last }] },
    ],
    generationConfig: { responseMimeType: 'application/json', responseSchema: ASSISTANT_RESPONSE_SCHEMA, temperature: input.mode === 'chat' ? 0.4 : 0.2 },
  });
  return normalizeAssistantReply(parsed, input.context);
}

import { HttpError } from './http';
import { callGemini, type GeminiConfig } from './gemini';

/**
 * Provider-neutral AI calls. The user may pick their own provider, model and key in Settings (kept on their device, sent per request
 * in headers). That choice is tried FIRST. If it fails for a reason the user cannot fix mid-request (bad key, no quota, provider
 * down, model missing, unreadable answer, file type the provider cannot read), Kairo's shared Gemini key on the server answers instead,
 * and the response says so. Keys are used for one call and never stored or logged. Provider addresses are fixed here, so a client can
 * never point the server at another host.
 */
export const PROVIDERS = {
  gemini: { label: 'Google Gemini', defaultModel: '' },
  openai: { label: 'OpenAI', defaultModel: 'gpt-4o-mini', base: 'https://api.openai.com/v1' },
  anthropic: { label: 'Anthropic Claude', defaultModel: 'claude-haiku-5-5', base: 'https://api.anthropic.com/v1' },
  groq: { label: 'Groq', defaultModel: 'llama-3.3-70b-versatile', base: 'https://api.groq.com/openai/v1' },
  openrouter: { label: 'OpenRouter', defaultModel: 'openrouter/auto', base: 'https://openrouter.ai/api/v1' },
  nvidia: { label: 'NVIDIA (Nemotron, NIM)', defaultModel: 'nvidia/nemotron-3.5-lightning-30b-a3b', base: 'https://integrate.api.nvidia.com/v1' },
} as const;
export type ProviderId = keyof typeof PROVIDERS;
export const isProvider = (v: unknown): v is ProviderId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(PROVIDERS, v);

export interface UserAi { provider: ProviderId; model: string; apiKey: string }
export interface SharedAi { apiKey: string; model: string }
export interface AiSetup { user?: UserAi; shared?: SharedAi; fetchImpl?: typeof fetch; timeoutMs?: number; retryDelayMs?: number }
export interface AiMeta { via: 'user' | 'shared'; provider: ProviderId; model: string; fellBack: boolean; reason?: string }

const KEY_OK = /^[A-Za-z0-9._\-:~]{16,256}$/;
const MODEL_OK = /^[A-Za-z0-9._:\/-]{1,80}$/;

/** Reads the caller's own AI settings (headers x-ai-provider / x-ai-model / x-ai-key, or the older x-gemini-key) and the server's shared key. */
export function resolveAi(req: Request, env: Record<string, string | undefined> = process.env): AiSetup {
  const h = (n: string) => req.headers.get(n)?.trim() || '';
  let user: UserAi | undefined;
  const key = h('x-ai-key'), legacy = h('x-gemini-key');
  if (key || legacy) {
    const provider = key ? (h('x-ai-provider') || 'gemini') : 'gemini';
    if (!isProvider(provider)) throw new HttpError(400, 'That AI provider is not supported.', 'bad_provider');
    const apiKey = key || legacy;
    if (!KEY_OK.test(apiKey)) throw new HttpError(400, `That does not look like a ${PROVIDERS[provider].label} API key.`, 'bad_key');
    const model = key ? h('x-ai-model') : '';
    if (model && !MODEL_OK.test(model)) throw new HttpError(400, 'That model name is not valid.', 'bad_model');
    user = { provider, apiKey, model: model || (provider === 'gemini' ? (env.GEMINI_MODEL || 'gemini-3.5-flash-lite') : PROVIDERS[provider].defaultModel) };
  }
  // x-ai-strict: the caller is walking its own list of providers, so a failure must come back as an error (the shared key is the caller's last step).
  // x-ai-private: the request carries private content (such as mail). It is never sent to the shared key; without the caller's own key it is refused.
  const strict = h('x-ai-strict') === '1' && !!user, priv = h('x-ai-private') === '1';
  if (priv && !user) throw new HttpError(400, 'Add your own AI key in Settings to use this with private data.', 'private_needs_key');
  const shared = strict || priv ? undefined : env.GEMINI_API_KEY ? { apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL || 'gemini-3.5-flash-lite' } : undefined;
  return { user, shared };
}

export interface LlmFile { mime: string; data: string }
export interface LlmTurn { role: 'user' | 'model'; text: string; files?: LlmFile[] }
export interface LlmRequest {
  system?: string; turns: LlmTurn[];
  /** Gemini-style response schema. Gemini enforces it; other providers get it as instructions. */
  schema: Record<string, unknown>; temperature: number;
}

function geminiBody(r: LlmRequest): Record<string, unknown> {
  return {
    ...(r.system ? { systemInstruction: { parts: [{ text: r.system }] } } : {}),
    contents: r.turns.map((t) => ({ role: t.role, parts: [{ text: t.text }, ...(t.files ?? []).map((f) => ({ inline_data: { mime_type: f.mime, data: f.data } }))] })),
    generationConfig: { responseMimeType: 'application/json', responseSchema: r.schema, temperature: r.temperature },
  };
}

const schemaNote = (r: LlmRequest) => `${r.system ? r.system + '\n\n' : ''}Reply with ONE JSON object and nothing else (no markdown, no code fence). It must match this schema (types are written in capitals):\n${JSON.stringify(r.schema)}`;

/** Models sometimes wrap JSON in prose or a code fence. Take the outermost object. */
export function parseJsonLoose(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(t); } catch { /* try the outermost braces */ }
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch { /* fall through */ } }
  throw new HttpError(502, 'The AI response could not be read.', 'bad_json');
}

function mapStatus(provider: ProviderId, status: number): HttpError {
  const name = PROVIDERS[provider].label;
  if (status === 401 || status === 403) return new HttpError(400, `${name} rejected your key.`, 'bad_key');
  if (status === 429) return new HttpError(429, `Your ${name} key has no quota or hit its rate limit.`, 'quota');
  if (status === 404 || status === 410) return new HttpError(502, `${name} does not offer that model (any more).`, 'model_unavailable');
  if (status === 408 || status === 504) return new HttpError(504, `${name} did not respond in time.`, 'upstream_timeout');
  if (status === 503 || status === 529) return new HttpError(503, `${name} is busy right now.`, 'busy');
  return new HttpError(502, `${name} returned an error.`, 'upstream_error');
}

async function post(f: typeof fetch, url: string, headers: Record<string, string>, body: unknown, timeoutMs: number): Promise<Response> {
  try { return await f(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) }); }
  catch { throw new HttpError(504, 'The AI service did not respond in time.', 'upstream_timeout'); }
}

async function callOpenAiCompatible(u: UserAi, r: LlmRequest, f: typeof fetch, timeoutMs: number): Promise<unknown> {
  const base = (PROVIDERS[u.provider] as { base: string }).base;
  const messages: unknown[] = [{ role: 'system', content: schemaNote(r) }];
  for (const t of r.turns) {
    const files = t.files ?? [];
    if (files.some((x) => x.mime === 'application/pdf')) throw new HttpError(422, `${PROVIDERS[u.provider].label} cannot read PDF files here.`, 'unsupported_file');
    messages.push({ role: t.role === 'model' ? 'assistant' : 'user', content: files.length ? [{ type: 'text', text: t.text }, ...files.map((x) => ({ type: 'image_url', image_url: { url: `data:${x.mime};base64,${x.data}` } }))] : t.text });
  }
  const res = await post(f, `${base}/chat/completions`, { authorization: `Bearer ${u.apiKey}` }, { model: u.model, messages, temperature: r.temperature, ...(u.provider === 'nvidia' ? {} : { response_format: { type: 'json_object' } }) }, timeoutMs);
  if (!res.ok) throw mapStatus(u.provider, res.status);
  const j = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string } }[] } | null;
  const text = j?.choices?.[0]?.message?.content;
  if (!text) throw new HttpError(502, 'The AI service returned nothing.', 'empty');
  return parseJsonLoose(text);
}

async function callAnthropic(u: UserAi, r: LlmRequest, f: typeof fetch, timeoutMs: number): Promise<unknown> {
  const messages = r.turns.map((t) => ({
    role: t.role === 'model' ? 'assistant' : 'user',
    content: t.files?.length ? [...t.files.map((x) => ({ type: x.mime === 'application/pdf' ? 'document' : 'image', source: { type: 'base64', media_type: x.mime, data: x.data } })), { type: 'text', text: t.text }] : t.text,
  }));
  const res = await post(f, `${PROVIDERS.anthropic.base}/messages`, { 'x-api-key': u.apiKey, 'anthropic-version': '2023-06-01' }, { model: u.model, max_tokens: 4096, system: schemaNote(r), messages, temperature: Math.min(r.temperature, 1) }, timeoutMs);
  if (!res.ok) throw mapStatus('anthropic', res.status);
  const j = (await res.json().catch(() => null)) as { content?: { type?: string; text?: string }[] } | null;
  const text = j?.content?.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('');
  if (!text) throw new HttpError(502, 'The AI service returned nothing.', 'empty');
  return parseJsonLoose(text);
}

async function callUser(setup: AiSetup, r: LlmRequest): Promise<unknown> {
  const u = setup.user!, f = setup.fetchImpl ?? fetch, timeoutMs = setup.timeoutMs ?? 45_000;
  if (u.provider === 'gemini') return callGemini({ apiKey: u.apiKey, userKey: true, model: u.model, fetchImpl: setup.fetchImpl, timeoutMs, retryDelayMs: setup.retryDelayMs }, geminiBody(r));
  if (u.provider === 'anthropic') return callAnthropic(u, r, f, timeoutMs);
  return callOpenAiCompatible(u, r, f, timeoutMs);
}

/** Failures after which the shared key may help. A safety-filter refusal is not retried: the same content would be refused again. */
const FALLBACK_CODES = new Set(['bad_key', 'quota', 'upstream_error', 'upstream_timeout', 'busy', 'model_unavailable', 'empty', 'bad_json', 'unsupported_file']);

export async function runLlm(setup: AiSetup, r: LlmRequest): Promise<{ data: unknown; meta: AiMeta }> {
  const shared = setup.shared;
  let reason: string | undefined;
  if (setup.user) {
    try {
      return { data: await callUser(setup, r), meta: { via: 'user', provider: setup.user.provider, model: setup.user.model, fellBack: false } };
    } catch (e) {
      if (!(e instanceof HttpError) || !shared || !FALLBACK_CODES.has(e.code)) throw e;
      reason = e.message;
      console.error('own AI failed, using the shared key:', setup.user.provider, e.code);
    }
  }
  if (!shared) throw new HttpError(503, 'The assistant is not configured on the server yet.', 'not_configured');
  const cfg: GeminiConfig = { apiKey: shared.apiKey, model: shared.model, fetchImpl: setup.fetchImpl, timeoutMs: setup.timeoutMs, retryDelayMs: setup.retryDelayMs };
  const data = await callGemini(cfg, geminiBody(r));
  return { data, meta: { via: 'shared', provider: 'gemini', model: shared.model, fellBack: reason !== undefined, ...(reason ? { reason } : {}) } };
}

const NOT_CHAT = /embed|whisper|tts|dall-e|moderation|imagen|image|audio|realtime|guard|rerank|transcribe|speech|vision-preview|lyria|robotics|computer-use|nano-banana|deep-research|antigravity|customtools|retriever|nvclip|detector|gliner|calibration|riva|topic-control|cosmos|decision/i;

/** Asks the provider which models this key can use. Used by Settings to fill the model list. Nothing is stored. */
export async function listModels(u: Pick<UserAi, 'provider' | 'apiKey'>, f: typeof fetch = fetch, timeoutMs = 15_000): Promise<string[]> {
  let url: string, headers: Record<string, string>;
  if (u.provider === 'gemini') { url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200'; headers = { 'x-goog-api-key': u.apiKey }; }
  else if (u.provider === 'anthropic') { url = `${PROVIDERS.anthropic.base}/models?limit=100`; headers = { 'x-api-key': u.apiKey, 'anthropic-version': '2023-06-01' }; }
  else { url = `${(PROVIDERS[u.provider] as { base: string }).base}/models`; headers = { authorization: `Bearer ${u.apiKey}` }; }
  let res: Response;
  try { res = await f(url, { headers, signal: AbortSignal.timeout(timeoutMs) }); }
  catch { throw new HttpError(504, `${PROVIDERS[u.provider].label} did not respond in time.`, 'upstream_timeout'); }
  if (!res.ok) throw mapStatus(u.provider, res.status === 404 ? 502 : res.status);
  const j = (await res.json().catch(() => null)) as { data?: { id?: string }[]; models?: { name?: string; supportedGenerationMethods?: string[] }[] } | null;
  let ids: string[];
  if (u.provider === 'gemini') ids = (j?.models ?? []).filter((m) => m.supportedGenerationMethods?.includes('generateContent')).map((m) => (m.name ?? '').replace(/^models\//, ''));
  else ids = (j?.data ?? []).map((m) => m.id ?? '');
  return [...new Set(ids.filter((id) => id && MODEL_OK.test(id) && !NOT_CHAT.test(id)))].sort((a, b) => a.localeCompare(b)).slice(0, 500);
}

/** One tiny real request with the user's own provider, model and key, and NO fallback, so the answer is about their setup only. */
export async function testUserAi(u: UserAi, opts: Pick<AiSetup, 'fetchImpl' | 'timeoutMs' | 'retryDelayMs'> = {}): Promise<{ ms: number }> {
  const t0 = Date.now();
  const data = await callUser({ user: u, ...opts }, {
    system: 'You are a connection test. Reply with JSON {"ok": true}.', turns: [{ role: 'user', text: 'ping' }],
    schema: { type: 'OBJECT', properties: { ok: { type: 'BOOLEAN' } }, required: ['ok'] }, temperature: 0,
  });
  if (!data || typeof data !== 'object') throw new HttpError(502, 'The AI response could not be read.', 'bad_json');
  return { ms: Date.now() - t0 };
}

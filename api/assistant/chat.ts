import { ASSISTANT_LIMITS, ASSISTANT_MODES, type AssistantContext, type AssistantMode } from '../../packages/contracts/src/assistant';
import { requireUser } from '../_lib/auth';
import { askAssistant } from '../_lib/gemini';
import { resolveAi } from '../_lib/ai';
import { HttpError, json, route } from '../_lib/http';
import { rateLimit } from '../_lib/limits';

const isStr = (v: unknown): v is string => typeof v === 'string';

/** Stateless assistant: the device sends a compact snapshot of the user's data with each request; nothing is stored here. */
export const handle = route('POST', async (req) => {
  const uid = await requireUser(req);
  rateLimit(`assistant:${uid}`, 80, 60 * 60 * 1000);   // one question can try several of the user's providers, each counts
  const ai = resolveAi(req);
  if (!ai.user && !ai.shared) throw new HttpError(503, 'The assistant is not configured on the server yet.', 'not_configured');

  const raw = await req.text();
  if (raw.length > ASSISTANT_LIMITS.contextBytes + 40_000) throw new HttpError(413, 'That request is too large.', 'too_large');
  let b: { mode?: unknown; message?: unknown; history?: unknown; context?: unknown } | null = null;
  try { b = JSON.parse(raw); } catch { /* handled below */ }
  if (!b || typeof b !== 'object') throw new HttpError(400, 'Invalid request.', 'bad_request');

  const mode = b.mode as AssistantMode;
  if (!ASSISTANT_MODES.includes(mode)) throw new HttpError(400, 'Invalid request.', 'bad_request');
  const message = isStr(b.message) ? b.message.trim() : '';
  if (mode !== 'plan' && !message) throw new HttpError(400, 'Type a message first.', 'bad_request');
  const maxMessage = mode === 'email' ? ASSISTANT_LIMITS.emailMessage : ASSISTANT_LIMITS.message;
  if (message.length > maxMessage) throw new HttpError(413, `Keep it under ${maxMessage} characters.`, 'too_large');

  const c = b.context as Partial<AssistantContext> | undefined;
  if (!c || !isStr(c.nowLocal) || !isStr(c.tz) || !Array.isArray(c.tasks)) throw new HttpError(400, 'Invalid request.', 'bad_request');
  if (JSON.stringify(c).length > ASSISTANT_LIMITS.contextBytes) throw new HttpError(413, 'Too much data to send to the assistant.', 'too_large');
  const context: AssistantContext = {
    nowLocal: c.nowLocal.slice(0, 16), weekday: isStr(c.weekday) ? c.weekday.slice(0, 12) : '', tz: c.tz.slice(0, 64),
    tasks: c.tasks.slice(0, 60), classes: Array.isArray(c.classes) ? c.classes.slice(0, 60) : [], events: Array.isArray(c.events) ? c.events.slice(0, 30) : [],
    goals: Array.isArray(c.goals) ? c.goals.slice(0, 20) : [], notes: Array.isArray(c.notes) ? c.notes.slice(0, 8) : [],
  };
  const history = (Array.isArray(b.history) ? b.history : []).slice(-ASSISTANT_LIMITS.historyTurns).flatMap((h: { role?: unknown; text?: unknown }) =>
    (h?.role === 'user' || h?.role === 'model') && isStr(h.text) ? [{ role: h.role as 'user' | 'model', text: h.text.slice(0, ASSISTANT_LIMITS.historyChars) }] : []);

  // Mail is private: only the caller's own provider may see it, never Kairo's shared key, whatever the caller's headers said.
  if (mode === 'email' && !ai.user) throw new HttpError(400, 'Add your own AI key in Settings to use this with private data.', 'private_needs_key');
  return json(await askAssistant({ mode, message, history, context }, { ...ai, ...(mode === 'email' ? { shared: undefined } : {}), timeoutMs: 45_000 }));
});

export const POST = handle;
export const OPTIONS = handle;

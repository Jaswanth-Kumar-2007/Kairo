import { AI_KEY_PATTERN, AI_MODEL_PATTERN, AI_PROVIDER_IDS, aiProvider, type AiProviderId } from '@kairo/contracts';

// Optional bring-your-own AI: provider, model and key. Stored ONLY in this app's local storage (each app keeps its own: web, desktop,
// extension), never in Firestore. It is sent as headers with AI requests and is tried first; if it fails, Kairo's shared AI answers.
const KEY = 'kairo.ai';
const OLD_KEY = 'kairo.geminiKey';
export { AI_KEY_PATTERN };
export interface AiConfig { provider: AiProviderId; model: string; key: string }

export function getAiConfig(): AiConfig | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const j = JSON.parse(raw) as Partial<AiConfig>;
      if (j.provider && (AI_PROVIDER_IDS as readonly string[]).includes(j.provider) && typeof j.key === 'string' && AI_KEY_PATTERN.test(j.key) && (!j.model || AI_MODEL_PATTERN.test(j.model))) return { provider: j.provider, model: j.model ?? '', key: j.key };
    }
    const old = localStorage.getItem(OLD_KEY)?.trim(); // from before providers existed
    if (old && AI_KEY_PATTERN.test(old)) return { provider: 'gemini', model: '', key: old };
  } catch { /* storage unavailable: use the shared AI */ }
  return null;
}
export function setAiConfig(c: AiConfig): void {
  const key = c.key.trim(), model = c.model.trim();
  if (!AI_KEY_PATTERN.test(key)) throw new Error(`That does not look like a ${aiProvider(c.provider).label} API key (16 to 256 letters, digits and . _ - : ~).`);
  if (model && !AI_MODEL_PATTERN.test(model)) throw new Error('That model name is not valid (letters, digits and . _ - : /).');
  localStorage.setItem(KEY, JSON.stringify({ provider: c.provider, model, key }));
  localStorage.removeItem(OLD_KEY);
}
export function clearAiConfig(): void { try { localStorage.removeItem(KEY); localStorage.removeItem(OLD_KEY); } catch { /* ignore */ } }
/** Headers for AI requests; empty when the user has not set their own. */
export function aiHeaders(): Record<string, string> {
  const c = getAiList().find((e) => e.enabled);
  return c ? entryHeaders(c) : {};
}

// ---- Several providers, tried in order ----
/** One of your AI providers. The list is tried top to bottom; the first that answers wins. Stored only on this device. */
export interface AiEntry extends AiConfig { id: string; enabled: boolean; /** may receive private content such as mail */ allowPrivate: boolean }
const LIST_KEY = 'kairo.ai.list';
export const AI_LIST_MAX = 6;
const valid = (j: Partial<AiEntry>): j is AiEntry => !!j && typeof j.id === 'string' && !!j.provider && (AI_PROVIDER_IDS as readonly string[]).includes(j.provider) && typeof j.key === 'string' && AI_KEY_PATTERN.test(j.key) && (!j.model || AI_MODEL_PATTERN.test(j.model));
export function getAiList(): AiEntry[] {
  try {
    const raw = localStorage.getItem(LIST_KEY);
    if (raw) return (JSON.parse(raw) as Partial<AiEntry>[]).filter(valid).map((e) => ({ ...e, enabled: e.enabled !== false, allowPrivate: e.allowPrivate === true })).slice(0, AI_LIST_MAX);
    const one = getAiConfig();   // a key saved by an older version becomes the first entry
    if (one) return [{ ...one, id: 'k' + Date.now().toString(36), enabled: true, allowPrivate: false }];
  } catch { /* storage unavailable */ }
  return [];
}
export function saveAiList(list: AiEntry[]): void {
  localStorage.setItem(LIST_KEY, JSON.stringify(list.slice(0, AI_LIST_MAX)));
  localStorage.removeItem(KEY); localStorage.removeItem(OLD_KEY);
}
export function newAiEntry(c: AiConfig): AiEntry {
  const key = c.key.trim(), model = c.model.trim();
  if (!AI_KEY_PATTERN.test(key)) throw new Error(`That does not look like a ${aiProvider(c.provider).label} API key (16 to 256 letters, digits and . _ - : ~).`);
  if (model && !AI_MODEL_PATTERN.test(model)) throw new Error('That model name is not valid (letters, digits and . _ - : /).');
  return { provider: c.provider, model, key, id: 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), enabled: true, allowPrivate: false };
}
export const entryHeaders = (e: AiConfig): Record<string, string> => ({ 'x-ai-provider': e.provider, 'x-ai-key': e.key, ...(e.model ? { 'x-ai-model': e.model } : {}) });
export const maskKey = (k: string) => `${k.slice(0, 4)}…${k.slice(-4)}`;

/** AI providers a user can bring their own key for. The server only ever talks to these fixed addresses (see api/_lib/ai.ts). */
export const AI_PROVIDER_IDS = ['gemini', 'openai', 'anthropic', 'groq', 'openrouter', 'nvidia'] as const;
export type AiProviderId = (typeof AI_PROVIDER_IDS)[number];

export interface AiProviderInfo {
  id: AiProviderId; label: string;
  /** Used when the model box is left empty. Empty for Gemini: the server picks its current default. */
  defaultModel: string;
  /** Suggestions only; any model name the provider accepts can be typed. */
  models: string[];
  keyUrl: string; canReadPdf: boolean;
}

export const AI_PROVIDERS: AiProviderInfo[] = [
  { id: 'gemini', label: 'Google Gemini', defaultModel: '', models: ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-2.5-flash', 'gemini-2.5-pro'], keyUrl: 'https://aistudio.google.com/apikey', canReadPdf: true },
  { id: 'openai', label: 'OpenAI', defaultModel: 'gpt-4o-mini', models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'], keyUrl: 'https://platform.openai.com/api-keys', canReadPdf: false },
  { id: 'anthropic', label: 'Anthropic Claude', defaultModel: 'claude-haiku-5-5', models: ['claude-haiku-5-5', 'claude-sonnet-5-6', 'claude-opus-5-6'], keyUrl: 'https://console.anthropic.com/settings/keys', canReadPdf: true },
  { id: 'groq', label: 'Groq', defaultModel: 'llama-3.3-70b-versatile', models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'], keyUrl: 'https://console.groq.com/keys', canReadPdf: false },
  { id: 'openrouter', label: 'OpenRouter', defaultModel: 'openrouter/auto', models: ['openrouter/auto', 'google/gemini-2.5-flash', 'meta-llama/llama-3.3-70b-instruct'], keyUrl: 'https://openrouter.ai/keys', canReadPdf: false },
  { id: 'nvidia', label: 'NVIDIA (Nemotron, NIM)', defaultModel: 'nvidia/nemotron-3.5-lightning-30b-a3b', models: ['nvidia/nemotron-3.5-lightning-30b-a3b', 'nvidia/nemotron-3-ultra-550b-a55b', 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning'], keyUrl: 'https://build.nvidia.com/settings/api-keys', canReadPdf: false },
];
export const aiProvider = (id: string): AiProviderInfo => AI_PROVIDERS.find((p) => p.id === id) ?? AI_PROVIDERS[0]!;

/** What the server reports about who answered. */
export interface AiMeta { via: 'user' | 'shared'; provider: AiProviderId; model: string; fellBack: boolean; reason?: string }
export const AI_KEY_PATTERN = /^[A-Za-z0-9._\-:~]{16,256}$/;
export const AI_MODEL_PATTERN = /^[A-Za-z0-9._:/-]{1,80}$/;

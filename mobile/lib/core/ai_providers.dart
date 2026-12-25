/// Providers a user can bring their own key for. Mirrors packages/contracts/src/aiProviders.ts; the server only talks to fixed addresses.
class AiProvider {
  const AiProvider(this.id, this.label, this.defaultModel, this.models, this.keyUrl, this.canReadPdf);
  final String id, label, defaultModel, keyUrl;
  final List<String> models;
  final bool canReadPdf;
}

const aiProviders = <AiProvider>[
  AiProvider('gemini', 'Google Gemini', '', ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-2.5-flash', 'gemini-2.5-pro'], 'aistudio.google.com/apikey', true),
  AiProvider('openai', 'OpenAI', 'gpt-4o-mini', ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'], 'platform.openai.com/api-keys', false),
  AiProvider('anthropic', 'Anthropic Claude', 'claude-haiku-5-5', ['claude-haiku-5-5', 'claude-sonnet-5-6', 'claude-opus-5-6'], 'console.anthropic.com/settings/keys', true),
  AiProvider('groq', 'Groq', 'llama-3.3-70b-versatile', ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'], 'console.groq.com/keys', false),
  AiProvider('openrouter', 'OpenRouter', 'openrouter/auto', ['openrouter/auto', 'google/gemini-2.5-flash', 'meta-llama/llama-3.3-70b-instruct'], 'openrouter.ai/keys', false),
  AiProvider('nvidia', 'NVIDIA (Nemotron, NIM)', 'nvidia/nemotron-3.5-lightning-30b-a3b', ['nvidia/nemotron-3.5-lightning-30b-a3b', 'nvidia/nemotron-3-ultra-550b-a55b', 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning'], 'build.nvidia.com/settings/api-keys', false),
];
AiProvider aiProviderById(String id) => aiProviders.firstWhere((p) => p.id == id, orElse: () => aiProviders.first);

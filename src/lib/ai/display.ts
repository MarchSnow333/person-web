const MODEL_DISPLAY_NAMES: Record<string, string> = {
  'gemini-3-flash-preview': 'Gemini 3 Flash',
  'gemini-3-pro-preview': 'Gemini 3 Pro',
  'gpt-4.1-mini': 'GPT-4.1 Mini',
  'gpt-4.1': 'GPT-4.1',
  'claude-3-5-haiku-latest': 'Claude 3.5 Haiku',
  'claude-3-5-sonnet-latest': 'Claude 3.5 Sonnet',
  'claude-sonnet-4-5': 'Claude Sonnet 4.5',
  'openai/gpt-4.1-mini': 'OpenAI / GPT-4.1 Mini',
  'google/gemini-3-flash-preview': 'Google / Gemini 3 Flash',
  'anthropic/claude-3.5-haiku': 'Anthropic / Claude 3.5 Haiku',
  'deepseek/deepseek-chat': 'DeepSeek / DeepSeek Chat',
  'qwen/qwen-2.5-72b-instruct': '通义千问 / Qwen 2.5 72B',
  'deepseek-chat': 'DeepSeek Chat',
  'deepseek-reasoner': 'DeepSeek Reasoner',
  'doubao-seed-2-0-mini-260428': '豆包 Seed 2.0 Mini',
  'doubao-seed-2-0-mini-260215': '豆包 Seed 2.0 Mini（260215）',
  'doubao-seed-1-8-251228': '豆包 Seed 1.8',
  'qwen-plus': '通义千问 Plus',
  'qwen-turbo': '通义千问 Turbo',
  'qwen-max': '通义千问 Max',
  'qwen-long': '通义千问 Long',
  'moonshot-v1-8k': 'Kimi 8K',
  'moonshot-v1-32k': 'Kimi 32K',
  'moonshot-v1-128k': 'Kimi 128K',
  'glm-4-flash': '智谱 GLM-4 Flash',
  'glm-4-plus': '智谱 GLM-4 Plus',
  'glm-4-air': '智谱 GLM-4 Air',
  'ernie-4.0-turbo-8k': '文心 ERNIE 4.0 Turbo',
  'ernie-3.5-8k': '文心 ERNIE 3.5',
  'ernie-speed-8k': '文心 ERNIE Speed',
  'grok-3-mini': 'Grok 3 Mini',
  'grok-3': 'Grok 3',
  'grok-4': 'Grok 4',
  'llama-3.1-8b-instant': 'Llama 3.1 8B Instant',
  'llama-3.3-70b-versatile': 'Llama 3.3 70B Versatile',
  'openai/gpt-oss-20b': 'OpenAI / GPT OSS 20B',
  'mistral-small-latest': 'Mistral Small',
  'mistral-large-latest': 'Mistral Large',
  'open-mistral-nemo': 'Open Mistral Nemo',
  'meta-llama/Llama-3.3-70B-Instruct-Turbo': 'Meta Llama 3.3 70B',
  'Qwen/Qwen2.5-72B-Instruct-Turbo': '通义千问 / Qwen 2.5 72B',
  'deepseek-ai/DeepSeek-V3': 'DeepSeek V3',
  'Qwen/Qwen2.5-7B-Instruct': '通义千问 / Qwen 2.5 7B',
  'Qwen/Qwen2.5-72B-Instruct': '通义千问 / Qwen 2.5 72B',
};

const MODEL_TOKEN_NAMES: Record<string, string> = {
  api: 'API',
  chat: 'Chat',
  claude: 'Claude',
  code: 'Code',
  deepseek: 'DeepSeek',
  doubao: '豆包',
  ernie: 'ERNIE',
  flash: 'Flash',
  gemini: 'Gemini',
  glm: 'GLM',
  gpt: 'GPT',
  grok: 'Grok',
  haiku: 'Haiku',
  instruct: 'Instruct',
  kimi: 'Kimi',
  latest: 'Latest',
  llama: 'Llama',
  mini: 'Mini',
  mistral: 'Mistral',
  moonshot: 'Moonshot',
  nemo: 'Nemo',
  plus: 'Plus',
  pro: 'Pro',
  qwen: 'Qwen',
  reasoner: 'Reasoner',
  seed: 'Seed',
  sonnet: 'Sonnet',
  turbo: 'Turbo',
};

function formatModelSegment(segment: string) {
  return segment
    .split(/[-_]/)
    .filter(Boolean)
    .map((token) => MODEL_TOKEN_NAMES[token.toLowerCase()] ?? token)
    .join(' ');
}

export function getModelDisplayName(modelId: string) {
  const knownName = MODEL_DISPLAY_NAMES[modelId];

  if (knownName) {
    return knownName;
  }

  return modelId.split('/').map(formatModelSegment).join(' / ');
}

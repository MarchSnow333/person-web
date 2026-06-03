import type { AiProviderId, AiProviderOption } from './types';
import { listOpenAICompatibleModels } from './providers/openai-compatible';

export const AI_PROVIDER_OPTIONS: AiProviderOption[] = [
  {
    id: 'gemini',
    label: 'Gemini',
    models: ['gemini-3-flash-preview', 'gemini-3-pro-preview'],
  },
  {
    id: 'openai',
    label: 'OpenAI',
    models: ['gpt-4.1-mini', 'gpt-4.1'],
  },
  {
    id: 'anthropic',
    label: 'Claude',
    models: ['claude-3-5-haiku-latest', 'claude-3-5-sonnet-latest', 'claude-sonnet-4-5'],
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    models: [
      'openai/gpt-4.1-mini',
      'google/gemini-3-flash-preview',
      'anthropic/claude-3.5-haiku',
      'deepseek/deepseek-chat',
      'qwen/qwen-2.5-72b-instruct',
    ],
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    models: ['deepseek-chat', 'deepseek-reasoner'],
  },
  {
    id: 'volcengine',
    label: '豆包 / 火山方舟',
    models: ['doubao-seed-2-0-mini-260428', 'doubao-seed-2-0-mini-260215', 'doubao-seed-1-8-251228'],
  },
  {
    id: 'dashscope',
    label: '通义千问 / 百炼',
    models: ['qwen-plus', 'qwen-turbo', 'qwen-max', 'qwen-long'],
  },
  {
    id: 'moonshot',
    label: 'Kimi / Moonshot',
    models: ['moonshot-v1-8k', 'moonshot-v1-32k', 'moonshot-v1-128k'],
  },
  {
    id: 'zhipu',
    label: '智谱 GLM',
    models: ['glm-4-flash', 'glm-4-plus', 'glm-4-air'],
  },
  {
    id: 'baidu',
    label: '百度千帆',
    models: ['ernie-4.0-turbo-8k', 'ernie-3.5-8k', 'ernie-speed-8k'],
  },
  {
    id: 'xai',
    label: 'xAI Grok',
    models: ['grok-3-mini', 'grok-3', 'grok-4'],
  },
  {
    id: 'groq',
    label: 'Groq',
    models: ['llama-3.1-8b-instant', 'llama-3.3-70b-versatile', 'openai/gpt-oss-20b'],
  },
  {
    id: 'mistral',
    label: 'Mistral AI',
    models: ['mistral-small-latest', 'mistral-large-latest', 'open-mistral-nemo'],
  },
  {
    id: 'together',
    label: 'Together AI',
    models: ['meta-llama/Llama-3.3-70B-Instruct-Turbo', 'Qwen/Qwen2.5-72B-Instruct-Turbo', 'deepseek-ai/DeepSeek-V3'],
  },
  {
    id: 'siliconflow',
    label: '硅基流动',
    models: ['Qwen/Qwen2.5-7B-Instruct', 'Qwen/Qwen2.5-72B-Instruct', 'deepseek-ai/DeepSeek-V3'],
  },
];

export const DEFAULT_PROVIDER: AiProviderId = 'gemini';

export function getProviderOption(provider: string | undefined): AiProviderOption {
  return (
    AI_PROVIDER_OPTIONS.find((option) => option.id === provider) ??
    AI_PROVIDER_OPTIONS.find((option) => option.id === DEFAULT_PROVIDER)!
  );
}

export function getConfiguredProviderOptions() {
  return AI_PROVIDER_OPTIONS.filter((option) => Boolean(getProviderApiKey(option.id)));
}

function shouldDiscoverOpenAICompatibleModels(provider: AiProviderId) {
  return provider !== 'gemini' && provider !== 'anthropic';
}

const NON_CHAT_MODEL_PATTERNS = [
  'embedding',
  'vision',
  'image',
  'seedream',
  'seedance',
  'seededit',
  'seaweed',
  '3d',
  't2i',
  'i2v',
  't2v',
  'flf2v',
  'audio',
  'speech',
  'tts',
  'asr',
  'rerank',
  'moderation',
  'ocr',
  'character',
  'translation',
  'browsing',
  'functioncall',
  'ui-tars',
  'router',
];

const CHAT_MODEL_PATTERNS = [
  'doubao',
  'deepseek',
  'kimi',
  'qwen',
  'glm',
  'ernie',
  'gpt',
  'claude',
  'llama',
  'mistral',
  'mixtral',
  'gemini',
  'grok',
  'moonshot',
  'hunyuan',
  'yi-',
  'chat',
  'instruct',
  'reasoner',
  'thinking',
  'code',
];

function isChatModel(model: string) {
  const normalizedModel = model.toLowerCase();

  if (NON_CHAT_MODEL_PATTERNS.some((pattern) => normalizedModel.includes(pattern))) {
    return false;
  }

  return CHAT_MODEL_PATTERNS.some((pattern) => normalizedModel.includes(pattern));
}

function getModelRank(model: string) {
  const normalizedModel = model.toLowerCase();
  const priorityPatterns = [
    'doubao-seed',
    'doubao-1-5',
    'doubao-pro',
    'doubao-lite',
    'deepseek-v',
    'deepseek-r',
    'kimi',
    'qwen',
    'glm',
    'ernie',
    'gpt',
    'claude',
    'llama',
    'mistral',
  ];
  const rank = priorityPatterns.findIndex((pattern) => normalizedModel.includes(pattern));

  return rank === -1 ? priorityPatterns.length : rank;
}

function filterChatModels(models: string[]) {
  return Array.from(new Set(models.filter(isChatModel))).sort((modelA, modelB) => {
    const rankDiff = getModelRank(modelA) - getModelRank(modelB);

    if (rankDiff !== 0) {
      return rankDiff;
    }

    return modelA.localeCompare(modelB);
  });
}

function getAllowedModels(provider: AiProviderId) {
  const rawValue =
    provider === 'volcengine'
      ? process.env.VOLCENGINE_ALLOWED_MODELS
      : undefined;

  return rawValue
    ?.split(',')
    .map((model) => model.trim())
    .filter(Boolean);
}

function applyAllowedModels(provider: AiProviderId, models: string[]) {
  const allowedModels = getAllowedModels(provider);

  if (!allowedModels || allowedModels.length === 0) {
    return models;
  }

  const modelSet = new Set(models);
  const availableAllowedModels = allowedModels.filter((model) => modelSet.has(model));

  return availableAllowedModels.length > 0 ? availableAllowedModels : allowedModels;
}

export async function getConfiguredProviderOptionsWithDiscoveredModels() {
  const configuredProviders = getConfiguredProviderOptions();

  return Promise.all(
    configuredProviders.map(async (option) => {
      const apiKey = getProviderApiKey(option.id);

      if (!apiKey || !shouldDiscoverOpenAICompatibleModels(option.id)) {
        return option;
      }

      try {
        const discoveredModels = await listOpenAICompatibleModels(option.id, apiKey);
        const chatModels = applyAllowedModels(option.id, filterChatModels(discoveredModels));

        if (chatModels.length === 0) {
          return option;
        }

        return {
          ...option,
          models: chatModels,
        };
      } catch {
        return option;
      }
    })
  );
}

export function normalizeModel(provider: AiProviderOption, model: string | undefined) {
  const envModel = getEnvModel(provider.id);
  const requestedModel = model?.trim();

  if (requestedModel && provider.models.includes(requestedModel)) {
    return requestedModel;
  }

  if (envModel && provider.models.includes(envModel)) {
    return envModel;
  }

  return provider.models[0];
}

export function getEnvModel(provider: AiProviderId) {
  switch (provider) {
    case 'gemini':
      return process.env.GEMINI_MODEL?.trim();
    case 'openai':
      return process.env.OPENAI_MODEL?.trim();
    case 'anthropic':
      return process.env.ANTHROPIC_MODEL?.trim();
    case 'openrouter':
      return process.env.OPENROUTER_MODEL?.trim();
    case 'deepseek':
      return process.env.DEEPSEEK_MODEL?.trim();
    case 'volcengine':
      return process.env.VOLCENGINE_MODEL?.trim();
    case 'dashscope':
      return process.env.DASHSCOPE_MODEL?.trim();
    case 'moonshot':
      return process.env.MOONSHOT_MODEL?.trim();
    case 'zhipu':
      return process.env.ZHIPU_MODEL?.trim();
    case 'baidu':
      return process.env.BAIDU_MODEL?.trim();
    case 'xai':
      return process.env.XAI_MODEL?.trim();
    case 'groq':
      return process.env.GROQ_MODEL?.trim();
    case 'mistral':
      return process.env.MISTRAL_MODEL?.trim();
    case 'together':
      return process.env.TOGETHER_MODEL?.trim();
    case 'siliconflow':
      return process.env.SILICONFLOW_MODEL?.trim();
  }
}

export function getProviderApiKey(provider: AiProviderId) {
  switch (provider) {
    case 'gemini':
      return process.env.GEMINI_API_KEY?.trim();
    case 'openai':
      return process.env.OPENAI_API_KEY?.trim();
    case 'anthropic':
      return process.env.ANTHROPIC_API_KEY?.trim();
    case 'openrouter':
      return process.env.OPENROUTER_API_KEY?.trim();
    case 'deepseek':
      return process.env.DEEPSEEK_API_KEY?.trim();
    case 'volcengine':
      return process.env.VOLCENGINE_API_KEY?.trim();
    case 'dashscope':
      return process.env.DASHSCOPE_API_KEY?.trim();
    case 'moonshot':
      return process.env.MOONSHOT_API_KEY?.trim();
    case 'zhipu':
      return process.env.ZHIPU_API_KEY?.trim();
    case 'baidu':
      return process.env.BAIDU_API_KEY?.trim();
    case 'xai':
      return process.env.XAI_API_KEY?.trim();
    case 'groq':
      return process.env.GROQ_API_KEY?.trim();
    case 'mistral':
      return process.env.MISTRAL_API_KEY?.trim();
    case 'together':
      return process.env.TOGETHER_API_KEY?.trim();
    case 'siliconflow':
      return process.env.SILICONFLOW_API_KEY?.trim();
  }
}

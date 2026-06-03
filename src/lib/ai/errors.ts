import { getModelDisplayName } from './display';
import type { AiProviderId } from './types';

const PROVIDER_LABELS: Record<AiProviderId, string> = {
  gemini: 'Gemini',
  openai: 'OpenAI',
  anthropic: 'Claude',
  openrouter: 'OpenRouter',
  deepseek: 'DeepSeek',
  volcengine: '豆包 / 火山方舟',
  dashscope: '通义千问 / 百炼',
  moonshot: 'Kimi / Moonshot',
  zhipu: '智谱 GLM',
  baidu: '百度千帆',
  xai: 'xAI Grok',
  groq: 'Groq',
  mistral: 'Mistral AI',
  together: 'Together AI',
  siliconflow: '硅基流动',
};

type ProviderErrorInput = {
  provider: AiProviderId;
  model?: string;
  status?: number;
  message?: string;
  fallback?: string;
};

export class AiProviderError extends Error {
  provider: AiProviderId;
  model?: string;
  status?: number;
  rawMessage?: string;

  constructor(publicMessage: string, input: ProviderErrorInput) {
    super(publicMessage);
    this.name = 'AiProviderError';
    this.provider = input.provider;
    this.model = input.model;
    this.status = input.status;
    this.rawMessage = input.message;
  }
}

function includesAny(value: string, patterns: string[]) {
  return patterns.some((pattern) => value.includes(pattern));
}

function getProviderLabel(provider: AiProviderId) {
  return PROVIDER_LABELS[provider] ?? provider;
}

function getProviderErrorMessage(input: ProviderErrorInput) {
  const rawMessage = input.message?.trim() ?? '';
  const normalizedMessage = rawMessage.toLowerCase();
  const providerLabel = getProviderLabel(input.provider);
  const modelLabel = input.model ? getModelDisplayName(input.model) : '所选模型';

  if (input.status === 401 || includesAny(normalizedMessage, ['invalid api key', 'invalid_api_key', 'api key not valid', 'unauthorized', 'authentication'])) {
    return `${providerLabel} 的 API Key 无效或已失效，请更换 Key 后重试。`;
  }

  if (includesAny(normalizedMessage, ['not activated', 'not activate', 'not enabled', '未开通', '未启用', '未激活'])) {
    return `当前账号还没有开通 ${modelLabel}，请在 ${providerLabel} 控制台开通该模型，或切换到已开通的模型。`;
  }

  if (input.status === 403 || includesAny(normalizedMessage, ['forbidden', 'permission denied', 'access denied', 'no permission', 'not authorized', '鉴权失败', '认证失败', '无权限'])) {
    return `${providerLabel} 当前没有调用 ${modelLabel} 的权限，请确认 Key 权限、模型开通状态和控制台授权。`;
  }

  if (input.status === 404 || includesAny(normalizedMessage, ['model not found', 'does not exist', 'not exist', 'unknown model', 'unsupported model', '模型不存在'])) {
    return `${providerLabel} 找不到 ${modelLabel}，请确认模型 ID 是否正确，或切换到控制台已开通的模型。`;
  }

  if (input.status === 429 || includesAny(normalizedMessage, ['rate limit', 'too many requests', 'request limit', '限流', '请求过于频繁'])) {
    return `${providerLabel} 请求过于频繁，请稍后再试，或切换到其他可用模型。`;
  }

  if (includesAny(normalizedMessage, ['quota', 'billing', 'balance', 'credit', 'insufficient', 'exceeded', '欠费', '余额不足', '额度不足', '超出额度'])) {
    return `${providerLabel} 当前额度不足或计费状态异常，请检查控制台余额、免费额度或账单设置。`;
  }

  if (includesAny(normalizedMessage, ['context length', 'max token', 'max_tokens', 'token limit', 'too many tokens', '上下文', 'token'])) {
    return `${modelLabel} 的上下文或输出长度超限，请缩短问题或减少页面上下文后重试。`;
  }

  if (input.status && input.status >= 500) {
    return `${providerLabel} 服务暂时不可用，请稍后重试，或切换到其他模型。`;
  }

  return input.fallback ?? `${providerLabel} 调用失败，请稍后重试。`;
}

export function createAiProviderError(input: ProviderErrorInput) {
  return new AiProviderError(getProviderErrorMessage(input), input);
}

export function createMissingApiKeyError(provider: AiProviderId) {
  return new AiProviderError(
    `服务端尚未配置 ${getProviderLabel(provider)} 的 API Key，请在 .env.local 或部署平台环境变量中配置。`,
    { provider }
  );
}

export function getPublicAiErrorMessage(error: unknown) {
  if (error instanceof AiProviderError) {
    return error.message;
  }

  if (!(error instanceof Error)) {
    return 'AI 服务暂时不可用，请稍后重试。';
  }

  if (error.name === 'TimeoutError') {
    return '模型 API 请求超时，请稍后重试，或切换到响应更快的模型。';
  }

  if (error.message === 'fetch failed') {
    return '无法连接模型服务，请检查网络、代理或稍后重试。';
  }

  return error.message || 'AI 服务暂时不可用，请稍后重试。';
}

import { buildPagePrompt, SYSTEM_PROMPT } from '../prompt';
import { createAiProviderError } from '../errors';
import type { GenerateAnswerInput, GenerateAnswerResult, GenerateAnswerStreamResult } from '../types';

type OpenAICompatibleResponse = {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
  error?: {
    message?: string;
  };
};

type OpenAICompatibleStreamChunk = {
  choices?: Array<{
    delta?: {
      content?: string;
    };
  }>;
  error?: {
    message?: string;
  };
};

type OpenAICompatibleModelsResponse = {
  data?: Array<{
    id?: string;
  }>;
};

export function getOpenAICompatibleBaseUrl(provider: GenerateAnswerInput['provider']) {
  switch (provider) {
    case 'openai':
      return 'https://api.openai.com/v1';
    case 'openrouter':
      return 'https://openrouter.ai/api/v1';
    case 'deepseek':
      return 'https://api.deepseek.com/v1';
    case 'volcengine':
      return 'https://ark.cn-beijing.volces.com/api/v3';
    case 'dashscope':
      return 'https://dashscope.aliyuncs.com/compatible-mode/v1';
    case 'moonshot':
      return 'https://api.moonshot.cn/v1';
    case 'zhipu':
      return 'https://open.bigmodel.cn/api/paas/v4';
    case 'baidu':
      return 'https://qianfan.baidubce.com/v2';
    case 'xai':
      return 'https://api.x.ai/v1';
    case 'groq':
      return 'https://api.groq.com/openai/v1';
    case 'mistral':
      return 'https://api.mistral.ai/v1';
    case 'together':
      return 'https://api.together.xyz/v1';
    case 'siliconflow':
      return 'https://api.siliconflow.cn/v1';
    default:
      throw new Error('该供应商不支持 OpenAI-compatible 调用。');
  }
}

function createTextStreamFromOpenAICompatibleResponse(response: Response) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = response.body?.getReader();

      if (!reader) {
        controller.error(new Error('模型未返回可读取的响应流。'));
        return;
      }

      let buffer = '';

      try {
        while (true) {
          const { done, value } = await reader.read();

          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            const trimmed = line.trim();

            if (!trimmed.startsWith('data:')) continue;

            const payload = trimmed.slice(5).trim();

            if (!payload || payload === '[DONE]') continue;

            const data = JSON.parse(payload) as OpenAICompatibleStreamChunk;
            const text = data.choices
              ?.map((choice) => choice.delta?.content)
              .filter((content): content is string => Boolean(content))
              .join('');

            if (text) {
              controller.enqueue(encoder.encode(text));
            }
          }
        }

        controller.close();
      } catch (error) {
        controller.error(error);
      } finally {
        reader.releaseLock();
      }
    },
  });
}

export async function generateOpenAICompatibleAnswer(
  input: GenerateAnswerInput,
  apiKey: string
): Promise<GenerateAnswerResult> {
  const response = await fetch(`${getOpenAICompatibleBaseUrl(input.provider)}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': process.env.AI_SITE_URL || 'http://localhost:3000',
      'X-Title': process.env.AI_SITE_NAME || 'TechPortal',
    },
    body: JSON.stringify({
      model: input.model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: buildPagePrompt(input.context, input.question, input.retrieval) },
      ],
      temperature: 0.2,
      max_tokens: 1200,
    }),
    signal: AbortSignal.timeout(30000),
  });

  const data = (await response.json().catch(() => null)) as OpenAICompatibleResponse | null;

  if (!response.ok) {
    throw createAiProviderError({
      provider: input.provider,
      model: input.model,
      status: response.status,
      message: data?.error?.message,
      fallback: '模型 API 请求失败。',
    });
  }

  const answer = data?.choices?.[0]?.message?.content?.trim() ?? '';

  if (!answer) {
    throw new Error('模型未返回可展示的文本。');
  }

  return {
    answer,
    model: input.model,
    provider: input.provider,
  };
}

export async function generateOpenAICompatibleAnswerStream(
  input: GenerateAnswerInput,
  apiKey: string
): Promise<GenerateAnswerStreamResult> {
  const response = await fetch(`${getOpenAICompatibleBaseUrl(input.provider)}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': process.env.AI_SITE_URL || 'http://localhost:3000',
      'X-Title': process.env.AI_SITE_NAME || 'TechPortal',
    },
    body: JSON.stringify({
      model: input.model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: buildPagePrompt(input.context, input.question, input.retrieval) },
      ],
      temperature: 0.2,
      max_tokens: 1200,
      stream: true,
    }),
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as OpenAICompatibleResponse | null;
    throw createAiProviderError({
      provider: input.provider,
      model: input.model,
      status: response.status,
      message: data?.error?.message,
      fallback: '模型 API 请求失败。',
    });
  }

  return {
    stream: createTextStreamFromOpenAICompatibleResponse(response),
    model: input.model,
    provider: input.provider,
  };
}

export async function listOpenAICompatibleModels(
  provider: GenerateAnswerInput['provider'],
  apiKey: string
) {
  const response = await fetch(`${getOpenAICompatibleBaseUrl(provider)}/models`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'HTTP-Referer': process.env.AI_SITE_URL || 'http://localhost:3000',
      'X-Title': process.env.AI_SITE_NAME || 'TechPortal',
    },
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    return [];
  }

  const data = (await response.json().catch(() => null)) as OpenAICompatibleModelsResponse | null;

  return (
    data?.data
      ?.map((model) => model.id)
      .filter((modelId): modelId is string => Boolean(modelId?.trim()))
      .sort((modelA, modelB) => modelA.localeCompare(modelB)) ?? []
  );
}

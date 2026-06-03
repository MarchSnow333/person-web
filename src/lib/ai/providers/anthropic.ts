import { buildPagePrompt, SYSTEM_PROMPT } from '../prompt';
import { createAiProviderError } from '../errors';
import type { GenerateAnswerInput, GenerateAnswerResult, GenerateAnswerStreamResult } from '../types';

type AnthropicMessageResponse = {
  content?: Array<{
    type?: string;
    text?: string;
  }>;
  error?: {
    message?: string;
  };
};

type AnthropicStreamEvent = {
  type?: string;
  delta?: {
    type?: string;
    text?: string;
  };
  error?: {
    message?: string;
  };
};

const ANTHROPIC_API_VERSION = '2023-06-01';

function extractAnthropicText(data: AnthropicMessageResponse) {
  return (
    data.content
      ?.map((part) => part.text)
      .filter((text): text is string => Boolean(text?.trim()))
      .join('\n')
      .trim() ?? ''
  );
}

function createTextStreamFromAnthropicResponse(response: Response) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = response.body?.getReader();

      if (!reader) {
        controller.error(new Error('Claude 未返回可读取的响应流。'));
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

            const data = JSON.parse(payload) as AnthropicStreamEvent;
            const text = data.type === 'content_block_delta' ? data.delta?.text : '';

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

export async function generateAnthropicAnswer(
  input: GenerateAnswerInput,
  apiKey: string
): Promise<GenerateAnswerResult> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': ANTHROPIC_API_VERSION,
    },
    body: JSON.stringify({
      model: input.model,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: buildPagePrompt(input.context, input.question, input.retrieval),
        },
      ],
      temperature: 0.2,
      max_tokens: 1200,
    }),
    signal: AbortSignal.timeout(30000),
  });

  const data = (await response.json().catch(() => null)) as AnthropicMessageResponse | null;

  if (!response.ok) {
    throw createAiProviderError({
      provider: 'anthropic',
      model: input.model,
      status: response.status,
      message: data?.error?.message,
      fallback: 'Claude API 请求失败。',
    });
  }

  const answer = data ? extractAnthropicText(data) : '';

  if (!answer) {
    throw new Error('Claude 未返回可展示的文本。');
  }

  return {
    answer,
    model: input.model,
    provider: 'anthropic',
  };
}

export async function generateAnthropicAnswerStream(
  input: GenerateAnswerInput,
  apiKey: string
): Promise<GenerateAnswerStreamResult> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': ANTHROPIC_API_VERSION,
    },
    body: JSON.stringify({
      model: input.model,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: buildPagePrompt(input.context, input.question, input.retrieval),
        },
      ],
      temperature: 0.2,
      max_tokens: 1200,
      stream: true,
    }),
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as AnthropicMessageResponse | null;
    throw createAiProviderError({
      provider: 'anthropic',
      model: input.model,
      status: response.status,
      message: data?.error?.message,
      fallback: 'Claude API 请求失败。',
    });
  }

  return {
    stream: createTextStreamFromAnthropicResponse(response),
    model: input.model,
    provider: 'anthropic',
  };
}

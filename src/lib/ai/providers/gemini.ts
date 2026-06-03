import { buildPagePrompt, SYSTEM_PROMPT } from '../prompt';
import { createAiProviderError } from '../errors';
import type { GenerateAnswerInput, GenerateAnswerResult, GenerateAnswerStreamResult } from '../types';

type GeminiResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    message?: string;
  };
};

function extractGeminiText(data: GeminiResponse) {
  return (
    data.candidates
      ?.flatMap((candidate) => candidate.content?.parts ?? [])
      .map((part) => part.text)
      .filter((text): text is string => Boolean(text?.trim()))
      .join('\n')
      .trim() ?? ''
  );
}

function createTextStreamFromGeminiResponse(response: Response) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = response.body?.getReader();

      if (!reader) {
        controller.error(new Error('Gemini 未返回可读取的响应流。'));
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

            const data = JSON.parse(payload) as GeminiResponse;
            const text = extractGeminiText(data);

            if (text) {
              controller.enqueue(encoder.encode(text));
            }
          }
        }

        const finalPayload = buffer.trim();

        if (finalPayload.startsWith('data:')) {
          const payload = finalPayload.slice(5).trim();

          if (payload && payload !== '[DONE]') {
            const data = JSON.parse(payload) as GeminiResponse;
            const text = extractGeminiText(data);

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

export async function generateGeminiAnswer(
  input: GenerateAnswerInput,
  apiKey: string
): Promise<GenerateAnswerResult> {
  const model = input.model.replace(/^models\//, '');
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: SYSTEM_PROMPT }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: buildPagePrompt(input.context, input.question, input.retrieval) }],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        topP: 0.9,
        maxOutputTokens: 1200,
      },
    }),
    signal: AbortSignal.timeout(30000),
  });

  const data = (await response.json().catch(() => null)) as GeminiResponse | null;

  if (!response.ok) {
    throw createAiProviderError({
      provider: 'gemini',
      model,
      status: response.status,
      message: data?.error?.message,
      fallback: 'Gemini API 请求失败。',
    });
  }

  const answer = data ? extractGeminiText(data) : '';

  if (!answer) {
    throw new Error('Gemini 未返回可展示的文本。');
  }

  return {
    answer,
    model,
    provider: 'gemini',
  };
}

export async function generateGeminiAnswerStream(
  input: GenerateAnswerInput,
  apiKey: string
): Promise<GenerateAnswerStreamResult> {
  const model = input.model.replace(/^models\//, '');
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: SYSTEM_PROMPT }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: buildPagePrompt(input.context, input.question, input.retrieval) }],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        topP: 0.9,
        maxOutputTokens: 1200,
      },
    }),
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as GeminiResponse | null;
    throw createAiProviderError({
      provider: 'gemini',
      model,
      status: response.status,
      message: data?.error?.message,
      fallback: 'Gemini API 请求失败。',
    });
  }

  return {
    stream: createTextStreamFromGeminiResponse(response),
    model,
    provider: 'gemini',
  };
}

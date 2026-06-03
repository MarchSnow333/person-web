import { getProviderApiKey } from './config';
import { generateAnthropicAnswer, generateAnthropicAnswerStream } from './providers/anthropic';
import { generateGeminiAnswer, generateGeminiAnswerStream } from './providers/gemini';
import {
  generateOpenAICompatibleAnswer,
  generateOpenAICompatibleAnswerStream,
} from './providers/openai-compatible';
import { createMissingApiKeyError } from './errors';
import type { GenerateAnswerInput, GenerateAnswerResult, GenerateAnswerStreamResult } from './types';

export async function generateAnswer(input: GenerateAnswerInput): Promise<GenerateAnswerResult> {
  const apiKey = getProviderApiKey(input.provider);

  if (!apiKey) {
    throw createMissingApiKeyError(input.provider);
  }

  if (input.provider === 'gemini') {
    return generateGeminiAnswer(input, apiKey);
  }

  if (input.provider === 'anthropic') {
    return generateAnthropicAnswer(input, apiKey);
  }

  return generateOpenAICompatibleAnswer(input, apiKey);
}

export async function generateAnswerStream(input: GenerateAnswerInput): Promise<GenerateAnswerStreamResult> {
  const apiKey = getProviderApiKey(input.provider);

  if (!apiKey) {
    throw createMissingApiKeyError(input.provider);
  }

  if (input.provider === 'gemini') {
    return generateGeminiAnswerStream(input, apiKey);
  }

  if (input.provider === 'anthropic') {
    return generateAnthropicAnswerStream(input, apiKey);
  }

  return generateOpenAICompatibleAnswerStream(input, apiKey);
}

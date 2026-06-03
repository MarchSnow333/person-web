export type EmbeddingProvider = 'gemini' | 'volcengine';
export type EmbeddingTaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';
export type VolcengineEmbeddingEndpoint = 'text' | 'multimodal';
export type SparseEmbeddingValue = {
  index: string;
  value: number;
};

export type EmbeddingSettings = {
  provider: EmbeddingProvider;
  model: string;
  dimensions?: number;
  instructions?: string;
  sparseEnabled?: boolean;
  endpoint?: VolcengineEmbeddingEndpoint;
};

export type GeneratedEmbedding = {
  embedding: number[];
  sparseEmbedding?: SparseEmbeddingValue[];
};

type GeminiEmbeddingResponse = {
  embedding?: {
    values?: number[];
  };
  error?: {
    message?: string;
  };
};

type VolcengineSparseEmbeddingItem = {
  index?: string | number;
  value?: number;
};

type VolcengineEmbeddingData = {
  embedding?: number[] | number[][];
  sparse_embedding?: VolcengineSparseEmbeddingItem[];
};

type VolcengineEmbeddingResponse = {
  data?: VolcengineEmbeddingData | VolcengineEmbeddingData[];
  error?: {
    message?: string;
  };
};

type GenerateEmbeddingInput = {
  text: string;
  taskType: EmbeddingTaskType;
  title?: string;
  settings?: EmbeddingSettings;
};

const DEFAULT_EMBEDDING_MODEL = 'gemini-embedding-001';
const DEFAULT_VOLCENGINE_EMBEDDING_MODEL = 'doubao-embedding-vision-251215';
const DEFAULT_EMBEDDING_DIMENSIONS = 768;
const DEFAULT_VOLCENGINE_MULTIMODAL_DIMENSIONS = 1024;
const DEFAULT_VOLCENGINE_INSTRUCTIONS = [
  'Target_modality: text.',
  'Instruction: Generate a retrieval embedding for Chinese and English technical website content. Preserve project names, framework names, API names, tags, implementation details, and user intent for question-answer retrieval.',
  'Query:',
].join('\n');
const VOLCENGINE_EMBEDDING_BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3';

function getOptionalPositiveInteger(value: string | undefined) {
  const parsedValue = Number(value);

  if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
    return undefined;
  }

  return Math.floor(parsedValue);
}

function normalizeGeminiModelName(model: string) {
  return model.replace(/^models\//, '');
}

function normalizeBaseUrl(baseUrl: string) {
  return baseUrl.replace(/\/+$/, '');
}

function getVolcengineEmbeddingUrl(endpoint: VolcengineEmbeddingEndpoint) {
  const baseUrl = normalizeBaseUrl(
    process.env.AI_EMBEDDING_BASE_URL?.trim() ||
    process.env.VOLCENGINE_BASE_URL?.trim() ||
    VOLCENGINE_EMBEDDING_BASE_URL
  );

  if (endpoint === 'text') {
    if (baseUrl.endsWith('/embeddings/multimodal')) {
      return baseUrl.replace(/\/embeddings\/multimodal$/, '/embeddings');
    }

    return baseUrl.endsWith('/embeddings') ? baseUrl : `${baseUrl}/embeddings`;
  }

  if (baseUrl.endsWith('/embeddings/multimodal')) {
    return baseUrl;
  }

  return baseUrl.endsWith('/embeddings')
    ? `${baseUrl}/multimodal`
    : `${baseUrl}/embeddings/multimodal`;
}

function isEmbeddingProvider(provider: string): provider is EmbeddingProvider {
  return provider === 'gemini' || provider === 'volcengine';
}

function getDefaultEmbeddingProvider(): EmbeddingProvider {
  const provider = process.env.AI_EMBEDDING_PROVIDER?.trim();

  if (provider && isEmbeddingProvider(provider)) {
    return provider;
  }

  if (!process.env.GEMINI_API_KEY?.trim() && process.env.VOLCENGINE_API_KEY?.trim()) {
    return 'volcengine';
  }

  return 'gemini';
}

function getDefaultEmbeddingModel(provider: EmbeddingProvider) {
  return provider === 'volcengine'
    ? DEFAULT_VOLCENGINE_EMBEDDING_MODEL
    : DEFAULT_EMBEDDING_MODEL;
}

function normalizeEmbeddingModelName(provider: EmbeddingProvider, model: string) {
  if (provider === 'gemini') {
    return normalizeGeminiModelName(model);
  }

  return model;
}

function isVolcengineEmbeddingEndpoint(value: string | undefined): value is VolcengineEmbeddingEndpoint {
  return value === 'text' || value === 'multimodal';
}

function getVolcengineEndpoint(model: string, override?: VolcengineEmbeddingEndpoint) {
  if (override) {
    return override;
  }

  const configuredEndpoint = process.env.AI_EMBEDDING_ENDPOINT?.trim();

  if (isVolcengineEmbeddingEndpoint(configuredEndpoint)) {
    return configuredEndpoint;
  }

  return model.includes('vision') ? 'multimodal' : 'text';
}

function getEmbeddingApiKey(provider: EmbeddingProvider) {
  if (process.env.AI_EMBEDDING_API_KEY?.trim()) {
    return process.env.AI_EMBEDDING_API_KEY.trim();
  }

  if (provider === 'volcengine') {
    return process.env.ARK_API_KEY?.trim() || process.env.VOLCENGINE_API_KEY?.trim() || '';
  }

  return process.env.GEMINI_API_KEY?.trim() || '';
}

export function getEmbeddingSettings(overrides?: Partial<EmbeddingSettings>): EmbeddingSettings {
  const provider = overrides?.provider ?? getDefaultEmbeddingProvider();
  const configuredDimensions = getOptionalPositiveInteger(process.env.AI_EMBEDDING_DIMENSIONS);
  const model = normalizeEmbeddingModelName(
    provider,
    overrides?.model ?? process.env.AI_EMBEDDING_MODEL?.trim() ?? getDefaultEmbeddingModel(provider)
  );
  const endpoint = provider === 'volcengine' ? getVolcengineEndpoint(model, overrides?.endpoint) : undefined;
  const dimensions = overrides?.dimensions ?? (
    provider === 'gemini'
      ? configuredDimensions ?? DEFAULT_EMBEDDING_DIMENSIONS
      : endpoint === 'multimodal'
        ? configuredDimensions ?? DEFAULT_VOLCENGINE_MULTIMODAL_DIMENSIONS
        : configuredDimensions
  );
  const sparseEnabled = endpoint === 'multimodal' && (
    overrides?.sparseEnabled ?? process.env.AI_EMBEDDING_SPARSE_ENABLED === 'true'
  );
  const instructions = overrides?.instructions ?? (
    provider === 'volcengine' && endpoint === 'multimodal'
      ? process.env.AI_EMBEDDING_INSTRUCTIONS?.trim() || DEFAULT_VOLCENGINE_INSTRUCTIONS
      : undefined
  );

  return {
    provider,
    model,
    dimensions,
    instructions,
    sparseEnabled,
    endpoint,
  };
}

function buildGeminiEmbeddingRequestBody({ text, taskType, title }: GenerateEmbeddingInput, settings: EmbeddingSettings) {
  const body: Record<string, unknown> = {
    model: `models/${settings.model}`,
    content: {
      parts: [{ text }],
    },
  };

  if (taskType) {
    body.taskType = taskType;
  }

  if (settings.dimensions) {
    body.outputDimensionality = settings.dimensions;
  }

  if (taskType === 'RETRIEVAL_DOCUMENT' && title) {
    body.title = title;
  }

  return body;
}

function buildVolcengineEmbeddingRequestBody({ text }: GenerateEmbeddingInput, settings: EmbeddingSettings) {
  if (settings.endpoint === 'text') {
    return {
      model: settings.model,
      input: [text],
      encoding_format: 'float',
    };
  }

  const body: Record<string, unknown> = {
    model: settings.model,
    input: [
      {
        type: 'text',
        text,
      },
    ],
    encoding_format: 'float',
  };

  if (settings.dimensions) {
    body.dimensions = settings.dimensions;
  }

  if (settings.instructions) {
    body.instructions = settings.instructions;
  }

  if (settings.sparseEnabled) {
    body.sparse_embedding = { type: 'enabled' };
  }

  return body;
}

async function generateGeminiEmbedding(input: GenerateEmbeddingInput, settings: EmbeddingSettings, apiKey: string) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${settings.model}:embedContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(buildGeminiEmbeddingRequestBody(input, settings)),
      signal: AbortSignal.timeout(30000),
    }
  );
  const data = (await response.json().catch(() => null)) as GeminiEmbeddingResponse | null;

  if (!response.ok) {
    throw new Error(data?.error?.message || 'Gemini Embedding API 请求失败。');
  }

  const values = data?.embedding?.values;

  return values ? { embedding: values } : undefined;
}

async function generateVolcengineEmbedding(input: GenerateEmbeddingInput, settings: EmbeddingSettings, apiKey: string) {
  const response = await fetch(getVolcengineEmbeddingUrl(settings.endpoint ?? 'text'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(buildVolcengineEmbeddingRequestBody(input, settings)),
    signal: AbortSignal.timeout(30000),
  });
  const data = (await response.json().catch(() => null)) as VolcengineEmbeddingResponse | null;

  if (!response.ok) {
    throw new Error(data?.error?.message || '豆包 Embedding API 请求失败。');
  }

  return parseVolcengineEmbeddingData(data?.data);
}

function normalizeDenseEmbedding(embedding: VolcengineEmbeddingData['embedding']) {
  if (!embedding) {
    return undefined;
  }

  if (embedding.every((item) => typeof item === 'number')) {
    return embedding as number[];
  }

  const firstEmbedding = embedding[0];

  return Array.isArray(firstEmbedding) ? firstEmbedding : undefined;
}

function normalizeSparseEmbedding(sparseEmbedding: VolcengineSparseEmbeddingItem[] | undefined) {
  if (!sparseEmbedding) {
    return undefined;
  }

  const normalizedSparseEmbedding = sparseEmbedding
    .map<SparseEmbeddingValue | null>((item) => {
      if (item.index === undefined || typeof item.value !== 'number' || !Number.isFinite(item.value)) {
        return null;
      }

      return {
        index: String(item.index),
        value: item.value,
      };
    })
    .filter((item): item is SparseEmbeddingValue => Boolean(item));

  return normalizedSparseEmbedding.length > 0 ? normalizedSparseEmbedding : undefined;
}

function parseVolcengineEmbeddingData(data: VolcengineEmbeddingResponse['data']) {
  const embeddingData = Array.isArray(data) ? data[0] : data;

  if (!embeddingData) {
    return undefined;
  }

  const embedding = normalizeDenseEmbedding(embeddingData.embedding);

  if (!embedding) {
    return undefined;
  }

  return {
    embedding,
    sparseEmbedding: normalizeSparseEmbedding(embeddingData.sparse_embedding),
  };
}

export async function generateEmbeddingResult(input: GenerateEmbeddingInput): Promise<GeneratedEmbedding> {
  const settings = getEmbeddingSettings(input.settings);
  const apiKey = getEmbeddingApiKey(settings.provider);

  if (!apiKey) {
    throw new Error(
      settings.provider === 'volcengine'
        ? '服务端尚未配置 AI_EMBEDDING_API_KEY、VOLCENGINE_API_KEY 或 ARK_API_KEY。'
        : '服务端尚未配置 AI_EMBEDDING_API_KEY 或 GEMINI_API_KEY。'
    );
  }

  const result = settings.provider === 'volcengine'
    ? await generateVolcengineEmbedding(input, settings, apiKey)
    : await generateGeminiEmbedding(input, settings, apiKey);

  if (!result?.embedding || result.embedding.length === 0) {
    throw new Error('Embedding API 未返回可用向量。');
  }

  return result;
}

export async function generateEmbedding(input: GenerateEmbeddingInput) {
  const result = await generateEmbeddingResult(input);

  return result.embedding;
}

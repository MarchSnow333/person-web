import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';

loadLocalEnv();

const DEFAULT_CHUNK_SIZE = getPositiveInteger(process.env.AI_RETRIEVAL_CHUNK_SIZE, 900);
const DEFAULT_CHUNK_OVERLAP = getPositiveInteger(process.env.AI_RETRIEVAL_CHUNK_OVERLAP, 120);
const DEFAULT_INDEX_FILE = 'rag-index.json';
const DEFAULT_GEMINI_MODEL = 'gemini-embedding-001';
const DEFAULT_GEMINI_DIMENSIONS = 768;
const DEFAULT_VOLCENGINE_MODEL = 'doubao-embedding-vision-251215';
const DEFAULT_VOLCENGINE_MULTIMODAL_DIMENSIONS = 1024;
const DEFAULT_VOLCENGINE_INSTRUCTIONS = [
  'Target_modality: text.',
  'Instruction: Generate a retrieval embedding for Chinese and English technical website content. Preserve project names, framework names, API names, tags, implementation details, and user intent for question-answer retrieval.',
  'Query:',
].join('\n');
const VOLCENGINE_EMBEDDING_BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3';

function getPositiveInteger(value, fallback) {
  const parsedValue = Number(value);

  if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
    return fallback;
  }

  return Math.floor(parsedValue);
}

function getOptionalPositiveInteger(value) {
  const parsedValue = Number(value);

  if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
    return undefined;
  }

  return Math.floor(parsedValue);
}

function parseEnvLine(line) {
  const trimmedLine = line.trim();

  if (!trimmedLine || trimmedLine.startsWith('#') || !trimmedLine.includes('=')) {
    return null;
  }

  const separatorIndex = trimmedLine.indexOf('=');
  const key = trimmedLine.slice(0, separatorIndex).trim();
  let value = trimmedLine.slice(separatorIndex + 1).trim();

  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }

  return key ? { key, value } : null;
}

function loadLocalEnv() {
  const envPath = path.resolve(process.cwd(), '.env.local');

  if (!fs.existsSync(envPath)) {
    return;
  }

  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);

  for (const line of lines) {
    const entry = parseEnvLine(line);

    if (entry && process.env[entry.key] === undefined) {
      process.env[entry.key] = entry.value;
    }
  }
}

function getEmbeddingProvider() {
  const configuredProvider = process.env.AI_EMBEDDING_PROVIDER?.trim();

  if (configuredProvider === 'gemini' || configuredProvider === 'volcengine') {
    return configuredProvider;
  }

  if (!process.env.GEMINI_API_KEY?.trim() && process.env.VOLCENGINE_API_KEY?.trim()) {
    return 'volcengine';
  }

  return 'gemini';
}

function isVolcengineEmbeddingEndpoint(value) {
  return value === 'text' || value === 'multimodal';
}

function getVolcengineEndpoint(model) {
  const configuredEndpoint = process.env.AI_EMBEDDING_ENDPOINT?.trim();

  if (isVolcengineEmbeddingEndpoint(configuredEndpoint)) {
    return configuredEndpoint;
  }

  return model.includes('vision') ? 'multimodal' : 'text';
}

function getEmbeddingSettings() {
  const provider = getEmbeddingProvider();
  const configuredDimensions = getOptionalPositiveInteger(process.env.AI_EMBEDDING_DIMENSIONS);
  const model = process.env.AI_EMBEDDING_MODEL?.trim() ||
    (provider === 'volcengine' ? DEFAULT_VOLCENGINE_MODEL : DEFAULT_GEMINI_MODEL);
  const endpoint = provider === 'volcengine' ? getVolcengineEndpoint(model) : undefined;
  const dimensions = provider === 'gemini'
    ? configuredDimensions ?? DEFAULT_GEMINI_DIMENSIONS
    : endpoint === 'multimodal'
      ? configuredDimensions ?? DEFAULT_VOLCENGINE_MULTIMODAL_DIMENSIONS
      : configuredDimensions;
  const sparseEnabled = endpoint === 'multimodal' && process.env.AI_EMBEDDING_SPARSE_ENABLED === 'true';

  return {
    provider,
    model: provider === 'gemini' ? model.replace(/^models\//, '') : model,
    dimensions,
    endpoint,
    instructions: provider === 'volcengine' && endpoint === 'multimodal'
      ? process.env.AI_EMBEDDING_INSTRUCTIONS?.trim() || DEFAULT_VOLCENGINE_INSTRUCTIONS
      : undefined,
    sparseEnabled,
  };
}

function getRagIndexFileName() {
  const configuredPath = process.env.RAG_INDEX_PATH?.trim() || DEFAULT_INDEX_FILE;
  const fileName = path.basename(configuredPath);

  return fileName.endsWith('.json') ? fileName : DEFAULT_INDEX_FILE;
}

function getEmbeddingApiKey(provider) {
  if (process.env.AI_EMBEDDING_API_KEY?.trim()) {
    return process.env.AI_EMBEDDING_API_KEY.trim();
  }

  if (provider === 'volcengine') {
    return process.env.ARK_API_KEY?.trim() || process.env.VOLCENGINE_API_KEY?.trim() || '';
  }

  return process.env.GEMINI_API_KEY?.trim() || '';
}

function compactWhitespace(text) {
  return text.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
}

function splitMarkdownSections(content) {
  const sections = [];
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  let currentHeading;
  let currentLines = [];

  const flush = () => {
    const sectionContent = compactWhitespace(currentLines.join('\n'));

    if (sectionContent) {
      sections.push({
        heading: currentHeading,
        content: sectionContent,
      });
    }

    currentLines = [];
  };

  lines.forEach((line) => {
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);

    if (headingMatch) {
      flush();
      currentHeading = headingMatch[2].trim();
      return;
    }

    currentLines.push(line);
  });

  flush();

  if (sections.length === 0) {
    const fallbackContent = compactWhitespace(content);

    return fallbackContent ? [{ content: fallbackContent }] : [];
  }

  return sections;
}

function splitSectionIntoChunkTexts(content, chunkSize = DEFAULT_CHUNK_SIZE, overlap = DEFAULT_CHUNK_OVERLAP) {
  if (content.length <= chunkSize) {
    return [content];
  }

  const chunks = [];
  const step = Math.max(1, chunkSize - Math.min(overlap, chunkSize - 1));

  for (let index = 0; index < content.length; index += step) {
    const chunk = content.slice(index, index + chunkSize).trim();

    if (chunk) {
      chunks.push(chunk);
    }

    if (index + chunkSize >= content.length) {
      break;
    }
  }

  return chunks;
}

function createChunksForDocument(input) {
  return splitMarkdownSections(input.content).flatMap((section, sectionIndex) => (
    splitSectionIntoChunkTexts(section.content).map((chunkContent, chunkIndex) => ({
      id: `${input.sourceType}:${input.slug}:${sectionIndex}:${chunkIndex}`,
      sourceType: input.sourceType,
      slug: input.slug,
      title: input.title,
      path: input.path,
      tags: input.tags,
      heading: section.heading,
      content: chunkContent,
    }))
  ));
}

function readMarkdownSources(directoryPath) {
  if (!fs.existsSync(directoryPath)) {
    return [];
  }

  return fs.readdirSync(directoryPath)
    .filter((fileName) => fileName.endsWith('.md'))
    .map((fileName) => {
      const slug = fileName.replace(/\.md$/, '');
      const fileContents = fs.readFileSync(path.join(directoryPath, fileName), 'utf8');
      const { data, content } = matter(fileContents);

      return {
        slug,
        title: data.title || '无标题',
        summary: data.summary || '',
        tags: Array.isArray(data.tags) ? data.tags : [],
        difficulty: data.difficulty || '',
        status: data.status || '',
        date: data.date || '',
        content,
      };
    });
}

function buildContentChunks() {
  const postsDirectory = path.resolve(process.cwd(), 'content/posts');
  const projectsDirectory = path.resolve(process.cwd(), 'content/projects');
  const postChunks = readMarkdownSources(postsDirectory)
    .sort((postA, postB) => (postA.date > postB.date ? -1 : 1))
    .flatMap((post) => createChunksForDocument({
      sourceType: 'blog',
      slug: post.slug,
      title: post.title,
      path: `/blog/${post.slug}`,
      tags: post.tags,
      content: [
        post.summary ? `摘要：${post.summary}` : '',
        post.content,
      ].filter(Boolean).join('\n\n'),
    }));
  const projectChunks = readMarkdownSources(projectsDirectory)
    .flatMap((project) => createChunksForDocument({
      sourceType: 'project',
      slug: project.slug,
      title: project.title,
      path: `/projects/${project.slug}`,
      tags: project.tags,
      content: [
        project.summary ? `摘要：${project.summary}` : '',
        project.status ? `状态：${project.status}` : '',
        project.difficulty ? `难度：${project.difficulty}` : '',
        project.content,
      ].filter(Boolean).join('\n\n'),
    }));

  return [...postChunks, ...projectChunks];
}

function buildGeminiBody(text, chunk, settings) {
  const body = {
    model: `models/${settings.model}`,
    content: {
      parts: [{ text }],
    },
    taskType: 'RETRIEVAL_DOCUMENT',
  };

  if (settings.dimensions) {
    body.outputDimensionality = settings.dimensions;
  }

  if (chunk.title) {
    body.title = chunk.title;
  }

  return body;
}

function buildVolcengineBody(text, settings) {
  if (settings.endpoint === 'text') {
    return {
      model: settings.model,
      input: [text],
      encoding_format: 'float',
    };
  }

  const body = {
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

function getVolcengineEmbeddingUrl(endpoint) {
  const baseUrl = (
    process.env.AI_EMBEDDING_BASE_URL?.trim() ||
    process.env.VOLCENGINE_BASE_URL?.trim() ||
    VOLCENGINE_EMBEDDING_BASE_URL
  ).replace(/\/+$/, '');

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

async function generateGeminiEmbedding(text, chunk, settings, apiKey) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${settings.model}:embedContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(buildGeminiBody(text, chunk, settings)),
      signal: AbortSignal.timeout(30000),
    }
  );
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(data?.error?.message || 'Gemini Embedding API 请求失败。');
  }

  return data?.embedding?.values;
}

async function generateVolcengineEmbedding(text, settings, apiKey) {
  const response = await fetch(getVolcengineEmbeddingUrl(settings.endpoint || 'text'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(buildVolcengineBody(text, settings)),
    signal: AbortSignal.timeout(30000),
  });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(data?.error?.message || '豆包 Embedding API 请求失败。');
  }

  return parseVolcengineEmbeddingData(data?.data);
}

function normalizeDenseEmbedding(embedding) {
  if (!Array.isArray(embedding)) {
    return undefined;
  }

  if (embedding.every((item) => typeof item === 'number' && Number.isFinite(item))) {
    return embedding;
  }

  const firstEmbedding = embedding[0];

  return Array.isArray(firstEmbedding) ? firstEmbedding : undefined;
}

function normalizeSparseEmbedding(sparseEmbedding) {
  if (!Array.isArray(sparseEmbedding)) {
    return undefined;
  }

  const normalizedSparseEmbedding = sparseEmbedding
    .map((item) => {
      if (
        !item ||
        item.index === undefined ||
        typeof item.value !== 'number' ||
        !Number.isFinite(item.value)
      ) {
        return null;
      }

      return {
        index: String(item.index),
        value: item.value,
      };
    })
    .filter(Boolean);

  return normalizedSparseEmbedding.length > 0 ? normalizedSparseEmbedding : undefined;
}

function parseVolcengineEmbeddingData(data) {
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

async function generateEmbeddingForChunk(chunk, settings, apiKey) {
  const embeddingText = [
    `标题：${chunk.title}`,
    chunk.heading ? `小节：${chunk.heading}` : '',
    chunk.tags.length ? `标签：${chunk.tags.join(', ')}` : '',
    `路径：${chunk.path}`,
    '',
    chunk.content,
  ].filter(Boolean).join('\n');
  const embeddingResult = settings.provider === 'volcengine'
    ? await generateVolcengineEmbedding(embeddingText, settings, apiKey)
    : { embedding: await generateGeminiEmbedding(embeddingText, chunk, settings, apiKey) };

  if (
    !embeddingResult?.embedding ||
    !Array.isArray(embeddingResult.embedding) ||
    embeddingResult.embedding.some((item) => typeof item !== 'number' || !Number.isFinite(item))
  ) {
    throw new Error(`Embedding API 未返回可用向量：${chunk.id}`);
  }

  return embeddingResult;
}

async function main() {
  const settings = getEmbeddingSettings();
  const apiKey = getEmbeddingApiKey(settings.provider);

  if (!apiKey) {
    throw new Error(
      settings.provider === 'volcengine'
        ? '缺少 AI_EMBEDDING_API_KEY、VOLCENGINE_API_KEY 或 ARK_API_KEY。'
        : '缺少 AI_EMBEDDING_API_KEY 或 GEMINI_API_KEY。'
    );
  }

  const chunks = buildContentChunks();

  if (chunks.length === 0) {
    throw new Error('没有找到可索引的 Markdown 内容。');
  }

  const indexedChunks = [];

  for (let index = 0; index < chunks.length; index += 1) {
    const chunk = chunks[index];
    const embeddingResult = await generateEmbeddingForChunk(chunk, settings, apiKey);

    indexedChunks.push({
      ...chunk,
      embedding: embeddingResult.embedding,
      sparseEmbedding: embeddingResult.sparseEmbedding,
    });
    process.stdout.write(`\r已生成向量 ${index + 1}/${chunks.length}`);
  }

  process.stdout.write('\n');

  const inferredDimensions = indexedChunks[0]?.embedding.length;
  const indexFile = {
    version: 1,
    provider: settings.provider,
    model: settings.model,
    dimensions: settings.dimensions ?? inferredDimensions,
    endpoint: settings.endpoint,
    sparseEnabled: settings.sparseEnabled,
    generatedAt: new Date().toISOString(),
    chunkCount: indexedChunks.length,
    chunks: indexedChunks,
  };
  const outputPath = path.join(process.cwd(), 'data', getRagIndexFileName());

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify(indexFile, null, 2)}\n`, 'utf8');

  console.log(`RAG 索引已生成：${path.relative(process.cwd(), outputPath)}`);
  console.log(`Provider：${settings.provider}`);
  console.log(`Model：${settings.model}`);
  console.log(`Chunks：${indexedChunks.length}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

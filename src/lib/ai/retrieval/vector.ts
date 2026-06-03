import fs from 'fs';
import path from 'path';
import {
  generateEmbeddingResult,
  getEmbeddingSettings,
  type EmbeddingProvider,
  type SparseEmbeddingValue,
  type VolcengineEmbeddingEndpoint,
} from '../embedding';
import type { RetrievalChunk, RetrievedChunk } from './types';

export type RagIndexChunk = RetrievalChunk & {
  embedding: number[];
  sparseEmbedding?: SparseEmbeddingValue[];
};

export type RagIndex = {
  version: 1;
  provider: EmbeddingProvider;
  model: string;
  dimensions?: number;
  endpoint?: VolcengineEmbeddingEndpoint;
  sparseEnabled?: boolean;
  generatedAt: string;
  chunkCount: number;
  chunks: RagIndexChunk[];
};

type VectorSearchInput = {
  question: string;
  pathname: string;
  topK: number;
};

type VectorScoredChunk = RetrievedChunk & {
  embedding: number[];
  sparseEmbedding?: SparseEmbeddingValue[];
};

const DEFAULT_RAG_INDEX_FILE = 'rag-index.json';
let cachedIndex: {
  path: string;
  mtimeMs: number;
  index: RagIndex;
} | null = null;

function getRagIndexFileName() {
  const configuredPath = process.env.RAG_INDEX_PATH?.trim() || DEFAULT_RAG_INDEX_FILE;
  const fileName = path.basename(configuredPath);

  return fileName.endsWith('.json') ? fileName : DEFAULT_RAG_INDEX_FILE;
}

function getRagIndexPath() {
  return path.join(process.cwd(), 'data', getRagIndexFileName());
}

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'number' && Number.isFinite(item));
}

function isSparseEmbedding(value: unknown): value is SparseEmbeddingValue[] {
  return Array.isArray(value) && value.every((item) => (
    typeof item === 'object' &&
    item !== null &&
    typeof (item as SparseEmbeddingValue).index === 'string' &&
    typeof (item as SparseEmbeddingValue).value === 'number' &&
    Number.isFinite((item as SparseEmbeddingValue).value)
  ));
}

function isVolcengineEmbeddingEndpoint(value: unknown): value is VolcengineEmbeddingEndpoint {
  return value === 'text' || value === 'multimodal';
}

function isRagIndex(value: unknown): value is RagIndex {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const index = value as Partial<RagIndex>;

  return (
    index.version === 1 &&
    (index.provider === 'gemini' || index.provider === 'volcengine') &&
    typeof index.model === 'string' &&
    (index.endpoint === undefined || isVolcengineEmbeddingEndpoint(index.endpoint)) &&
    typeof index.generatedAt === 'string' &&
    typeof index.chunkCount === 'number' &&
    Array.isArray(index.chunks) &&
    index.chunks.every((chunk) => (
      typeof chunk.id === 'string' &&
      typeof chunk.sourceType === 'string' &&
      typeof chunk.slug === 'string' &&
      typeof chunk.title === 'string' &&
      typeof chunk.path === 'string' &&
      Array.isArray(chunk.tags) &&
      typeof chunk.content === 'string' &&
      isNumberArray(chunk.embedding) &&
      (chunk.sparseEmbedding === undefined || isSparseEmbedding(chunk.sparseEmbedding))
    ))
  );
}

function loadRagIndex() {
  const indexPath = getRagIndexPath();

  if (!fs.existsSync(indexPath)) {
    return null;
  }

  const stat = fs.statSync(indexPath);

  if (cachedIndex && cachedIndex.path === indexPath && cachedIndex.mtimeMs === stat.mtimeMs) {
    return cachedIndex.index;
  }

  const parsedIndex = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as unknown;

  if (!isRagIndex(parsedIndex)) {
    return null;
  }

  cachedIndex = {
    path: indexPath,
    mtimeMs: stat.mtimeMs,
    index: parsedIndex,
  };

  return parsedIndex;
}

function isCompatibleIndex(index: RagIndex) {
  const settings = getEmbeddingSettings();

  return (
    index.provider === settings.provider &&
    index.model === settings.model &&
    index.endpoint === settings.endpoint &&
    (!settings.dimensions || !index.dimensions || index.dimensions === settings.dimensions) &&
    Boolean(index.sparseEnabled) === Boolean(settings.sparseEnabled)
  );
}

function dotProduct(vectorA: number[], vectorB: number[]) {
  let total = 0;

  for (let index = 0; index < vectorA.length; index += 1) {
    total += vectorA[index] * vectorB[index];
  }

  return total;
}

function magnitude(vector: number[]) {
  return Math.sqrt(vector.reduce((total, item) => total + item * item, 0));
}

function cosineSimilarity(vectorA: number[], vectorB: number[]) {
  if (vectorA.length !== vectorB.length || vectorA.length === 0) {
    return null;
  }

  const denominator = magnitude(vectorA) * magnitude(vectorB);

  if (denominator === 0) {
    return null;
  }

  return dotProduct(vectorA, vectorB) / denominator;
}

function sparseDotProduct(vectorA: SparseEmbeddingValue[] | undefined, vectorB: SparseEmbeddingValue[] | undefined) {
  if (!vectorA?.length || !vectorB?.length) {
    return 0;
  }

  const sparseMap = new Map(vectorA.map((item) => [item.index, item.value]));

  return vectorB.reduce((score, item) => score + (sparseMap.get(item.index) ?? 0) * item.value, 0);
}

function getPathBoost(chunk: RetrievalChunk, pathname: string) {
  if (pathname === chunk.path) {
    return 0.08;
  }

  if (pathname !== '/' && chunk.path.startsWith(pathname)) {
    return 0.04;
  }

  if (pathname.startsWith('/blog') && chunk.sourceType === 'blog') {
    return 0.015;
  }

  if (pathname.startsWith('/projects') && chunk.sourceType === 'project') {
    return 0.015;
  }

  return 0;
}

export async function vectorSearch({ question, pathname, topK }: VectorSearchInput): Promise<RetrievedChunk[] | null> {
  const index = loadRagIndex();

  if (!index || !isCompatibleIndex(index) || index.chunks.length === 0) {
    return null;
  }

  const queryEmbedding = await generateEmbeddingResult({
    text: question,
    taskType: 'RETRIEVAL_QUERY',
    settings: {
      provider: index.provider,
      model: index.model,
      dimensions: index.dimensions,
      endpoint: index.endpoint,
      sparseEnabled: index.sparseEnabled,
    },
  });
  const rankedChunks = index.chunks
    .map<VectorScoredChunk | null>((chunk) => {
      const similarity = cosineSimilarity(queryEmbedding.embedding, chunk.embedding);

      if (similarity === null) {
        return null;
      }

      const pathBoost = getPathBoost(chunk, pathname);
      const sparseScore = sparseDotProduct(queryEmbedding.sparseEmbedding, chunk.sparseEmbedding);
      const normalizedSparseScore = Math.min(0.2, sparseScore / 100);
      const score = similarity + normalizedSparseScore + pathBoost;

      return {
        ...chunk,
        score: Number(score.toFixed(6)),
        matchReason: [
          'vector',
          ...(normalizedSparseScore > 0 ? ['sparse'] : []),
          ...(pathBoost > 0 ? ['current-page'] : []),
        ],
      };
    })
    .filter((chunk): chunk is VectorScoredChunk => Boolean(chunk))
    .sort((chunkA, chunkB) => chunkB.score - chunkA.score || chunkA.id.localeCompare(chunkB.id))
    .slice(0, topK);

  return rankedChunks.length > 0 ? rankedChunks : null;
}

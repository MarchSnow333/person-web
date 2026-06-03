import { buildContentChunks, buildContextFallbackChunks } from './chunk';
import { localEnhancedSearch } from './local';
import { vectorSearch } from './vector';
import type { RetrievalInput, RetrievalResult } from './types';

const DEFAULT_TOP_K = getPositiveInteger(process.env.AI_RETRIEVAL_TOP_K, 8);

function getPositiveInteger(value: string | undefined, fallback: number) {
  const parsedValue = Number(value);

  if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
    return fallback;
  }

  return Math.floor(parsedValue);
}

function createRetrievalResult(mode: RetrievalResult['mode'], chunks: RetrievalResult['chunks']): RetrievalResult {
  const sourceCount = new Set(chunks.map((chunk) => chunk.path)).size;

  return {
    mode,
    chunks,
    hitCount: chunks.length,
    topScore: chunks[0]?.score ?? 0,
    sourceCount,
    contextLength: chunks.reduce((totalLength, chunk) => totalLength + chunk.content.length, 0),
  };
}

export async function retrieveRelevantChunks({
  question,
  pathname,
  context,
  topK = DEFAULT_TOP_K,
  semanticEnabled = false,
}: RetrievalInput): Promise<RetrievalResult> {
  if (semanticEnabled) {
    try {
      const vectorChunks = await vectorSearch({ question, pathname, topK });

      if (vectorChunks && vectorChunks.length > 0) {
        return createRetrievalResult('vector', vectorChunks);
      }
    } catch {
      // 向量索引缺失、配置不匹配或 Embedding API 失败时，保持聊天接口可用。
    }
  }

  const contentChunks = buildContentChunks();
  const primaryChunks = localEnhancedSearch({
    chunks: contentChunks,
    question,
    pathname,
    topK,
  });
  const chunks = primaryChunks.length > 0
    ? primaryChunks
    : localEnhancedSearch({
      chunks: buildContextFallbackChunks(context),
      question,
      pathname,
      topK,
    });

  return createRetrievalResult('local', chunks);
}

export type {
  RetrievalChunk,
  RetrievedChunk,
  RetrievalInput,
  RetrievalMode,
  RetrievalResult,
} from './types';

import type { RetrievalResult } from './retrieval';
import type { AiSourceMetadata, AiSourceReference } from './types';

const MAX_EXCERPT_LENGTH = 180;
const MAX_SOURCES = 8;
const HEADER_NAME = 'X-AI-Sources';

function clipExcerpt(text: string) {
  const normalizedText = text.replace(/\s+/g, ' ').trim();

  if (normalizedText.length <= MAX_EXCERPT_LENGTH) {
    return normalizedText;
  }

  return `${normalizedText.slice(0, MAX_EXCERPT_LENGTH).trim()}...`;
}

function appendUnique(target: string[], values: Array<string | undefined>) {
  values.forEach((value) => {
    const normalizedValue = value?.trim();

    if (normalizedValue && !target.includes(normalizedValue)) {
      target.push(normalizedValue);
    }
  });
}

export function createSourceMetadata(retrieval: RetrievalResult): AiSourceMetadata {
  const sourceMap = new Map<string, AiSourceReference>();

  retrieval.chunks.forEach((chunk) => {
    const existingSource = sourceMap.get(chunk.path);

    if (!existingSource) {
      sourceMap.set(chunk.path, {
        title: chunk.title,
        path: chunk.path,
        sourceType: chunk.sourceType,
        headings: chunk.heading ? [chunk.heading] : [],
        tags: chunk.tags,
        score: chunk.score,
        chunkCount: 1,
        matchReasons: chunk.matchReason,
        excerpt: clipExcerpt(chunk.content),
      });
      return;
    }

    existingSource.score = Math.max(existingSource.score, chunk.score);
    existingSource.chunkCount += 1;
    appendUnique(existingSource.headings, [chunk.heading]);
    appendUnique(existingSource.tags, chunk.tags);
    appendUnique(existingSource.matchReasons, chunk.matchReason);
  });

  const sources = Array.from(sourceMap.values())
    .sort((sourceA, sourceB) => sourceB.score - sourceA.score || sourceA.path.localeCompare(sourceB.path))
    .slice(0, MAX_SOURCES);

  return {
    mode: retrieval.mode,
    hitCount: retrieval.hitCount,
    sourceCount: retrieval.sourceCount,
    topScore: retrieval.topScore,
    sources,
  };
}

export function createSourceMetadataHeader(retrieval: RetrievalResult) {
  return encodeURIComponent(JSON.stringify(createSourceMetadata(retrieval)));
}

export function getSourceMetadataHeaderName() {
  return HEADER_NAME;
}

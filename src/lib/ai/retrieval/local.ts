import { LOCAL_RETRIEVAL_SYNONYM_GROUPS } from './synonyms';
import type { RetrievalChunk, RetrievedChunk } from './types';

type LocalSearchInput = {
  chunks: RetrievalChunk[];
  question: string;
  pathname: string;
  topK: number;
};

type TokenStats = {
  documentFrequency: Map<string, number>;
  averageLength: number;
};

type WeightedToken = {
  token: string;
  weight: number;
};

const BM25_K1 = 1.35;
const BM25_B = 0.72;
const TITLE_WEIGHT = 4.5;
const TAG_WEIGHT = 4;
const HEADING_WEIGHT = 3;
const PATH_WEIGHT = 2;
const CONTENT_WEIGHT = 1;

const STOP_WORDS = new Set([
  '这个',
  '那个',
  '什么',
  '怎么',
  '如何',
  '哪些',
  '一下',
  '帮我',
  '请问',
  '项目',
  '文章',
  '内容',
  '功能',
  '页面',
  'the',
  'and',
  'for',
  'with',
  'what',
  'how',
  'why',
  'a',
  'an',
  'of',
  'to',
  'in',
  'on',
]);

function normalizeSearchText(text: string) {
  return text
    .toLowerCase()
    .replace(/next\.js/g, 'nextjs')
    .replace(/[^\p{L}\p{N}\s/.-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getLatinTokens(text: string) {
  return Array.from(text.matchAll(/[a-z0-9][a-z0-9/.-]{1,}/g))
    .map((match) => match[0].replace(/^\W+|\W+$/g, ''))
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

function getCjkTerms(text: string) {
  const terms = Array.from(text.matchAll(/[\p{Script=Han}]{2,}/gu)).map((match) => match[0]);
  const grams: string[] = [];

  terms.forEach((term) => {
    if (STOP_WORDS.has(term)) {
      return;
    }

    grams.push(term);

    for (const size of [2, 3]) {
      if (term.length < size) {
        continue;
      }

      for (let index = 0; index <= term.length - size; index += 1) {
        const gram = term.slice(index, index + size);

        if (!STOP_WORDS.has(gram)) {
          grams.push(gram);
        }
      }
    }
  });

  return grams;
}

function tokenize(text: string) {
  const normalizedText = normalizeSearchText(text);

  return Array.from(new Set([
    ...getLatinTokens(normalizedText),
    ...getCjkTerms(normalizedText),
  ])).slice(0, 240);
}

function createSynonymMap() {
  const synonymMap = new Map<string, Set<string>>();

  LOCAL_RETRIEVAL_SYNONYM_GROUPS.forEach((group) => {
    const groupTokens = new Set(group.flatMap((item) => tokenize(item)));

    groupTokens.forEach((token) => {
      const existingTokens = synonymMap.get(token) ?? new Set<string>();

      groupTokens.forEach((groupToken) => {
        if (groupToken !== token) {
          existingTokens.add(groupToken);
        }
      });

      synonymMap.set(token, existingTokens);
    });
  });

  return synonymMap;
}

const SYNONYM_MAP = createSynonymMap();

function expandQuestionTokens(question: string): WeightedToken[] {
  const tokenWeights = new Map<string, number>();

  tokenize(question).forEach((token) => {
    tokenWeights.set(token, Math.max(tokenWeights.get(token) ?? 0, 1));

    SYNONYM_MAP.get(token)?.forEach((synonym) => {
      tokenWeights.set(synonym, Math.max(tokenWeights.get(synonym) ?? 0, 0.64));
    });
  });

  return Array.from(tokenWeights.entries())
    .map(([token, weight]) => ({ token, weight }))
    .slice(0, 140);
}

function countTokenFrequency(tokens: string[]) {
  const frequencies = new Map<string, number>();

  tokens.forEach((token) => {
    frequencies.set(token, (frequencies.get(token) ?? 0) + 1);
  });

  return frequencies;
}

function getFieldTokens(chunk: RetrievalChunk) {
  return {
    title: tokenize(chunk.title),
    tags: tokenize(chunk.tags.join(' ')),
    heading: tokenize(chunk.heading ?? ''),
    path: tokenize(chunk.path),
    content: tokenize(chunk.content),
  };
}

function buildTokenStats(chunks: RetrievalChunk[]): TokenStats {
  const documentFrequency = new Map<string, number>();
  let totalLength = 0;

  chunks.forEach((chunk) => {
    const fieldTokens = getFieldTokens(chunk);
    const documentTokens = [
      ...fieldTokens.title,
      ...fieldTokens.tags,
      ...fieldTokens.heading,
      ...fieldTokens.path,
      ...fieldTokens.content,
    ];
    const uniqueTokens = new Set(documentTokens);

    totalLength += Math.max(1, documentTokens.length);
    uniqueTokens.forEach((token) => {
      documentFrequency.set(token, (documentFrequency.get(token) ?? 0) + 1);
    });
  });

  return {
    documentFrequency,
    averageLength: chunks.length > 0 ? totalLength / chunks.length : 1,
  };
}

function getIdf(token: string, stats: TokenStats, documentCount: number) {
  const frequency = stats.documentFrequency.get(token) ?? 0;

  return Math.log(1 + (documentCount - frequency + 0.5) / (frequency + 0.5));
}

function scoreWeightedField(input: {
  queryTokens: WeightedToken[];
  fieldTokens: string[];
  fieldWeight: number;
  stats: TokenStats;
  documentCount: number;
  documentLength: number;
}) {
  if (input.fieldTokens.length === 0 || input.queryTokens.length === 0) {
    return 0;
  }

  const frequencies = countTokenFrequency(input.fieldTokens);
  const lengthNorm = 1 - BM25_B + BM25_B * (input.documentLength / Math.max(1, input.stats.averageLength));

  return input.queryTokens.reduce((score, queryToken) => {
    const frequency = frequencies.get(queryToken.token) ?? 0;

    if (frequency === 0) {
      return score;
    }

    const idf = getIdf(queryToken.token, input.stats, input.documentCount);
    const bm25 = (frequency * (BM25_K1 + 1)) / (frequency + BM25_K1 * lengthNorm);

    return score + idf * bm25 * input.fieldWeight * queryToken.weight;
  }, 0);
}

function getPhraseBoost(chunk: RetrievalChunk, question: string) {
  const normalizedQuestion = normalizeSearchText(question);
  const normalizedTitle = normalizeSearchText(chunk.title);
  const normalizedHeading = normalizeSearchText(chunk.heading ?? '');
  const normalizedTags = normalizeSearchText(chunk.tags.join(' '));
  const exactTerms = [
    ...Array.from(normalizedQuestion.matchAll(/[a-z0-9][a-z0-9/.-]{2,}/g)).map((match) => match[0]),
    ...Array.from(question.matchAll(/[\p{Script=Han}]{3,}/gu)).map((match) => match[0]),
  ].filter((term) => !STOP_WORDS.has(term));

  return exactTerms.reduce((boost, term) => {
    if (normalizedTitle.includes(term)) return boost + 5;
    if (normalizedTags.includes(term)) return boost + 4;
    if (normalizedHeading.includes(term)) return boost + 3;
    if (normalizeSearchText(chunk.content).includes(term)) return boost + 1.2;

    return boost;
  }, 0);
}

function getSourceBoost(chunk: RetrievalChunk, pathname: string) {
  if (pathname === chunk.path) {
    return 8;
  }

  if (pathname !== '/' && chunk.path.startsWith(pathname)) {
    return 4;
  }

  if (pathname.startsWith('/blog') && chunk.sourceType === 'blog') {
    return 1.5;
  }

  if (pathname.startsWith('/projects') && chunk.sourceType === 'project') {
    return 1.5;
  }

  return 0;
}

function getMatchReasons(scores: Record<string, number>, sourceBoost: number) {
  const reasons: string[] = [];

  if (scores.title > 0) reasons.push('title');
  if (scores.tags > 0) reasons.push('tag');
  if (scores.heading > 0) reasons.push('heading');
  if (scores.path > 0) reasons.push('path');
  if (scores.content > 0) reasons.push('content');
  if (scores.phrase > 0) reasons.push('phrase');
  if (sourceBoost > 0) reasons.push('current-page');

  return reasons.length > 0 ? reasons : ['fallback'];
}

function scoreChunk(
  chunk: RetrievalChunk,
  question: string,
  queryTokens: WeightedToken[],
  pathname: string,
  stats: TokenStats,
  documentCount: number
): RetrievedChunk {
  const fieldTokens = getFieldTokens(chunk);
  const documentLength = Math.max(
    1,
    fieldTokens.title.length +
      fieldTokens.tags.length +
      fieldTokens.heading.length +
      fieldTokens.path.length +
      fieldTokens.content.length
  );
  const scores = {
    title: scoreWeightedField({
      queryTokens,
      fieldTokens: fieldTokens.title,
      fieldWeight: TITLE_WEIGHT,
      stats,
      documentCount,
      documentLength,
    }),
    tags: scoreWeightedField({
      queryTokens,
      fieldTokens: fieldTokens.tags,
      fieldWeight: TAG_WEIGHT,
      stats,
      documentCount,
      documentLength,
    }),
    heading: scoreWeightedField({
      queryTokens,
      fieldTokens: fieldTokens.heading,
      fieldWeight: HEADING_WEIGHT,
      stats,
      documentCount,
      documentLength,
    }),
    path: scoreWeightedField({
      queryTokens,
      fieldTokens: fieldTokens.path,
      fieldWeight: PATH_WEIGHT,
      stats,
      documentCount,
      documentLength,
    }),
    content: scoreWeightedField({
      queryTokens,
      fieldTokens: fieldTokens.content,
      fieldWeight: CONTENT_WEIGHT,
      stats,
      documentCount,
      documentLength,
    }),
    phrase: getPhraseBoost(chunk, question),
  };
  const baseScore = scores.title + scores.tags + scores.heading + scores.path + scores.content + scores.phrase;
  const sourceBoost = baseScore > 0 || pathname === chunk.path ? getSourceBoost(chunk, pathname) : 0;
  const score = Number((baseScore + sourceBoost).toFixed(6));

  return {
    ...chunk,
    score,
    matchReason: getMatchReasons(scores, sourceBoost),
  };
}

function diversifyBySource(chunks: RetrievedChunk[], topK: number) {
  const selectedChunks: RetrievedChunk[] = [];
  const sourceCounts = new Map<string, number>();

  for (const chunk of chunks) {
    const sourceCount = sourceCounts.get(chunk.path) ?? 0;

    if (sourceCount >= 3 && selectedChunks.length < Math.max(topK - 2, 1)) {
      continue;
    }

    selectedChunks.push(chunk);
    sourceCounts.set(chunk.path, sourceCount + 1);

    if (selectedChunks.length >= topK) {
      break;
    }
  }

  return selectedChunks;
}

export function localEnhancedSearch({ chunks, question, pathname, topK }: LocalSearchInput) {
  const queryTokens = expandQuestionTokens(question);
  const stats = buildTokenStats(chunks);
  const rankedChunks = chunks
    .map((chunk) => scoreChunk(chunk, question, queryTokens, pathname, stats, chunks.length))
    .filter((chunk) => chunk.score > 0)
    .sort((chunkA, chunkB) => chunkB.score - chunkA.score || chunkA.id.localeCompare(chunkB.id));

  if (rankedChunks.length > 0) {
    return diversifyBySource(rankedChunks, topK);
  }

  return chunks
    .filter((chunk) => pathname === chunk.path || (pathname !== '/' && chunk.path.startsWith(pathname)))
    .slice(0, topK)
    .map((chunk) => ({
      ...chunk,
      score: 0,
      matchReason: ['fallback'],
    }));
}

import type { AiPageContext, AiRetrievedContext } from './types';

export const MAX_CONTEXT_LENGTH = getPositiveInteger(process.env.AI_MAX_CONTEXT_LENGTH, 18000);
const MAX_SECTION_LENGTH = getPositiveInteger(process.env.AI_MAX_SECTION_LENGTH, 6000);
const RELEVANT_CHUNK_LIMIT = getPositiveInteger(process.env.AI_CONTEXT_RELEVANT_CHUNK_LIMIT, 8);
const CONTEXT_CHUNK_SIZE = getPositiveInteger(process.env.AI_CONTEXT_CHUNK_SIZE, 900);

export const SYSTEM_PROMPT = [
  '你是个人技术网站里的页面上下文问答助手。',
  '只能依据服务端提供的当前页面上下文回答，不要编造上下文之外的事实。',
  '如果上下文没有相关信息，请明确说明“当前页面上下文没有提供这部分信息”。',
  '使用中文回答，优先给出简洁、结构化、可执行的答案。',
  '不要输出 HTML。可以使用普通文本和 Markdown 列表。',
].join('\n');

type ContextChunk = {
  text: string;
  score: number;
  index: number;
};

function getPositiveInteger(value: string | undefined, fallback: number) {
  const parsedValue = Number(value);

  if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
    return fallback;
  }

  return Math.floor(parsedValue);
}

function clipText(text: string, maxLength: number) {
  const normalizedText = text.trim();

  if (normalizedText.length <= maxLength) {
    return normalizedText;
  }

  return `${normalizedText.slice(0, maxLength)}\n\n[该段上下文已截断。]`;
}

function formatMetadata(metadata: AiPageContext['metadata']) {
  if (!metadata) {
    return '无';
  }

  const entries = Object.entries(metadata);

  if (entries.length === 0) {
    return '无';
  }

  return entries
    .map(([key, value]) => `${key}：${Array.isArray(value) ? value.join(', ') : value}`)
    .join('\n');
}

function normalizeSearchText(text: string) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, ' ');
}

function extractQuestionKeywords(question: string) {
  const normalizedQuestion = normalizeSearchText(question);
  const words = normalizedQuestion
    .split(/\s+/)
    .map((word) => word.trim())
    .filter((word) => word.length >= 2);
  const cjkChars = Array.from(question.matchAll(/\p{Script=Han}/gu)).map((match) => match[0]);

  return Array.from(new Set([...words, ...cjkChars])).slice(0, 80);
}

function splitContentIntoChunks(content: string) {
  const blocks = content
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  const chunks: string[] = [];

  blocks.forEach((block) => {
    if (block.length <= CONTEXT_CHUNK_SIZE) {
      chunks.push(block);
      return;
    }

    for (let index = 0; index < block.length; index += CONTEXT_CHUNK_SIZE) {
      chunks.push(block.slice(index, index + CONTEXT_CHUNK_SIZE));
    }
  });

  return chunks;
}

function scoreChunk(chunk: string, keywords: string[]) {
  if (keywords.length === 0) {
    return 0;
  }

  const normalizedChunk = normalizeSearchText(chunk);

  return keywords.reduce((score, keyword) => {
    const normalizedKeyword = normalizeSearchText(keyword).trim();

    if (!normalizedKeyword) {
      return score;
    }

    if (normalizedChunk.includes(normalizedKeyword)) {
      return score + Math.max(1, Math.min(normalizedKeyword.length, 8));
    }

    return score;
  }, 0);
}

function extractRelevantContent(content: string, question: string, maxLength: number) {
  const normalizedContent = content.trim();

  if (normalizedContent.length <= maxLength) {
    return normalizedContent;
  }

  const keywords = extractQuestionKeywords(question);
  const chunks = splitContentIntoChunks(normalizedContent);
  const rankedChunks = chunks
    .map<ContextChunk>((chunk, index) => ({
      text: chunk,
      score: scoreChunk(chunk, keywords),
      index,
    }))
    .filter((chunk) => chunk.score > 0)
    .sort((chunkA, chunkB) => chunkB.score - chunkA.score || chunkA.index - chunkB.index)
    .slice(0, RELEVANT_CHUNK_LIMIT)
    .sort((chunkA, chunkB) => chunkA.index - chunkB.index);

  const selectedChunks = rankedChunks.length > 0
    ? rankedChunks
    : chunks.slice(0, Math.max(1, Math.min(RELEVANT_CHUNK_LIMIT, chunks.length))).map((chunk, index) => ({
      text: chunk,
      score: 0,
      index,
    }));
  const clippedChunks: string[] = [];
  let usedLength = 0;

  for (const chunk of selectedChunks) {
    const remainingLength = maxLength - usedLength;

    if (remainingLength <= 0) {
      break;
    }

    const clippedChunk = clipText(chunk.text, remainingLength);

    clippedChunks.push(clippedChunk);
    usedLength += clippedChunk.length + 2;
  }

  return [
    '[以下为按用户问题提取的页面相关片段，原文过长时不会完整发送给模型。]',
    clippedChunks.join('\n\n'),
  ].join('\n\n');
}

function getSectionBudget(context: AiPageContext) {
  const sectionCount = context.sections?.length ?? 1;

  return Math.max(1200, Math.min(MAX_SECTION_LENGTH, Math.floor(MAX_CONTEXT_LENGTH / Math.max(1, sectionCount))));
}

function formatContextSections(context: AiPageContext, question: string) {
  if (!context.sections || context.sections.length === 0) {
    return extractRelevantContent(context.content, question, MAX_CONTEXT_LENGTH);
  }

  const sectionBudget = getSectionBudget(context);

  return context.sections
    .map((section) => [
      `## ${section.title}`,
      extractRelevantContent(section.content, question, sectionBudget),
    ].join('\n'))
    .join('\n\n');
}

function formatRetrievedChunks(retrieval: AiRetrievedContext) {
  if (retrieval.chunks.length === 0) {
    return '';
  }

  return retrieval.chunks
    .map((chunk, index) => [
      `## 检索片段 ${index + 1}`,
      `来源类型：${chunk.sourceType}`,
      `来源标题：${chunk.title}`,
      `来源路径：${chunk.path}`,
      chunk.heading ? `小节：${chunk.heading}` : '',
      `标签：${chunk.tags.join(', ') || '无'}`,
      `相关分：${chunk.score}`,
      '',
      clipText(chunk.content, MAX_SECTION_LENGTH),
    ].filter(Boolean).join('\n'))
    .join('\n\n');
}

export function buildPagePrompt(
  context: AiPageContext,
  question: string,
  retrieval?: AiRetrievedContext
) {
  const retrievedContent = retrieval ? formatRetrievedChunks(retrieval) : '';
  const hasRetrievedContent = Boolean(retrievedContent);
  const clippedContent = clipText(
    retrievedContent || formatContextSections(context, question),
    MAX_CONTEXT_LENGTH
  );

  return [
    `当前路径：${context.path}`,
    `上下文类型：${context.kind}`,
    `来源：${context.sourceLabel}`,
    `标题：${context.title}`,
    `摘要：${context.summary || '无'}`,
    `标签：${context.tags.join(', ') || '无'}`,
    '',
    '结构化元信息：',
    formatMetadata(context.metadata),
    '',
    hasRetrievedContent && retrieval ? `检索模式：${retrieval.mode}` : '检索模式：none',
    '',
    hasRetrievedContent ? '检索命中的参考片段：' : '页面上下文内容：',
    '---',
    clippedContent,
    '---',
    '',
    `用户问题：${question}`,
  ].join('\n');
}

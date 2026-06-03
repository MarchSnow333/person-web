'use client';

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { AI_PROVIDER_OPTIONS } from '@/lib/ai/config';
import { getModelDisplayName } from '@/lib/ai/display';
import type { AiProviderId, AiProviderOption, AiSourceMetadata, AiSourceReference } from '@/lib/ai/types';
import styles from './AIWidget.module.css';

interface Message {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  sources?: AiSourceMetadata | null;
}

interface LastQuestion {
  text: string;
  userMessageId: string;
  aiMessageId: string;
}

type StoredConversation = {
  messages: Message[];
  lastQuestion: LastQuestion | null;
};

type StoredConversationMap = Record<string, StoredConversation>;

type ModelPreference = {
  provider: AiProviderId;
  model: string;
};

type MarkdownBlock =
  | { type: 'heading'; level: 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'code'; code: string; language: string }
  | { type: 'quote'; text: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'divider' };

const CONVERSATION_STORAGE_KEY = 'ai-widget:sessions:v1';
const MODEL_PREFERENCE_STORAGE_KEY = 'ai-widget:model-preference:v1';
const SEMANTIC_RETRIEVAL_STORAGE_KEY = 'ai-widget:semantic-retrieval:v1';
const AI_SOURCES_HEADER = 'X-AI-Sources';
const MAX_STORED_MESSAGES = 30;
const DEFAULT_VISIBLE_SOURCE_COUNT = 3;

function getSafeHref(url: string) {
  const href = url.trim();
  const normalizedHref = href.toLowerCase();

  if (
    href.startsWith('/') ||
    href.startsWith('#') ||
    normalizedHref.startsWith('http://') ||
    normalizedHref.startsWith('https://') ||
    normalizedHref.startsWith('mailto:')
  ) {
    return href;
  }

  return '';
}

function splitTrailingUrlPunctuation(url: string) {
  let safeUrl = url;
  let suffix = '';

  while (/[.,!?;:)]$/.test(safeUrl)) {
    suffix = safeUrl.slice(-1) + suffix;
    safeUrl = safeUrl.slice(0, -1);
  }

  return { safeUrl, suffix };
}

function renderSafeLink(label: React.ReactNode, url: string, key: string) {
  const href = getSafeHref(url);

  if (!href) {
    return <React.Fragment key={key}>{label}</React.Fragment>;
  }

  const isExternalLink = /^(https?:|mailto:)/i.test(href);

  return (
    <a
      key={key}
      href={href}
      target={isExternalLink ? '_blank' : undefined}
      rel={isExternalLink ? 'noreferrer noopener' : undefined}
    >
      {label}
    </a>
  );
}

function isSourceReference(value: unknown): value is AiSourceReference {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<AiSourceReference>;

  return (
    typeof candidate.title === 'string' &&
    typeof candidate.path === 'string' &&
    (candidate.sourceType === 'blog' || candidate.sourceType === 'project' || candidate.sourceType === 'site') &&
    Array.isArray(candidate.headings) &&
    candidate.headings.every((heading) => typeof heading === 'string') &&
    Array.isArray(candidate.tags) &&
    candidate.tags.every((tag) => typeof tag === 'string') &&
    typeof candidate.score === 'number' &&
    Number.isFinite(candidate.score) &&
    typeof candidate.chunkCount === 'number' &&
    Number.isFinite(candidate.chunkCount) &&
    Array.isArray(candidate.matchReasons) &&
    candidate.matchReasons.every((reason) => typeof reason === 'string') &&
    typeof candidate.excerpt === 'string'
  );
}

function sanitizeSourceMetadata(value: unknown): AiSourceMetadata | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }

  const candidate = value as Partial<AiSourceMetadata>;

  if (
    (candidate.mode !== 'local' && candidate.mode !== 'vector') ||
    typeof candidate.hitCount !== 'number' ||
    typeof candidate.sourceCount !== 'number' ||
    typeof candidate.topScore !== 'number' ||
    !Array.isArray(candidate.sources)
  ) {
    return null;
  }

  const sources = candidate.sources.filter(isSourceReference);

  if (sources.length === 0) {
    return null;
  }

  return {
    mode: candidate.mode,
    hitCount: candidate.hitCount,
    sourceCount: candidate.sourceCount,
    topScore: candidate.topScore,
    sources,
  };
}

function parseSourceMetadataHeader(headers: Headers) {
  const rawValue = headers.get(AI_SOURCES_HEADER);

  if (!rawValue) {
    return null;
  }

  try {
    return sanitizeSourceMetadata(JSON.parse(decodeURIComponent(rawValue)));
  } catch {
    return null;
  }
}

function getRetrievalModeLabel(mode: AiSourceMetadata['mode']) {
  return mode === 'vector' ? '语义检索' : '本地检索';
}

function formatSourceScore(score: number) {
  if (!Number.isFinite(score)) {
    return '0';
  }

  return score >= 10 ? score.toFixed(1) : score.toFixed(2);
}

function parseInlineMarkdown(text: string) {
  const inlinePattern = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^) \t]+\)|(?:https?:\/\/|mailto:)[^\s<]+)/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = inlinePattern.exec(text))) {
    const token = match[0];

    if (match.index > lastIndex) {
      parts.push(
        <React.Fragment key={`text-${lastIndex}`}>
          {text.slice(lastIndex, match.index)}
        </React.Fragment>
      );
    }

    if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(<code key={`code-${match.index}`}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={`strong-${match.index}`}>{token.slice(2, -2)}</strong>);
    } else {
      const markdownLinkMatch = token.match(/^\[([^\]]+)\]\(([^) \t]+)\)$/);

      if (markdownLinkMatch) {
        parts.push(renderSafeLink(markdownLinkMatch[1], markdownLinkMatch[2], `link-${match.index}`));
      } else {
        const { safeUrl, suffix } = splitTrailingUrlPunctuation(token);

        parts.push(renderSafeLink(safeUrl, safeUrl, `url-${match.index}`));

        if (suffix) {
          parts.push(<React.Fragment key={`url-suffix-${match.index}`}>{suffix}</React.Fragment>);
        }
      }
    }

    lastIndex = inlinePattern.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(<React.Fragment key={`text-${lastIndex}`}>{text.slice(lastIndex)}</React.Fragment>);
  }

  return parts;
}

function isHorizontalRule(line: string) {
  return /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line);
}

function splitTableRow(line: string) {
  const trimmedLine = line.trim();

  if (!trimmedLine.includes('|')) {
    return [];
  }

  return trimmedLine
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isTableSeparator(line: string) {
  const cells = splitTableRow(line);

  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function normalizeTableCells(cells: string[], columnCount: number) {
  return Array.from({ length: columnCount }, (_, index) => cells[index] ?? '');
}

function parseTable(lines: string[], startIndex: number) {
  const headerCells = splitTableRow(lines[startIndex]);
  const separatorLine = lines[startIndex + 1];

  if (headerCells.length < 2 || !separatorLine || !isTableSeparator(separatorLine)) {
    return null;
  }

  const rows: string[][] = [];
  let nextIndex = startIndex + 2;

  while (nextIndex < lines.length) {
    const line = lines[nextIndex];

    if (!line.trim() || isTableSeparator(line)) {
      break;
    }

    const rowCells = splitTableRow(line);

    if (rowCells.length === 0) {
      break;
    }

    rows.push(normalizeTableCells(rowCells, headerCells.length));
    nextIndex += 1;
  }

  return {
    block: {
      type: 'table' as const,
      headers: headerCells,
      rows,
    },
    nextIndex,
  };
}

function parseMarkdownBlocks(text: string): MarkdownBlock[] {
  const normalizedText = text.replace(/\r\n/g, '\n');
  const lines = normalizedText.split('\n');
  const blocks: MarkdownBlock[] = [];
  let paragraphLines: string[] = [];
  let codeLines: string[] = [];
  let codeLanguage = '';
  let isInCodeBlock = false;

  const flushParagraph = () => {
    const paragraph = paragraphLines.join('\n').trim();

    if (paragraph) {
      blocks.push({ type: 'paragraph', text: paragraph });
    }

    paragraphLines = [];
  };

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    const codeFenceMatch = line.match(/^```(\w+)?\s*$/);

    if (codeFenceMatch) {
      if (isInCodeBlock) {
        blocks.push({
          type: 'code',
          code: codeLines.join('\n'),
          language: codeLanguage,
        });
        codeLines = [];
        codeLanguage = '';
        isInCodeBlock = false;
      } else {
        flushParagraph();
        isInCodeBlock = true;
        codeLanguage = codeFenceMatch[1] ?? '';
      }
      continue;
    }

    if (isInCodeBlock) {
      codeLines.push(line);
      continue;
    }

    const tableParseResult = parseTable(lines, lineIndex);

    if (tableParseResult) {
      flushParagraph();
      blocks.push(tableParseResult.block);
      lineIndex = tableParseResult.nextIndex - 1;
      continue;
    }

    const blockquoteMatch = line.match(/^\s*>\s?(.*)$/);

    if (blockquoteMatch) {
      flushParagraph();

      const quoteLines = [blockquoteMatch[1]];
      let nextLineIndex = lineIndex + 1;

      while (nextLineIndex < lines.length) {
        const quoteMatch = lines[nextLineIndex].match(/^\s*>\s?(.*)$/);

        if (!quoteMatch) {
          break;
        }

        quoteLines.push(quoteMatch[1]);
        nextLineIndex += 1;
      }

      blocks.push({ type: 'quote', text: quoteLines.join('\n').trim() });
      lineIndex = nextLineIndex - 1;
      continue;
    }

    if (isHorizontalRule(line)) {
      flushParagraph();
      blocks.push({ type: 'divider' });
      continue;
    }

    if (!line.trim()) {
      flushParagraph();
      continue;
    }

    const headingMatch = line.match(/^(#{2,3})\s+(.+)$/);

    if (headingMatch) {
      flushParagraph();
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length as 2 | 3,
        text: headingMatch[2].trim(),
      });
      continue;
    }

    const unorderedListMatch = line.match(/^\s*[-*]\s+(.+)$/);
    const orderedListMatch = line.match(/^\s*\d+\.\s+(.+)$/);

    if (unorderedListMatch || orderedListMatch) {
      flushParagraph();

      const ordered = Boolean(orderedListMatch);
      const item = (orderedListMatch?.[1] ?? unorderedListMatch?.[1] ?? '').trim();
      const previousBlock = blocks[blocks.length - 1];

      if (previousBlock?.type === 'list' && previousBlock.ordered === ordered) {
        previousBlock.items.push(item);
      } else {
        blocks.push({ type: 'list', ordered, items: [item] });
      }
      continue;
    }

    paragraphLines.push(line);
  }

  if (isInCodeBlock) {
    blocks.push({
      type: 'code',
      code: codeLines.join('\n'),
      language: codeLanguage,
    });
  }

  flushParagraph();

  return blocks;
}

async function copyText(text: string) {
  if (!navigator.clipboard) {
    throw new Error('当前浏览器不支持剪贴板。');
  }

  await navigator.clipboard.writeText(text);
}

function CopyButton({
  text,
  label,
  compact = false,
  onCopied,
}: {
  text: string;
  label: string;
  compact?: boolean;
  onCopied: (label: string) => void;
}) {
  const handleCopy = async () => {
    await copyText(text);
    onCopied(label);
  };

  return (
    <button
      type="button"
      className={`${styles.messageActionButton} ${compact ? styles.messageActionButtonCompact : ''}`}
      onClick={handleCopy}
      aria-label={label}
      title={label}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M8 8h10v10H8z" />
        <path d="M6 14H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v1" />
      </svg>
    </button>
  );
}

function MarkdownMessage({ text, onCopied }: { text: string; onCopied: (label: string) => void }) {
  const blocks = useMemo(() => parseMarkdownBlocks(text), [text]);

  if (!text.trim()) {
    return null;
  }

  return (
    <div className={styles.markdownContent}>
      {blocks.map((block, index) => {
        if (block.type === 'heading') {
          const HeadingTag = block.level === 2 ? 'h2' : 'h3';

          return <HeadingTag key={`${block.type}-${index}`}>{parseInlineMarkdown(block.text)}</HeadingTag>;
        }

        if (block.type === 'list') {
          const ListTag = block.ordered ? 'ol' : 'ul';

          return (
            <ListTag key={`${block.type}-${index}`}>
              {block.items.map((item, itemIndex) => (
                <li key={`${item}-${itemIndex}`}>{parseInlineMarkdown(item)}</li>
              ))}
            </ListTag>
          );
        }

        if (block.type === 'code') {
          return (
            <div key={`${block.type}-${index}`} className={styles.codeBlock}>
              <div className={styles.codeBlockHeader}>
                <span>{block.language || 'code'}</span>
                <CopyButton
                  text={block.code}
                  label="复制代码"
                  compact
                  onCopied={onCopied}
                />
              </div>
              <pre>
                <code>{block.code}</code>
              </pre>
            </div>
          );
        }

        if (block.type === 'quote') {
          return (
            <blockquote key={`${block.type}-${index}`}>
              {block.text.split('\n').map((line, lineIndex) => (
                <p key={`${line}-${lineIndex}`}>{parseInlineMarkdown(line)}</p>
              ))}
            </blockquote>
          );
        }

        if (block.type === 'table') {
          return (
            <div key={`${block.type}-${index}`} className={styles.tableScroller}>
              <table>
                <thead>
                  <tr>
                    {block.headers.map((header, headerIndex) => (
                      <th key={`${header}-${headerIndex}`}>{parseInlineMarkdown(header)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rowIndex) => (
                    <tr key={`${row.join('-')}-${rowIndex}`}>
                      {row.map((cell, cellIndex) => (
                        <td key={`${cell}-${cellIndex}`}>{parseInlineMarkdown(cell)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === 'divider') {
          return <hr key={`${block.type}-${index}`} />;
        }

        return <p key={`${block.type}-${index}`}>{parseInlineMarkdown(block.text)}</p>;
      })}
    </div>
  );
}

function SourceReferences({ metadata }: { metadata: AiSourceMetadata }) {
  const [expanded, setExpanded] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const visibleSources = showAll
    ? metadata.sources
    : metadata.sources.slice(0, DEFAULT_VISIBLE_SOURCE_COUNT);
  const hiddenCount = Math.max(0, metadata.sources.length - visibleSources.length);

  return (
    <div className={styles.sourceReferences}>
      <button
        type="button"
        className={styles.sourceSummary}
        onClick={() => setExpanded((current) => !current)}
        aria-expanded={expanded}
      >
        <span>参考来源 {metadata.sources.length} 个 · {getRetrievalModeLabel(metadata.mode)}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {expanded && (
        <div className={styles.sourceList}>
          {visibleSources.map((source, sourceIndex) => (
            <a
              key={`${source.path}-${sourceIndex}`}
              className={styles.sourceItem}
              href={source.path}
            >
              <span className={styles.sourceRank}>{sourceIndex + 1}</span>
              <span className={styles.sourceBody}>
                <span className={styles.sourceTitle}>{source.title}</span>
                <span className={styles.sourceMeta}>
                  {source.path} · 相关分 {formatSourceScore(source.score)}
                  {source.chunkCount > 1 ? ` · ${source.chunkCount} 个片段` : ''}
                </span>
                {source.headings.length > 0 && (
                  <span className={styles.sourceHeadings}>
                    命中小节：{source.headings.slice(0, 3).join('、')}
                  </span>
                )}
                {source.excerpt && <span className={styles.sourceExcerpt}>{source.excerpt}</span>}
              </span>
            </a>
          ))}

          {hiddenCount > 0 && (
            <button
              type="button"
              className={styles.showAllSourcesButton}
              onClick={() => setShowAll(true)}
            >
              查看全部，另有 {hiddenCount} 个来源
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function getContextLabel(pathname: string) {
  if (pathname === '/') return '首页概览';
  if (pathname === '/projects') return '项目列表';
  if (pathname.startsWith('/projects/')) return '当前项目文档';
  if (pathname === '/blog') return '博客列表';
  if (pathname.startsWith('/blog/')) return '当前博客文章';

  return '站点索引';
}

function getPresetQuestions(pathname: string) {
  if (pathname.startsWith('/projects/')) {
    return ['这个项目解决了什么问题？', '它的核心技术架构是什么？', '如何部署或二次开发？'];
  }

  if (pathname.startsWith('/blog/')) {
    return ['这篇文章的核心观点是什么？', '帮我提炼实践步骤', '文章里有哪些关键技术点？'];
  }

  if (pathname === '/projects') {
    return ['有哪些项目适合优先查看？', '按技术栈帮我归类项目', '哪个项目最能体现 AI 能力？'];
  }

  if (pathname === '/blog') {
    return ['有哪些文章可以先读？', '按标签总结文章主题', '帮我找 Next.js 相关内容'];
  }

  return ['这个网站主要展示什么？', '有哪些项目和文章？', '帮我推荐一个阅读路线'];
}

function createWelcomeMessage(pathname: string): Message {
  return {
    id: `welcome-${pathname}`,
    sender: 'ai',
    text: `你好，当前上下文是「${getContextLabel(pathname)}」。你可以直接问我这个页面里的内容。`,
  };
}

function getStorageKey(pathname: string) {
  return pathname || '/';
}

function sanitizeMessages(messages: unknown): Message[] {
  if (!Array.isArray(messages)) {
    return [];
  }

  return messages
    .filter((message): message is Message => {
      if (typeof message !== 'object' || message === null) {
        return false;
      }

      const candidate = message as Partial<Message>;

      return (
        typeof candidate.id === 'string' &&
        (candidate.sender === 'ai' || candidate.sender === 'user') &&
        typeof candidate.text === 'string'
      );
    })
    .map((message) => ({
      ...message,
      sources: message.sender === 'ai'
        ? sanitizeSourceMetadata((message as Partial<Message>).sources)
        : null,
    }))
    .slice(-MAX_STORED_MESSAGES);
}

function sanitizeLastQuestion(lastQuestion: unknown): LastQuestion | null {
  if (typeof lastQuestion !== 'object' || lastQuestion === null) {
    return null;
  }

  const candidate = lastQuestion as Partial<LastQuestion>;

  if (
    typeof candidate.text !== 'string' ||
    typeof candidate.userMessageId !== 'string' ||
    typeof candidate.aiMessageId !== 'string'
  ) {
    return null;
  }

  return {
    text: candidate.text,
    userMessageId: candidate.userMessageId,
    aiMessageId: candidate.aiMessageId,
  };
}

function getValidLastQuestion(lastQuestion: LastQuestion | null, messages: Message[]) {
  if (!lastQuestion) {
    return null;
  }

  const messageIds = new Set(messages.map((message) => message.id));

  return messageIds.has(lastQuestion.userMessageId) && messageIds.has(lastQuestion.aiMessageId)
    ? lastQuestion
    : null;
}

function getMessageSequence(messages: Message[]) {
  return messages.reduce((maxSequence, message) => {
    const sequenceMatch = message.id.match(/-(\d+)$/);
    const sequence = sequenceMatch ? Number(sequenceMatch[1]) : 0;

    return Number.isFinite(sequence) ? Math.max(maxSequence, sequence) : maxSequence;
  }, 1);
}

function readStoredConversationMap(snapshot?: string) {
  try {
    const rawValue = snapshot ?? window.sessionStorage.getItem(CONVERSATION_STORAGE_KEY);

    if (!rawValue) {
      return {};
    }

    const parsedValue = JSON.parse(rawValue) as Record<string, unknown>;
    const conversations: StoredConversationMap = {};

    Object.entries(parsedValue).forEach(([key, value]) => {
      if (typeof value !== 'object' || value === null) {
        return;
      }

      const record = value as Partial<StoredConversation>;
      const messages = sanitizeMessages(record.messages);

      if (messages.length === 0) {
        return;
      }

      conversations[key] = {
        messages,
        lastQuestion: getValidLastQuestion(sanitizeLastQuestion(record.lastQuestion), messages),
      };
    });

    return conversations;
  } catch {
    return {};
  }
}

function readStoredConversation(pathname: string, snapshot?: string): StoredConversation | null {
  return readStoredConversationMap(snapshot)[getStorageKey(pathname)] ?? null;
}

function subscribeToConversationStore(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener('ai-widget-conversation-store', callback);

  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener('ai-widget-conversation-store', callback);
  };
}

function getConversationStoreSnapshot() {
  return window.sessionStorage.getItem(CONVERSATION_STORAGE_KEY) ?? '';
}

function getServerConversationStoreSnapshot() {
  return '';
}

function writeStoredConversation(pathname: string, conversation: StoredConversation) {
  try {
    const conversations = readStoredConversationMap();
    const storageKey = getStorageKey(pathname);
    const messages = conversation.messages.slice(-MAX_STORED_MESSAGES);

    conversations[storageKey] = {
      messages,
      lastQuestion: getValidLastQuestion(conversation.lastQuestion, messages),
    };

    window.sessionStorage.setItem(CONVERSATION_STORAGE_KEY, JSON.stringify(conversations));
    window.dispatchEvent(new Event('ai-widget-conversation-store'));
  } catch {
    // sessionStorage 可能被浏览器策略禁用，失败时只保留内存会话。
  }
}

function readModelPreference(): ModelPreference | null {
  try {
    const rawValue = window.localStorage.getItem(MODEL_PREFERENCE_STORAGE_KEY);

    if (!rawValue) {
      return null;
    }

    const parsedValue = JSON.parse(rawValue) as Partial<ModelPreference>;

    if (!parsedValue.provider || !parsedValue.model) {
      return null;
    }

    return {
      provider: parsedValue.provider,
      model: parsedValue.model,
    };
  } catch {
    return null;
  }
}

function writeModelPreference(preference: ModelPreference) {
  try {
    window.localStorage.setItem(MODEL_PREFERENCE_STORAGE_KEY, JSON.stringify(preference));
  } catch {
    // localStorage 不可用时忽略，模型选择仍保留在当前内存状态。
  }
}

function readSemanticRetrievalPreference() {
  if (typeof window === 'undefined') {
    return false;
  }

  try {
    return window.localStorage.getItem(SEMANTIC_RETRIEVAL_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeSemanticRetrievalPreference(enabled: boolean) {
  try {
    window.localStorage.setItem(SEMANTIC_RETRIEVAL_STORAGE_KEY, String(enabled));
  } catch {
    // localStorage 不可用时忽略，语义检索开关仍保留在当前内存状态。
  }
}

function resolveProviderPreference(providerOptions: AiProviderOption[], preference: ModelPreference | null) {
  const preferredProvider = preference
    ? providerOptions.find((option) => option.id === preference.provider)
    : undefined;
  const provider = preferredProvider ?? providerOptions[0];
  const preferredModel = preference?.model ?? '';
  const model = provider?.models.includes(preferredModel)
    ? preferredModel
    : provider?.models[0] ?? '';

  return { provider, model };
}

export default function AIWidget() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [availableProviders, setAvailableProviders] = useState<AiProviderOption[]>([]);
  const [providersLoaded, setProvidersLoaded] = useState(false);
  const [provider, setProvider] = useState<AiProviderId>('gemini');
  const [model, setModel] = useState<string>(AI_PROVIDER_OPTIONS[0].models[0]);
  const [conversationPath, setConversationPath] = useState(pathname);
  const [messages, setMessages] = useState<Message[]>(() => [createWelcomeMessage(pathname)]);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [streamError, setStreamError] = useState('');
  const [providerNotice, setProviderNotice] = useState('');
  const [copiedLabel, setCopiedLabel] = useState('');
  const [lastQuestion, setLastQuestion] = useState<LastQuestion | null>(null);
  const [semanticRetrievalEnabled, setSemanticRetrievalEnabled] = useState(readSemanticRetrievalPreference);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const messageIdRef = useRef(1);
  const abortControllerRef = useRef<AbortController | null>(null);
  const streamBufferRef = useRef('');
  const animationFrameRef = useRef<number | null>(null);
  const activePathRef = useRef(pathname);
  const hasHydratedConversationRef = useRef(false);

  const providerOptions = providersLoaded ? availableProviders : AI_PROVIDER_OPTIONS;
  const activeProvider =
    providerOptions.find((option) => option.id === provider) ?? providerOptions[0] ?? AI_PROVIDER_OPTIONS[0];
  const contextLabel = getContextLabel(pathname);
  const presetQuestions = useMemo(() => getPresetQuestions(pathname), [pathname]);
  const conversationStoreSnapshot = useSyncExternalStore(
    subscribeToConversationStore,
    getConversationStoreSnapshot,
    getServerConversationStoreSnapshot
  );
  const routeConversation = useMemo<StoredConversation>(() => {
    const storedConversation = readStoredConversation(pathname, conversationStoreSnapshot);

    return storedConversation ?? {
      messages: [createWelcomeMessage(pathname)],
      lastQuestion: null,
    };
  }, [pathname, conversationStoreSnapshot]);
  const routeMessageSequence = useMemo(
    () => getMessageSequence(routeConversation.messages),
    [routeConversation.messages]
  );

  const showCopiedFeedback = (label: string) => {
    setCopiedLabel(label);
    window.setTimeout(() => setCopiedLabel(''), 1600);
  };

  useEffect(() => {
    let cancelled = false;

    async function loadConfiguredProviders() {
      try {
        const response = await fetch('/api/ai/providers', {
          cache: 'no-store',
        });

        if (!response.ok) {
          throw new Error('无法读取模型配置。');
        }

        const data = (await response.json()) as { providers?: AiProviderOption[] };
        const configuredProviders = data.providers ?? [];

        if (cancelled) return;

        setAvailableProviders(configuredProviders);
        setProvidersLoaded(true);
        setProviderNotice(configuredProviders.length === 0 ? '服务端还没有配置可用的模型 Key。' : '');

        if (configuredProviders.length > 0) {
          const preference = readModelPreference();
          const resolvedPreference = resolveProviderPreference(configuredProviders, preference);

          if (resolvedPreference.provider) {
            setProvider(resolvedPreference.provider.id);
            setModel(resolvedPreference.model);
          }
        }
      } catch {
        if (!cancelled) {
          setAvailableProviders([]);
          setProvidersLoaded(true);
          setProviderNotice('模型配置读取失败，请检查 /api/ai/providers 或服务端环境变量。');
        }
      }
    }

    loadConfiguredProviders();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping, isOpen]);

  useEffect(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    streamBufferRef.current = '';
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    activePathRef.current = pathname;
    hasHydratedConversationRef.current = false;

    const syncFrame = window.requestAnimationFrame(() => {
      setIsTyping(false);
      setStreamError('');
      setCopiedLabel('');
      setConversationPath(pathname);
      setMessages(routeConversation.messages);
      setLastQuestion(routeConversation.lastQuestion);
      messageIdRef.current = routeMessageSequence;
      hasHydratedConversationRef.current = true;
    });

    return () => {
      window.cancelAnimationFrame(syncFrame);
    };
  }, [pathname, routeConversation, routeMessageSequence]);

  useEffect(() => {
    if (!hasHydratedConversationRef.current || isTyping) {
      return;
    }

    if (conversationPath !== activePathRef.current) {
      return;
    }

    writeStoredConversation(conversationPath, {
      messages,
      lastQuestion,
    });
  }, [messages, lastQuestion, isTyping, conversationPath]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, []);

  const createMessageId = (prefix: string) => {
    messageIdRef.current += 1;
    return `${prefix}-${messageIdRef.current}`;
  };

  const updateMessageText = (id: string, updater: (text: string) => string) => {
    setMessages((currentMessages) =>
      currentMessages.map((message) =>
        message.id === id ? { ...message, text: updater(message.text) } : message
      )
    );
  };

  const updateMessageSources = (id: string, sources: AiSourceMetadata | null) => {
    setMessages((currentMessages) =>
      currentMessages.map((message) =>
        message.id === id ? { ...message, sources } : message
      )
    );
  };

  const flushBufferedText = (messageId: string, immediate = false) => {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    const flush = () => {
      const bufferedText = streamBufferRef.current;

      if (!bufferedText) {
        animationFrameRef.current = null;
        return;
      }

      const takeLength = immediate ? bufferedText.length : Math.min(12, bufferedText.length);
      const nextText = bufferedText.slice(0, takeLength);

      streamBufferRef.current = bufferedText.slice(takeLength);
      updateMessageText(messageId, (currentText) => currentText + nextText);

      if (streamBufferRef.current) {
        animationFrameRef.current = window.requestAnimationFrame(flush);
      } else {
        animationFrameRef.current = null;
      }
    };

    if (immediate) {
      flush();
    } else {
      animationFrameRef.current = window.requestAnimationFrame(flush);
    }
  };

  const appendStreamText = (messageId: string, text: string) => {
    streamBufferRef.current += text;

    if (animationFrameRef.current === null) {
      flushBufferedText(messageId);
    }
  };

  const handleProviderChange = (nextProvider: AiProviderId) => {
    const nextProviderOption = providerOptions.find((option) => option.id === nextProvider) ?? providerOptions[0];
    const nextModel = nextProviderOption.models[0];

    setProvider(nextProvider);
    setModel(nextModel);
    writeModelPreference({ provider: nextProvider, model: nextModel });
  };

  const handleModelChange = (nextModel: string) => {
    setModel(nextModel);
    writeModelPreference({ provider, model: nextModel });
  };

  const handleSemanticRetrievalChange = (enabled: boolean) => {
    setSemanticRetrievalEnabled(enabled);
    writeSemanticRetrievalPreference(enabled);
  };

  const handleStop = () => {
    abortControllerRef.current?.abort();
    setIsTyping(false);
  };

  const getFriendlyErrorMessage = (status: number, fallback: string) => {
    if (status === 400) return fallback || '问题格式不正确，请调整后再试。';
    if (status === 403) return '当前请求来源不被允许，请检查站点访问地址配置。';
    if (status === 404) return '当前页面没有找到可用上下文。';
    if (status === 429) return '请求太频繁了，请稍后再试。';
    if (status === 502) return fallback || '模型服务暂时不可用，请稍后重试。';

    return fallback || 'AI 服务暂时不可用，请稍后重试。';
  };

  const resetConversation = () => {
    handleStop();
    const welcomeMessages = [createWelcomeMessage(pathname)];

    setStreamError('');
    setLastQuestion(null);
    setMessages(welcomeMessages);
    writeStoredConversation(pathname, {
      messages: welcomeMessages,
      lastQuestion: null,
    });
  };

  const handleSend = async (text: string, options?: { retry?: boolean }) => {
    const question = text.trim();

    if (!question || isTyping || providerOptions.length === 0) return;

    const userMsgId = options?.retry && lastQuestion ? lastQuestion.userMessageId : createMessageId('user');
    const aiMsgId = createMessageId('ai');
    const nextLastQuestion = { text: question, userMessageId: userMsgId, aiMessageId: aiMsgId };
    const requestPathname = pathname;

    setMessages((currentMessages) => {
      if (options?.retry && lastQuestion) {
        return [
          ...currentMessages.filter((message) => message.id !== lastQuestion.aiMessageId),
          { id: aiMsgId, sender: 'ai', text: '' },
        ];
      }

      return [
        ...currentMessages,
        { id: userMsgId, sender: 'user', text: question },
        { id: aiMsgId, sender: 'ai', text: '' },
      ];
    });
    setLastQuestion(nextLastQuestion);
    setInputText('');
    setIsTyping(true);
    setStreamError('');
    streamBufferRef.current = '';

    const abortController = new AbortController();
    abortControllerRef.current = abortController;
    const isRequestActive = () =>
      abortControllerRef.current === abortController && activePathRef.current === requestPathname;

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          pathname: requestPathname,
          provider,
          model,
          enableSemanticRetrieval: semanticRetrievalEnabled,
        }),
        signal: abortController.signal,
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(getFriendlyErrorMessage(response.status, data?.error || ''));
      }

      const sources = parseSourceMetadataHeader(response.headers);

      if (sources && isRequestActive()) {
        updateMessageSources(aiMsgId, sources);
      }

      const reader = response.body?.getReader();

      if (!reader) {
        throw new Error('浏览器未能读取 AI 响应流。');
      }

      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();

        if (done) break;

        const chunk = decoder.decode(value, { stream: true });

        if (chunk && isRequestActive()) {
          appendStreamText(aiMsgId, chunk);
        }
      }

      const tail = decoder.decode();

      if (tail && isRequestActive()) {
        appendStreamText(aiMsgId, tail);
      }

      if (isRequestActive()) {
        flushBufferedText(aiMsgId, true);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        if (isRequestActive()) {
          flushBufferedText(aiMsgId, true);
          updateMessageText(aiMsgId, (currentText) => currentText || '已停止生成。');
        }
      } else {
        const message = error instanceof Error ? error.message : '无法连接 AI 服务，请稍后重试。';

        if (isRequestActive()) {
          streamBufferRef.current = '';
          setStreamError(message);
          updateMessageSources(aiMsgId, null);
          updateMessageText(aiMsgId, () => message);
        }
      }
    } finally {
      if (abortControllerRef.current === abortController) {
        abortControllerRef.current = null;
        setIsTyping(false);
      }
    }
  };

  const handleFormSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    handleSend(inputText);
  };

  return (
    <div className={`${styles.assistantShell} ${isOpen ? styles.assistantShellOpen : ''}`}>
      {isOpen && (
        <section className={styles.panel} aria-label="页面 AI 助手">
          <div className={styles.panelHeader}>
            <div className={styles.headerIdentity}>
              <span className={`${styles.statusIndicator} ${isTyping ? styles.statusIndicatorActive : ''}`}></span>
              <div>
                <div className={styles.panelTitle}>页面智能助理</div>
                <div className={styles.contextLine}>{contextLabel} · {isTyping ? '正在生成' : '就绪'}</div>
              </div>
            </div>

            <div className={styles.headerActions}>
              <button
                type="button"
                className={styles.iconButton}
                onClick={() => lastQuestion && handleSend(lastQuestion.text, { retry: true })}
                disabled={isTyping || !lastQuestion}
                aria-label="重新生成"
                title="重新生成"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M20 11a8.1 8.1 0 0 0-15.5-2M4 5v4h4" />
                  <path d="M4 13a8.1 8.1 0 0 0 15.5 2M20 19v-4h-4" />
                </svg>
              </button>

              <button
                type="button"
                className={styles.iconButton}
                onClick={resetConversation}
                disabled={isTyping}
                aria-label="清空对话"
                title="清空对话"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 6h18" />
                  <path d="M8 6V4h8v2" />
                  <path d="M6 6l1 14h10l1-14" />
                </svg>
              </button>

              <button
                type="button"
                className={styles.iconButton}
                onClick={() => setIsOpen(false)}
                aria-label="关闭 AI 助手"
                title="关闭"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
          </div>

          <div className={styles.providerPanel}>
            <label className={styles.providerField}>
              <span>供应商</span>
              <select
                value={provider}
                disabled={isTyping || providerOptions.length === 0}
                onChange={(event) => handleProviderChange(event.target.value as AiProviderId)}
              >
                {providerOptions.length === 0 ? (
                  <option value="">未配置</option>
                ) : (
                  providerOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))
                )}
              </select>
            </label>

            <label className={styles.providerField}>
              <span>模型</span>
              <select
                value={model}
                disabled={isTyping || providerOptions.length === 0}
                onChange={(event) => handleModelChange(event.target.value)}
              >
                {providerOptions.length === 0 ? (
                  <option value="">请先配置 Key</option>
                ) : (
                  activeProvider.models.map((modelName) => (
                    <option key={modelName} value={modelName}>
                      {getModelDisplayName(modelName)}
                    </option>
                  ))
                )}
              </select>
            </label>

            <label className={styles.retrievalSwitch}>
              <input
                type="checkbox"
                checked={semanticRetrievalEnabled}
                disabled={isTyping}
                onChange={(event) => handleSemanticRetrievalChange(event.target.checked)}
              />
              <span className={styles.switchTrack} aria-hidden="true">
                <span className={styles.switchThumb}></span>
              </span>
              <span className={styles.switchCopy}>
                <span>语义检索</span>
                <span>{semanticRetrievalEnabled ? '向量优先，可能调用 Embedding API' : '本地增强检索，不调用 Embedding API'}</span>
              </span>
            </label>
          </div>

          <div className={styles.chatArea}>
            {messages.map((message) => (
              <div
                key={message.id}
                className={`${styles.msg} ${message.sender === 'ai' ? styles.aiMsg : styles.userMsg}`}
              >
                <div className={styles.messageText}>
                  {message.sender === 'ai' ? (
                    <>
                      <MarkdownMessage
                        text={message.text || (isTyping ? '正在读取当前页面上下文...' : '')}
                        onCopied={showCopiedFeedback}
                      />
                      {message.text.trim() && message.sources && (
                        <SourceReferences metadata={message.sources} />
                      )}
                    </>
                  ) : (
                    message.text
                  )}
                </div>

                {message.sender === 'ai' && message.text.trim() && (
                  <div className={styles.messageActions}>
                    <CopyButton
                      text={message.text}
                      label="复制回答"
                      onCopied={showCopiedFeedback}
                    />
                  </div>
                )}
              </div>
            ))}

            {!isTyping && (
              <div className={styles.promptList}>
                {presetQuestions.map((question) => (
                  <button
                    key={question}
                    type="button"
                    onClick={() => handleSend(question)}
                    className={styles.promptItem}
                  >
                    <span>{question}</span>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                    </svg>
                  </button>
                ))}
              </div>
            )}

            {isTyping && (
              <div className={styles.typingIndicator} aria-label="AI 正在生成回答">
                <span className={styles.typingDot}></span>
                <span className={styles.typingDot}></span>
                <span className={styles.typingDot}></span>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {copiedLabel && <div className={styles.copyToast}>{copiedLabel}成功</div>}
          {providerNotice && !streamError && <div className={styles.noticeLine}>{providerNotice}</div>}
          {streamError && <div className={styles.errorLine}>{streamError}</div>}

          <div className={styles.inputArea}>
            <form onSubmit={handleFormSubmit} className={styles.inputForm}>
              <input
                type="text"
                value={inputText}
                onChange={(event) => setInputText(event.target.value)}
                disabled={isTyping}
                placeholder={
                  providerOptions.length === 0
                    ? '请先在服务端配置模型 Key'
                    : isTyping
                      ? 'AI 正在流式生成...'
                      : '提问当前页面内容...'
                }
                className={styles.inputField}
              />

              {isTyping ? (
                <button
                  type="button"
                  className={`${styles.sendBtn} ${styles.stopBtn}`}
                  onClick={handleStop}
                  aria-label="停止生成"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M8 8h8v8H8z" />
                  </svg>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!inputText.trim() || providerOptions.length === 0}
                  className={`${styles.sendBtn} ${inputText.trim() ? styles.sendBtnActive : ''}`}
                  aria-label="发送问题"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5" />
                  </svg>
                </button>
              )}
            </form>
          </div>
        </section>
      )}

      <button
        type="button"
        className={styles.launcher}
        onClick={() => setIsOpen((current) => !current)}
        aria-label={isOpen ? '收起 AI 助手' : '打开 AI 助手'}
      >
        <span className={styles.launcherCore}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3c4.418 0 8 2.91 8 6.5S16.418 16 12 16c-.61 0-1.202-.056-1.77-.162L6 19v-4.67c-1.245-1.18-2-2.873-2-4.83C4 5.91 7.582 3 12 3Z" />
            <path d="M9 9.5h.01M12 9.5h.01M15 9.5h.01" />
          </svg>
        </span>
        <span className={styles.launcherText}>AI</span>
      </button>
    </div>
  );
}

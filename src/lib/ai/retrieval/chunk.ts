import { getAllPostSources, getAllProjectSources } from '@/lib/markdown';
import type { AiPageContext } from '../types';
import type { RetrievalChunk } from './types';

const DEFAULT_CHUNK_SIZE = getPositiveInteger(process.env.AI_RETRIEVAL_CHUNK_SIZE, 900);
const DEFAULT_CHUNK_OVERLAP = getPositiveInteger(process.env.AI_RETRIEVAL_CHUNK_OVERLAP, 120);

function getPositiveInteger(value: string | undefined, fallback: number) {
  const parsedValue = Number(value);

  if (!Number.isFinite(parsedValue) || parsedValue < 0) {
    return fallback;
  }

  return Math.floor(parsedValue);
}

function compactWhitespace(text: string) {
  return text.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
}

function splitMarkdownSections(content: string) {
  const sections: Array<{ heading?: string; content: string }> = [];
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  let currentHeading: string | undefined;
  let currentLines: string[] = [];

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

function splitSectionIntoChunkTexts(content: string, chunkSize = DEFAULT_CHUNK_SIZE, overlap = DEFAULT_CHUNK_OVERLAP) {
  if (content.length <= chunkSize) {
    return [content];
  }

  const chunks: string[] = [];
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

function createChunksForDocument(input: {
  sourceType: RetrievalChunk['sourceType'];
  slug: string;
  title: string;
  path: string;
  tags: string[];
  content: string;
}) {
  return splitMarkdownSections(input.content).flatMap((section, sectionIndex) => {
    return splitSectionIntoChunkTexts(section.content).map<RetrievalChunk>((chunkContent, chunkIndex) => ({
      id: `${input.sourceType}:${input.slug}:${sectionIndex}:${chunkIndex}`,
      sourceType: input.sourceType,
      slug: input.slug,
      title: input.title,
      path: input.path,
      tags: input.tags,
      heading: section.heading,
      content: chunkContent,
    }));
  });
}

export function buildContentChunks(): RetrievalChunk[] {
  const postChunks = getAllPostSources().flatMap((post) =>
    createChunksForDocument({
      sourceType: 'blog',
      slug: post.slug,
      title: post.title,
      path: `/blog/${post.slug}`,
      tags: post.tags,
      content: [
        post.summary ? `摘要：${post.summary}` : '',
        post.content,
      ].filter(Boolean).join('\n\n'),
    })
  );
  const projectChunks = getAllProjectSources().flatMap((project) =>
    createChunksForDocument({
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
    })
  );

  return [...postChunks, ...projectChunks];
}

export function buildContextFallbackChunks(context: AiPageContext): RetrievalChunk[] {
  const sections = context.sections?.length
    ? context.sections
    : [{ title: context.sourceLabel, content: context.content }];

  return sections.flatMap((section, sectionIndex) =>
    splitSectionIntoChunkTexts(compactWhitespace(section.content)).map<RetrievalChunk>((chunkContent, chunkIndex) => ({
      id: `context:${context.kind}:${sectionIndex}:${chunkIndex}`,
      sourceType: 'site',
      slug: context.path.replace(/^\/+/, '') || 'home',
      title: context.title,
      path: context.path,
      tags: context.tags,
      heading: section.title,
      content: chunkContent,
    }))
  );
}

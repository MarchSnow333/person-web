import {
  getAllPostMetas,
  getAllProjectSources,
  getPostSourceBySlug,
  getProjectSourceBySlug,
} from '@/lib/markdown';
import type { AiPageContext } from './types';

const SAFE_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/i;
const INDEX_ITEM_LIMIT = 20;
const SECTION_BODY_LIMIT = 18000;

function isNonEmptyString(value: string | undefined): value is string {
  return Boolean(value);
}

function isSafeSlug(slug: string) {
  return SAFE_SLUG_PATTERN.test(slug);
}

function normalizePathname(pathname: string | undefined) {
  if (!pathname) return '/';

  let decodedPath = '/';

  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    decodedPath = pathname;
  }

  const withoutQuery = decodedPath.split('?')[0]?.split('#')[0] || '/';
  const normalized = withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`;

  return normalized.length > 1 ? normalized.replace(/\/+$/, '') : normalized;
}

function truncateText(text: string, maxLength = SECTION_BODY_LIMIT) {
  const normalizedText = text.trim();

  if (normalizedText.length <= maxLength) {
    return normalizedText;
  }

  return `${normalizedText.slice(0, maxLength)}\n\n[内容已截断，仅保留前 ${maxLength} 个字符。]`;
}

function joinMetadata(metadata: Record<string, string | string[] | undefined>) {
  return Object.entries(metadata)
    .filter(([, value]) => {
      if (Array.isArray(value)) return value.length > 0;
      return Boolean(value);
    })
    .map(([key, value]) => `${key}：${Array.isArray(value) ? value.join(', ') : value}`)
    .join('\n');
}

function buildContextContent(title: string, metadata: Record<string, string | string[] | undefined>, sections: AiPageContext['sections']) {
  return [
    `标题：${title}`,
    joinMetadata(metadata),
    '',
    ...(sections ?? []).map((section) => [
      `## ${section.title}`,
      truncateText(section.content),
    ].join('\n')),
  ].filter(Boolean).join('\n\n');
}

function buildCollectionSummary() {
  const projects = getAllProjectSources();
  const posts = getAllPostMetas();

  return [
    '站点内容概览',
    '',
    '项目列表：',
    ...projects.slice(0, INDEX_ITEM_LIMIT).map((project) => [
      `- ${project.title}`,
      `  路径：/projects/${project.slug}`,
      `  摘要：${project.summary || '无'}`,
      `  标签：${project.tags.join(', ') || '无'}`,
      project.status ? `  状态：${project.status}` : '',
      project.difficulty ? `  难度：${project.difficulty}` : '',
    ].filter(Boolean).join('\n')),
    '',
    '博客列表：',
    ...posts.slice(0, INDEX_ITEM_LIMIT).map((post) => [
      `- ${post.title}`,
      `  路径：/blog/${post.slug}`,
      `  日期：${post.date || '无'}`,
      `  摘要：${post.summary || '无'}`,
      `  标签：${post.tags.join(', ') || '无'}`,
    ].join('\n')),
  ].join('\n');
}

function buildProjectsIndexContext(path: string): AiPageContext {
  const projects = getAllProjectSources();
  const tags = Array.from(new Set(projects.flatMap((project) => project.tags)));
  const statuses = Array.from(new Set(projects.map((project) => project.status).filter(isNonEmptyString)));
  const difficulties = Array.from(new Set(projects.map((project) => project.difficulty).filter(isNonEmptyString)));
  const sections = [
    {
      title: '项目索引',
      content: projects.slice(0, INDEX_ITEM_LIMIT).map((project) => [
        `项目：${project.title}`,
        `路径：/projects/${project.slug}`,
        `摘要：${project.summary || '无'}`,
        `标签：${project.tags.join(', ') || '无'}`,
        project.status ? `状态：${project.status}` : '',
        project.difficulty ? `难度：${project.difficulty}` : '',
        project.githubUrl ? `GitHub：${project.githubUrl}` : '',
        project.demoUrl ? `演示：${project.demoUrl}` : '',
      ].filter(Boolean).join('\n')).join('\n\n'),
    },
  ];
  const metadata = {
    页面类型: '项目列表',
    项目数量: String(projects.length),
    技术标签: tags,
    状态: statuses,
    难度: difficulties,
  };

  return {
    kind: 'projects-index',
    path,
    title: '项目展示',
    summary: '站点内全部项目的索引页，包含项目标题、摘要、标签、难度、状态和入口。',
    tags,
    sourceLabel: '项目索引',
    metadata,
    sections,
    content: buildContextContent('项目展示', metadata, sections),
  };
}

function buildBlogIndexContext(path: string): AiPageContext {
  const posts = getAllPostMetas();
  const tags = Array.from(new Set(posts.flatMap((post) => post.tags)));
  const sections = [
    {
      title: '文章索引',
      content: posts.slice(0, INDEX_ITEM_LIMIT).map((post) => [
        `文章：${post.title}`,
        `路径：/blog/${post.slug}`,
        `日期：${post.date || '无'}`,
        `摘要：${post.summary || '无'}`,
        `标签：${post.tags.join(', ') || '无'}`,
      ].join('\n')).join('\n\n'),
    },
  ];
  const metadata = {
    页面类型: '博客列表',
    文章数量: String(posts.length),
    标签: tags,
  };

  return {
    kind: 'blog-index',
    path,
    title: '技术博客',
    summary: '站点内全部博客文章的索引页，包含文章标题、摘要、日期和标签。',
    tags,
    sourceLabel: '博客索引',
    metadata,
    sections,
    content: buildContextContent('技术博客', metadata, sections),
  };
}

export function getAiPageContext(pathname: string | undefined): AiPageContext {
  const path = normalizePathname(pathname);

  if (path === '/') {
    const sections = [
      {
        title: '站点内容概览',
        content: buildCollectionSummary(),
      },
    ];
    const metadata = {
      页面类型: '首页',
      能力: ['项目展示', '技术博客', '页面级 AI 问答'],
    };

    return {
      kind: 'home',
      path,
      title: 'TechPortal 首页',
      summary: '个人技术门户首页，展示精选项目、最新博客和站点 AI 问答能力。',
      tags: ['首页', '项目展示', '技术博客', 'AI'],
      sourceLabel: '站点首页与内容索引',
      metadata,
      sections,
      content: buildContextContent('TechPortal 首页', metadata, sections),
    };
  }

  if (path === '/projects') {
    return buildProjectsIndexContext(path);
  }

  if (path.startsWith('/projects/')) {
    const slug = path.replace('/projects/', '');

    if (!isSafeSlug(slug)) {
      throw new Error('项目路径无效。');
    }

    const project = getProjectSourceBySlug(slug);
    const metadata = {
      页面类型: '项目详情',
      项目标题: project.title,
      项目摘要: project.summary || '无',
      项目标签: project.tags,
      项目状态: project.status || '无',
      项目难度: project.difficulty || '无',
      GitHub: project.githubUrl || '无',
      在线演示: project.demoUrl || '无',
    };
    const sections = [
      {
        title: '项目元信息',
        content: joinMetadata(metadata),
      },
      {
        title: '项目 Markdown 正文',
        content: project.content,
      },
    ];

    return {
      kind: 'project',
      path,
      title: project.title,
      summary: project.summary,
      tags: project.tags,
      sourceLabel: `项目 Markdown：${project.slug}.md`,
      metadata,
      sections,
      content: buildContextContent(project.title, metadata, sections),
    };
  }

  if (path === '/blog') {
    return buildBlogIndexContext(path);
  }

  if (path.startsWith('/blog/')) {
    const slug = path.replace('/blog/', '');

    if (!isSafeSlug(slug)) {
      throw new Error('博客路径无效。');
    }

    const post = getPostSourceBySlug(slug);
    const metadata = {
      页面类型: '博客详情',
      文章标题: post.title,
      发布日期: post.date || '无',
      文章摘要: post.summary || '无',
      文章标签: post.tags,
    };
    const sections = [
      {
        title: '文章元信息',
        content: joinMetadata(metadata),
      },
      {
        title: '文章 Markdown 正文',
        content: post.content,
      },
    ];

    return {
      kind: 'blog-post',
      path,
      title: post.title,
      summary: post.summary,
      tags: post.tags,
      sourceLabel: `博客 Markdown：${post.slug}.md`,
      metadata,
      sections,
      content: buildContextContent(post.title, metadata, sections),
    };
  }

  const fallbackSections = [
    {
      title: '站点内容索引',
      content: buildCollectionSummary(),
    },
  ];
  const fallbackMetadata = {
    页面类型: '站点兜底',
  };

  return {
    kind: 'site',
    path,
    title: 'TechPortal',
    summary: '无法识别为具体内容页时，使用站点级内容索引作为上下文。',
    tags: ['站点索引'],
    sourceLabel: '站点级兜底上下文',
    metadata: fallbackMetadata,
    sections: fallbackSections,
    content: buildContextContent('TechPortal', fallbackMetadata, fallbackSections),
  };
}

import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { marked } from 'marked';

// 定义博客文章的 TypeScript 类型
export interface PostMeta {
  slug: string;
  title: string;
  date: string;
  summary: string;
  tags: string[];
  coverImage?: string;
}

export interface Post extends PostMeta {
  contentHtml: string;
}

export interface PostSource extends PostMeta {
  content: string;
}

// 定义项目的 TypeScript 类型
export interface Project {
  slug: string;
  title: string;
  summary: string;
  tags: string[];
  difficulty?: string;
  status?: string;
  githubUrl?: string;
  demoUrl?: string;
  coverImage?: string;
  contentHtml: string;
}

export interface ProjectSource extends Omit<Project, 'contentHtml'> {
  content: string;
}

export type ProjectMeta = Omit<Project, 'contentHtml'>;

const postsDirectory = path.join(process.cwd(), 'content/posts');
const projectsDirectory = path.join(process.cwd(), 'content/projects');

// 确保目录存在
function ensureDirectoryExists(directoryPath: string) {
  if (!fs.existsSync(directoryPath)) {
    fs.mkdirSync(directoryPath, { recursive: true });
  }
}

// --- 博客文章数据获取方法 ---

export function getPostSlugs(): string[] {
  ensureDirectoryExists(postsDirectory);
  return fs.readdirSync(postsDirectory).filter(file => file.endsWith('.md'));
}

export function getPostMetaBySlug(slug: string): PostMeta {
  const realSlug = slug.replace(/\.md$/, '');
  const fullPath = path.join(postsDirectory, `${realSlug}.md`);
  const fileContents = fs.readFileSync(fullPath, 'utf8');
  const { data } = matter(fileContents);

  return {
    slug: realSlug,
    title: data.title || '无标题',
    date: data.date || '',
    summary: data.summary || '',
    tags: data.tags || [],
    coverImage: data.coverImage || null,
  };
}

export async function getPostBySlug(slug: string): Promise<Post> {
  const realSlug = slug.replace(/\.md$/, '');
  const fullPath = path.join(postsDirectory, `${realSlug}.md`);
  const fileContents = fs.readFileSync(fullPath, 'utf8');
  const { data, content } = matter(fileContents);
  
  // 使用 marked 将 markdown 渲染为 HTML
  const contentHtml = await marked.parse(content);

  return {
    slug: realSlug,
    title: data.title || '无标题',
    date: data.date || '',
    summary: data.summary || '',
    tags: data.tags || [],
    coverImage: data.coverImage || null,
    contentHtml,
  };
}

export function getPostSourceBySlug(slug: string): PostSource {
  const realSlug = slug.replace(/\.md$/, '');
  const fullPath = path.join(postsDirectory, `${realSlug}.md`);
  const fileContents = fs.readFileSync(fullPath, 'utf8');
  const { data, content } = matter(fileContents);

  return {
    slug: realSlug,
    title: data.title || '无标题',
    date: data.date || '',
    summary: data.summary || '',
    tags: data.tags || [],
    coverImage: data.coverImage || null,
    content,
  };
}

export async function getAllPosts(): Promise<Post[]> {
  const slugs = getPostSlugs();
  const postsPromises = slugs.map(slug => getPostBySlug(slug));
  const posts = await Promise.all(postsPromises);
  
  // 按日期降序排列
  return posts.sort((post1, post2) => (post1.date > post2.date ? -1 : 1));
}

export function getAllPostMetas(): PostMeta[] {
  const slugs = getPostSlugs();
  const posts = slugs.map(slug => getPostMetaBySlug(slug));

  return posts.sort((post1, post2) => (post1.date > post2.date ? -1 : 1));
}

export function getAllPostSources(): PostSource[] {
  const slugs = getPostSlugs();
  const posts = slugs.map(slug => getPostSourceBySlug(slug));

  return posts.sort((post1, post2) => (post1.date > post2.date ? -1 : 1));
}

// --- 项目数据获取方法 ---

export function getProjectSlugs(): string[] {
  ensureDirectoryExists(projectsDirectory);
  return fs.readdirSync(projectsDirectory).filter(file => file.endsWith('.md'));
}

export function getProjectSourceBySlug(slug: string): ProjectSource {
  const realSlug = slug.replace(/\.md$/, '');
  const fullPath = path.join(projectsDirectory, `${realSlug}.md`);
  const fileContents = fs.readFileSync(fullPath, 'utf8');
  const { data, content } = matter(fileContents);

  return {
    slug: realSlug,
    title: data.title || '无标题',
    summary: data.summary || '',
    tags: data.tags || [],
    difficulty: data.difficulty || '',
    status: data.status || '',
    githubUrl: data.githubUrl || '',
    demoUrl: data.demoUrl || '',
    coverImage: data.coverImage || null,
    content,
  };
}

export function getAllProjectSources(): ProjectSource[] {
  const slugs = getProjectSlugs();

  return slugs.map(slug => getProjectSourceBySlug(slug));
}

export function getAllProjectMetas(): ProjectMeta[] {
  return getAllProjectSources().map((project) => ({
    slug: project.slug,
    title: project.title,
    summary: project.summary,
    tags: project.tags,
    difficulty: project.difficulty,
    status: project.status,
    githubUrl: project.githubUrl,
    demoUrl: project.demoUrl,
    coverImage: project.coverImage,
  }));
}

export async function getProjectBySlug(slug: string): Promise<Project> {
  const realSlug = slug.replace(/\.md$/, '');
  const fullPath = path.join(projectsDirectory, `${realSlug}.md`);
  const fileContents = fs.readFileSync(fullPath, 'utf8');
  const { data, content } = matter(fileContents);
  
  const contentHtml = await marked.parse(content);

  return {
    slug: realSlug,
    title: data.title || '无标题',
    summary: data.summary || '',
    tags: data.tags || [],
    difficulty: data.difficulty || '',
    status: data.status || '',
    githubUrl: data.githubUrl || '',
    demoUrl: data.demoUrl || '',
    coverImage: data.coverImage || null,
    contentHtml,
  };
}

export async function getAllProjects(): Promise<Project[]> {
  const slugs = getProjectSlugs();
  const projectsPromises = slugs.map(slug => getProjectBySlug(slug));
  const projects = await Promise.all(projectsPromises);
  
  return projects;
}

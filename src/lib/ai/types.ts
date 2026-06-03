export type AiProviderId =
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'openrouter'
  | 'deepseek'
  | 'volcengine'
  | 'dashscope'
  | 'moonshot'
  | 'zhipu'
  | 'baidu'
  | 'xai'
  | 'groq'
  | 'mistral'
  | 'together'
  | 'siliconflow';

export type AiProviderOption = {
  id: AiProviderId;
  label: string;
  models: string[];
};

export type AiContextKind =
  | 'home'
  | 'projects-index'
  | 'project'
  | 'blog-index'
  | 'blog-post'
  | 'site';

export type AiPageContext = {
  kind: AiContextKind;
  path: string;
  title: string;
  summary: string;
  tags: string[];
  content: string;
  sourceLabel: string;
  metadata?: Record<string, string | string[]>;
  sections?: Array<{
    title: string;
    content: string;
  }>;
};

export type AiRetrievedContext = {
  mode: 'local' | 'vector';
  chunks: Array<{
    id: string;
    sourceType: 'blog' | 'project' | 'site';
    title: string;
    path: string;
    tags: string[];
    heading?: string;
    content: string;
    score: number;
  }>;
};

export type AiSourceReference = {
  title: string;
  path: string;
  sourceType: 'blog' | 'project' | 'site';
  headings: string[];
  tags: string[];
  score: number;
  chunkCount: number;
  matchReasons: string[];
  excerpt: string;
};

export type AiSourceMetadata = {
  mode: 'local' | 'vector';
  hitCount: number;
  sourceCount: number;
  topScore: number;
  sources: AiSourceReference[];
};

export type ProjectContext = {
  title: string;
  summary: string;
  tags: string[];
  content: string;
};

export type GenerateAnswerInput = {
  provider: AiProviderId;
  model: string;
  question: string;
  context: AiPageContext;
  retrieval?: AiRetrievedContext;
};

export type GenerateAnswerResult = {
  answer: string;
  model: string;
  provider: AiProviderId;
};

export type GenerateAnswerStreamResult = {
  stream: ReadableStream<Uint8Array>;
  model: string;
  provider: AiProviderId;
};

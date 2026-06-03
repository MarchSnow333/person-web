import type { AiPageContext } from '../types';

export type RetrievalSourceType = 'blog' | 'project' | 'site';
export type RetrievalMode = 'local' | 'vector';

export type RetrievalChunk = {
  id: string;
  sourceType: RetrievalSourceType;
  slug: string;
  title: string;
  path: string;
  tags: string[];
  heading?: string;
  content: string;
};

export type RetrievedChunk = RetrievalChunk & {
  score: number;
  matchReason: string[];
};

export type RetrievalResult = {
  mode: RetrievalMode;
  chunks: RetrievedChunk[];
  hitCount: number;
  topScore: number;
  sourceCount: number;
  contextLength: number;
};

export type RetrievalInput = {
  question: string;
  pathname: string;
  context: AiPageContext;
  topK?: number;
  semanticEnabled?: boolean;
};

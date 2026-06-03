'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { PostMeta } from '@/lib/markdown';
import styles from '../page.module.css';

type BlogExplorerProps = {
  posts: PostMeta[];
  tags: string[];
};

type UrlUpdates = {
  q?: string | null;
  tag?: string | null;
};

function readUrlFilters() {
  if (typeof window === 'undefined') {
    return { query: '', tag: '' };
  }

  const params = new URLSearchParams(window.location.search);
  return {
    query: params.get('q') ?? '',
    tag: params.get('tag') ?? '',
  };
}

function writeUrlFilters(updates: UrlUpdates, mode: 'push' | 'replace' = 'push') {
  const params = new URLSearchParams(window.location.search);

  Object.entries(updates).forEach(([key, value]) => {
    const nextValue = value?.trim();

    if (nextValue) {
      params.set(key, nextValue);
    } else {
      params.delete(key);
    }
  });

  const queryString = params.toString();
  const nextUrl = queryString ? `/blog?${queryString}` : '/blog';
  const currentUrl = `${window.location.pathname}${window.location.search}`;

  if (nextUrl === currentUrl) {
    return;
  }

  if (mode === 'replace') {
    window.history.replaceState(null, '', nextUrl);
    return;
  }

  window.history.pushState(null, '', nextUrl);
}

function renderHighlightedTitle(title: string, query: string) {
  const normalizedQuery = query.trim();

  if (!normalizedQuery) {
    return title;
  }

  const matchIndex = title.toLowerCase().indexOf(normalizedQuery.toLowerCase());

  if (matchIndex === -1) {
    return title;
  }

  const before = title.slice(0, matchIndex);
  const matched = title.slice(matchIndex, matchIndex + normalizedQuery.length);
  const after = title.slice(matchIndex + normalizedQuery.length);

  return (
    <>
      {before}
      <mark className={styles.blogTitleHighlight}>{matched}</mark>
      {after}
    </>
  );
}

export default function BlogExplorer({ posts, tags }: BlogExplorerProps) {
  const [titleQuery, setTitleQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState('');

  useEffect(() => {
    const syncFromUrl = () => {
      const filters = readUrlFilters();
      setTitleQuery(filters.query);
      setSelectedTag(filters.tag);
    };

    syncFromUrl();
    window.addEventListener('popstate', syncFromUrl);

    return () => {
      window.removeEventListener('popstate', syncFromUrl);
    };
  }, []);

  const filteredPosts = useMemo(() => {
    const normalizedQuery = titleQuery.trim().toLowerCase();

    return posts.filter((post) => {
      const matchesTitle =
        !normalizedQuery || post.title.toLowerCase().includes(normalizedQuery);
      const matchesTag = !selectedTag || post.tags.includes(selectedTag);

      return matchesTitle && matchesTag;
    });
  }, [posts, selectedTag, titleQuery]);

  const hasActiveFilters = titleQuery.trim().length > 0 || selectedTag.length > 0;
  const emptyStateText = [
    titleQuery.trim() ? `标题包含“${titleQuery.trim()}”` : '',
    selectedTag ? `标签为“${selectedTag}”` : '',
  ].filter(Boolean).join('，');

  function handleSearchChange(value: string) {
    setTitleQuery(value);
    writeUrlFilters({ q: value }, 'replace');
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const normalizedQuery = titleQuery.trim();
    setTitleQuery(normalizedQuery);
    writeUrlFilters({ q: normalizedQuery }, 'push');
  }

  function handleTagSelect(tag: string) {
    const nextTag = selectedTag === tag ? '' : tag;

    setSelectedTag(nextTag);
    writeUrlFilters({ tag: nextTag }, 'push');
  }

  function clearFilters() {
    setTitleQuery('');
    setSelectedTag('');
    writeUrlFilters({ q: null, tag: null }, 'push');
  }

  return (
    <>
      <section className={`${styles.blogFilters} glass-card`} aria-label="博客筛选">
        <div className={styles.blogFiltersTop}>
          <form className={styles.blogSearchForm} onSubmit={handleSearchSubmit}>
            <label className={styles.blogSearchLabel} htmlFor="blog-title-search">
              搜索标题
            </label>
            <div className={styles.blogSearchControl}>
              <input
                id="blog-title-search"
                className={styles.blogSearchInput}
                name="q"
                type="search"
                value={titleQuery}
                onChange={(event) => handleSearchChange(event.target.value)}
                placeholder="输入文章标题"
                autoComplete="off"
              />
              <button className={styles.blogSearchButton} type="submit">
                搜索
              </button>
            </div>
          </form>

          <div className={styles.blogResultCount} aria-live="polite">
            {filteredPosts.length}
            <span>/ {posts.length} 篇</span>
          </div>
        </div>

        {tags.length > 0 && (
          <div className={styles.blogTagPanel}>
            <button
              className={`${styles.blogFilterTag} ${!selectedTag ? styles.blogFilterTagActive : ''}`}
              type="button"
              aria-pressed={!selectedTag}
              onClick={() => {
                setSelectedTag('');
                writeUrlFilters({ tag: null }, 'push');
              }}
            >
              全部
            </button>
            {tags.map((tag) => (
              <button
                key={tag}
                className={`${styles.blogFilterTag} ${selectedTag === tag ? styles.blogFilterTagActive : ''}`}
                type="button"
                aria-pressed={selectedTag === tag}
                onClick={() => handleTagSelect(tag)}
              >
                {tag}
              </button>
            ))}
          </div>
        )}

        {hasActiveFilters && (
          <button className={styles.blogClearFilters} type="button" onClick={clearFilters}>
            清空筛选
          </button>
        )}
      </section>

      {filteredPosts.length === 0 ? (
        <div className={styles.blogEmptyState}>
          <p>
            没有找到匹配的文章
            {emptyStateText ? `：${emptyStateText}` : '。'}
          </p>
          <button type="button" onClick={clearFilters}>
            查看全部文章
          </button>
        </div>
      ) : (
        <div className={styles.blogsGrid}>
          {filteredPosts.map((post, index) => (
            <article
              key={post.slug}
              className={`${styles.blogCard} glass-card`}
              style={{ '--index': index } as React.CSSProperties}
            >
              <span className={styles.blogDate}>{post.date}</span>
              <Link href={`/blog/${post.slug}`}>
                <h3 className={styles.blogTitle}>{renderHighlightedTitle(post.title, titleQuery)}</h3>
              </Link>
              <p className={styles.blogSummary}>{post.summary}</p>

              <div className={styles.blogFooter}>
                <div className={styles.tagsGroup} style={{ marginBottom: 0 }}>
                  {post.tags.map((tag) => (
                    <button
                      key={tag}
                      className={`${styles.tag} ${styles.blogCardTag}`}
                      type="button"
                      onClick={() => handleTagSelect(tag)}
                    >
                      {tag}
                    </button>
                  ))}
                </div>

                <Link href={`/blog/${post.slug}`} className={styles.readMoreBtn}>
                  阅读全文
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" style={{ width: '14px', height: '14px' }}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 8.25 21 12m0 0-3.75 3.75M21 12H3" />
                  </svg>
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}

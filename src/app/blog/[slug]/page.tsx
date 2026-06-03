import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPostBySlug, getPostSlugs } from '@/lib/markdown';
import styles from './page.module.css';

interface BlogPostPageProps {
  params: Promise<{
    slug: string;
  }>;
}

export const revalidate = 3600;

export async function generateStaticParams() {
  const slugs = getPostSlugs();
  return slugs.map((slug) => ({
    slug: slug.replace(/\.md$/, ''),
  }));
}

export default async function BlogPostDetailPage({ params }: BlogPostPageProps) {
  const { slug } = await params;
  let post;
  
  try {
    post = await getPostBySlug(slug);
  } catch {
    notFound();
  }

  return (
    <div className="container animate-fade-in" style={{ padding: '60px 24px' }}>
      <div className={styles.layout}>
        <article className={styles.articleContainer}>
          <div className={styles.breadcrumb}>
            <Link href="/">首页</Link> / <Link href="/blog">技术博客</Link> / {post.title}
          </div>

          <header className={styles.header}>
            <span className={styles.date}>{post.date}</span>
            <h1 className={styles.title}>{post.title}</h1>
            
            <div className={styles.tagsRow}>
              {post.tags.map(tag => (
                <span key={tag} className="tag" style={{ fontSize: '0.8rem', backgroundColor: 'var(--bg-tertiary)', padding: '4px 10px', borderRadius: '4px', border: '1px solid var(--border-subtle)' }}>
                  {tag}
                </span>
              ))}
            </div>
          </header>

          {/* Markdown HTML 渲染 */}
          <div className="prose" dangerouslySetInnerHTML={{ __html: post.contentHtml }} />
          
          <div className={styles.backFooter}>
            <Link href="/blog" className={styles.backBtn}>
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" style={{ width: '16px', height: '16px' }}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" />
              </svg>
              返回文章列表
            </Link>
          </div>
        </article>
      </div>
    </div>
  );
}

import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProjectBySlug, getProjectSlugs } from '@/lib/markdown';
import styles from './page.module.css';

interface ProjectPageProps {
  params: Promise<{
    slug: string;
  }>;
}

export const revalidate = 3600;

export async function generateStaticParams() {
  const slugs = getProjectSlugs();
  return slugs.map((slug) => ({
    slug: slug.replace(/\.md$/, ''),
  }));
}

export default async function ProjectDetailPage({ params }: ProjectPageProps) {
  const { slug } = await params;
  let project;
  
  try {
    project = await getProjectBySlug(slug);
  } catch {
    notFound();
  }

  return (
    <div className="container animate-fade-in">
      <div className={styles.layout}>
        <article className={styles.docContainer}>
          <div className={styles.breadcrumb}>
            <Link href="/">首页</Link> / <Link href="/projects">项目展示</Link> / {project.title}
          </div>

          <div className={styles.projectHeader}>
            <h1>{project.title}</h1>
            
            <div className={styles.metaRow}>
              {project.difficulty && (
                <span className={styles.difficultyTag}>难度: {project.difficulty}</span>
              )}
              {project.status && (
                <span className={styles.statusTag}>状态: {project.status}</span>
              )}
              <div style={{ display: 'flex', gap: '8px' }}>
                {project.tags.map(tag => (
                  <span key={tag} className="tag" style={{ fontSize: '0.8rem', backgroundColor: 'var(--bg-tertiary)', padding: '4px 10px', borderRadius: '4px', border: '1px solid var(--border-subtle)' }}>
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            <div className={styles.linksRow}>
              {project.githubUrl && (
                <a href={project.githubUrl} target="_blank" rel="noopener noreferrer" className={`${styles.actionBtn} ${styles.primaryAction}`}>
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 16 16">
                    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.012 8.012 0 0 0 16 8c0-4.42-3.58-8-8-8z"/>
                  </svg>
                  GitHub 源码
                </a>
              )}
              {project.demoUrl && (
                <a href={project.demoUrl} target="_blank" rel="noopener noreferrer" className={styles.actionBtn}>
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" style={{ width: '16px', height: '16px' }}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                  </svg>
                  在线演示
                </a>
              )}
            </div>
          </div>

          {/* Markdown HTML 渲染区域 */}
          <div className="prose" dangerouslySetInnerHTML={{ __html: project.contentHtml }} />
        </article>
      </div>
    </div>
  );
}

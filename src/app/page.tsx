import React from 'react';
import Link from 'next/link';
import { getAllProjects, getAllPosts } from '@/lib/markdown';
import styles from './page.module.css';

export const revalidate = 3600; // 开启增量静态再生 (ISR)，每一小时刷新一次内容

export default async function Home() {
  const allProjects = await getAllProjects();
  const allPosts = await getAllPosts();

  // 获取前3个项目和博客进行首页预览
  const featuredProjects = allProjects.slice(0, 3);
  const latestPosts = allPosts.slice(0, 3);

  return (
    <div className={`${styles.homeShell} animate-fade-in`}>
      {/* 1. Hero 欢迎模块 */}
      <section className={styles.hero}>
        <h1 className={styles.heroTitle}>
          探索创意实现，<br />
          以智能 AI 赋能知识构建
        </h1>
        <p className={styles.heroSubtitle}>
          我是开发者，在这里我分享我的技术沉淀与开源项目。
          本门户集成了零数据库开销的 Git 写作流，并提供多供应商页面级 RAG 文档问答。
        </p>
        <div className={styles.ctaGroup}>
          <Link href="/projects" className={styles.primaryBtn}>
            探索开源项目
          </Link>
          <Link href="/blog" className={styles.secondaryBtn}>
            阅读技术博客
          </Link>
        </div>
      </section>

      {/* 2. 精选项目模块 */}
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>精选开源项目</h2>
          <Link href="/projects" className={styles.seeAllLink}>
            查看全部项目
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" style={{ width: '16px', height: '16px' }}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
            </svg>
          </Link>
        </div>

        <div className={styles.sectionBody}>
          <div className={styles.projectsGrid}>
            {featuredProjects.map((project, index) => (
              <div key={project.slug} className={`${styles.projectCard} glass-card`} style={{ '--index': index } as React.CSSProperties}>
                {project.difficulty && (
                  <span className={styles.projectDifficulty}>{project.difficulty}</span>
                )}
                <h3 className={styles.projectTitle}>{project.title}</h3>
                <p className={styles.projectSummary}>{project.summary}</p>
                
                <div className={styles.tagsGroup}>
                  {project.tags.slice(0, 3).map((tag) => (
                    <span key={tag} className={styles.tag}>
                      {tag}
                    </span>
                  ))}
                </div>

                <div className={styles.projectFooter}>
                  <Link href={`/projects/${project.slug}`} className={styles.readDocLink}>
                    查看文档与问答
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" style={{ width: '14px', height: '14px' }}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 8.25 21 12m0 0-3.75 3.75M21 12H3" />
                    </svg>
                  </Link>

                  <div style={{ display: 'flex', gap: '12px' }}>
                    {project.githubUrl && (
                      <a href={project.githubUrl} target="_blank" rel="noopener noreferrer" className={styles.iconLink} title="GitHub 仓库">
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" style={{ width: '20px', height: '20px' }}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 6.75 22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3-4.5 16.5" />
                        </svg>
                      </a>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. 最新博客模块 */}
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>最新技术博客</h2>
          <Link href="/blog" className={styles.seeAllLink}>
            阅读更多文章
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" style={{ width: '16px', height: '16px' }}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
            </svg>
          </Link>
        </div>

        <div className={styles.sectionBody}>
          <div className={styles.blogsGrid}>
            {latestPosts.map((post, index) => (
              <div key={post.slug} className={`${styles.blogCard} glass-card`} style={{ '--index': index } as React.CSSProperties}>
                <span className={styles.blogDate}>{post.date}</span>
                <Link href={`/blog/${post.slug}`}>
                  <h3 className={styles.blogTitle}>{post.title}</h3>
                </Link>
                <p className={styles.blogSummary}>{post.summary}</p>
                
                <div className={styles.blogFooter}>
                  <div className={styles.tagsGroup} style={{ marginBottom: 0 }}>
                    {post.tags.slice(0, 2).map((tag) => (
                      <span key={tag} className={styles.tag}>
                        {tag}
                      </span>
                    ))}
                  </div>
                  
                  <Link href={`/blog/${post.slug}`} className={styles.readMoreBtn}>
                    阅读全文
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" style={{ width: '14px', height: '14px' }}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 8.25 21 12m0 0-3.75 3.75M21 12H3" />
                    </svg>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. AI 智能特性提示板 */}
      <section className={`${styles.section} ${styles.aiIntroBox} glass-card`}>
        <div className={styles.aiIntroContent}>
          <span className={styles.aiBadge}>AI FEATURES</span>
          <h2 className={styles.aiIntroTitle} style={{ background: 'linear-gradient(135deg, var(--text-primary) 50%, var(--accent-purple) 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
            页面级知识库 RAG 问答
          </h2>
          <p className={styles.aiIntroDesc}>
            全站悬浮 AI 助理会根据当前路由自动读取首页、项目、博客或列表页上下文，
            并可在已配置的模型供应商之间切换，支持流式输出和来源引用展示。
          </p>
        </div>
        <div className={styles.aiInteractiveDemo}>
          <div className={styles.aiIndicatorDot}></div>
          <div className={styles.aiIndicatorText}>Multi-provider AI Agent</div>
          <div className={styles.aiIndicatorSubtext}>路由感知问答已接入</div>
        </div>
      </section>
    </div>
  );
}

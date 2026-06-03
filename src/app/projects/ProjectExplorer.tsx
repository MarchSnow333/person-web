'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { ProjectMeta } from '@/lib/markdown';
import styles from '../page.module.css';

type ProjectExplorerProps = {
  projects: ProjectMeta[];
  tags: string[];
  difficulties: string[];
  statuses: string[];
};

function toggleFilter(currentValue: string, nextValue: string) {
  return currentValue === nextValue ? '' : nextValue;
}

export default function ProjectExplorer({
  projects,
  tags,
  difficulties,
  statuses,
}: ProjectExplorerProps) {
  const [selectedTag, setSelectedTag] = useState('');
  const [selectedDifficulty, setSelectedDifficulty] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');

  const filteredProjects = useMemo(() => {
    return projects.filter((project) => {
      const matchesTag = !selectedTag || project.tags.includes(selectedTag);
      const matchesDifficulty = !selectedDifficulty || project.difficulty === selectedDifficulty;
      const matchesStatus = !selectedStatus || project.status === selectedStatus;

      return matchesTag && matchesDifficulty && matchesStatus;
    });
  }, [projects, selectedDifficulty, selectedStatus, selectedTag]);

  const hasActiveFilters = Boolean(selectedTag || selectedDifficulty || selectedStatus);
  const emptyStateText = [
    selectedTag ? `技术栈“${selectedTag}”` : '',
    selectedDifficulty ? `难度“${selectedDifficulty}”` : '',
    selectedStatus ? `状态“${selectedStatus}”` : '',
  ].filter(Boolean).join('，');

  function clearFilters() {
    setSelectedTag('');
    setSelectedDifficulty('');
    setSelectedStatus('');
  }

  return (
    <>
      <section className={`${styles.projectFilters} glass-card`} aria-label="项目筛选">
        <div className={styles.projectFiltersHeader}>
          <div>
            <span className={styles.projectFiltersLabel}>筛选项目</span>
            <p>按技术栈、难度和状态快速定位项目。</p>
          </div>

          <div className={styles.blogResultCount} aria-live="polite">
            {filteredProjects.length}
            <span>/ {projects.length} 个</span>
          </div>
        </div>

        {tags.length > 0 && (
          <div className={styles.projectFilterGroup}>
            <span>技术栈</span>
            <div className={styles.blogTagPanel}>
              <button
                className={`${styles.blogFilterTag} ${!selectedTag ? styles.blogFilterTagActive : ''}`}
                type="button"
                aria-pressed={!selectedTag}
                onClick={() => setSelectedTag('')}
              >
                全部
              </button>
              {tags.map((tag) => (
                <button
                  key={tag}
                  className={`${styles.blogFilterTag} ${selectedTag === tag ? styles.blogFilterTagActive : ''}`}
                  type="button"
                  aria-pressed={selectedTag === tag}
                  onClick={() => setSelectedTag((currentTag) => toggleFilter(currentTag, tag))}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>
        )}

        {difficulties.length > 0 && (
          <div className={styles.projectFilterGroup}>
            <span>难度</span>
            <div className={styles.blogTagPanel}>
              {difficulties.map((difficulty) => (
                <button
                  key={difficulty}
                  className={`${styles.blogFilterTag} ${selectedDifficulty === difficulty ? styles.blogFilterTagActive : ''}`}
                  type="button"
                  aria-pressed={selectedDifficulty === difficulty}
                  onClick={() => setSelectedDifficulty((currentDifficulty) => toggleFilter(currentDifficulty, difficulty))}
                >
                  {difficulty}
                </button>
              ))}
            </div>
          </div>
        )}

        {statuses.length > 0 && (
          <div className={styles.projectFilterGroup}>
            <span>状态</span>
            <div className={styles.blogTagPanel}>
              {statuses.map((status) => (
                <button
                  key={status}
                  className={`${styles.blogFilterTag} ${selectedStatus === status ? styles.blogFilterTagActive : ''}`}
                  type="button"
                  aria-pressed={selectedStatus === status}
                  onClick={() => setSelectedStatus((currentStatus) => toggleFilter(currentStatus, status))}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>
        )}

        {hasActiveFilters && (
          <button className={styles.blogClearFilters} type="button" onClick={clearFilters}>
            清空筛选
          </button>
        )}
      </section>

      {filteredProjects.length === 0 ? (
        <div className={styles.blogEmptyState}>
          <p>
            没有找到匹配的项目
            {emptyStateText ? `：${emptyStateText}` : '。'}
          </p>
          <button type="button" onClick={clearFilters}>
            查看全部项目
          </button>
        </div>
      ) : (
        <div className={styles.projectsGrid}>
          {filteredProjects.map((project, index) => (
            <div key={project.slug} className={`${styles.projectCard} glass-card`} style={{ '--index': index } as React.CSSProperties}>
              {project.difficulty && (
                <span className={styles.projectDifficulty}>{project.difficulty}</span>
              )}
              <h3 className={styles.projectTitle}>{project.title}</h3>
              <p className={styles.projectSummary}>{project.summary}</p>

              <div className={styles.tagsGroup}>
                {project.tags.map((tag) => (
                  <button
                    key={tag}
                    className={`${styles.tag} ${styles.blogCardTag}`}
                    type="button"
                    onClick={() => setSelectedTag(tag)}
                  >
                    {tag}
                  </button>
                ))}
              </div>

              <div className={styles.projectFooter}>
                <Link href={`/projects/${project.slug}`} className={styles.readDocLink}>
                  查看文档与智能问答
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
      )}
    </>
  );
}

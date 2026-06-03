import ProjectExplorer from './ProjectExplorer';
import { getAllProjectMetas } from '@/lib/markdown';

export const revalidate = 3600;

function isNonEmptyString(value: string | undefined): value is string {
  return Boolean(value);
}

export default async function ProjectsPage() {
  const projects = getAllProjectMetas();
  const tags = Array.from(new Set(projects.flatMap((project) => project.tags))).sort((tagA, tagB) =>
    tagA.localeCompare(tagB, 'zh-Hans')
  );
  const difficulties = Array.from(new Set(projects.map((project) => project.difficulty).filter(isNonEmptyString))).sort((difficultyA, difficultyB) =>
    difficultyA.localeCompare(difficultyB, 'zh-Hans')
  );
  const statuses = Array.from(new Set(projects.map((project) => project.status).filter(isNonEmptyString))).sort((statusA, statusB) =>
    statusA.localeCompare(statusB, 'zh-Hans')
  );

  return (
    <div className="container animate-fade-in" style={{ padding: '60px 24px' }}>
      <div style={{ marginBottom: '60px', maxWidth: '600px' }}>
        <span style={{ fontSize: '0.9rem', color: 'var(--accent-cyan)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          Portfolio
        </span>
        <h1 style={{ marginTop: '12px', marginBottom: '20px' }}>开源项目与实验作品</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '1.1rem', lineHeight: '1.6' }}>
          在这里，你可以浏览我所开发的项目、实验性工具和技术沉淀。每个项目都附有详尽的架构和接口文档。
        </p>
      </div>

      {projects.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '80px 0', border: '1px dashed var(--border-subtle)', borderRadius: 'var(--border-radius-md)' }}>
          <p style={{ color: 'var(--text-tertiary)' }}>暂无项目发布，敬请期待！</p>
        </div>
      ) : (
        <ProjectExplorer
          projects={projects}
          tags={tags}
          difficulties={difficulties}
          statuses={statuses}
        />
      )}
    </div>
  );
}

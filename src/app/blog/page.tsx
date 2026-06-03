import BlogExplorer from './BlogExplorer';
import { getAllPostMetas } from '@/lib/markdown';

export const revalidate = 3600;

export default function BlogPage() {
  const posts = getAllPostMetas();
  const tags = Array.from(new Set(posts.flatMap((post) => post.tags))).sort((tagA, tagB) =>
    tagA.localeCompare(tagB, 'zh-Hans')
  );

  return (
    <div className="container animate-fade-in" style={{ padding: '60px 24px' }}>
      <div style={{ marginBottom: '60px', maxWidth: '600px' }}>
        <span style={{ fontSize: '0.9rem', color: 'var(--accent-purple)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          Articles
        </span>
        <h1 style={{ marginTop: '12px', marginBottom: '20px' }}>技术深度博客</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '1.1rem', lineHeight: '1.6' }}>
          记录我在日常开发中的所思所想、最佳实践和深度技术解析。文章全部由 Git 提交，静态生成分发，0 服务器负载。
        </p>
      </div>

      {posts.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '80px 0', border: '1px dashed var(--border-subtle)', borderRadius: 'var(--border-radius-md)' }}>
          <p style={{ color: 'var(--text-tertiary)' }}>暂无博客文章发布，敬请期待！</p>
        </div>
      ) : (
        <BlogExplorer posts={posts} tags={tags} />
      )}
    </div>
  );
}

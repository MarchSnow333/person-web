---
title: "我的第一篇技术博客：个人网站的免后端架构设计"
date: "2026-06-01"
summary: "在这篇文章中，我将分享如何使用 Next.js 和 Git 作为内容管理系统（CMS），搭建一个无需后端、对 AI 友好、加载极快的个人门户网站。"
tags: ["Next.js", "Jamstack", "React"]
coverImage: "/images/blog/hello-world-cover.jpg"
---

## 为什么选择免后端架构？

传统的博客系统（如 WordPress、Hexo 配合管理后台，或者自建 Node.js/Go 后端 + MySQL）对于个人开发者来说有几个痛点：
1. **运维成本高**：需要租用服务器、配置数据库、定期备份、防范安全漏洞（如 SQL 注入）。
2. **加载速度慢**：每次访问都需要查询数据库并动态渲染页面，如果不上 CDN 会非常卡顿。
3. **内容版本管理难**：文章改动没有历史记录，万一数据库损坏可能导致数据丢失。

**Jamstack (JavaScript, API, Markup)** 架构通过将内容存放在 Git 中，在构建时直接将 Markdown 编译为静态 HTML 页面（SSG），可以有效缓解上述痛点。

---

## 核心实现步骤

### 1. 将 Markdown 文件作为数据源
文章被安全地保存在项目目录的 `/content/posts/` 文件夹中。例如本篇文章的头部包含了元数据（Frontmatter）：

```yaml
---
title: "我的第一篇技术博客：个人网站的免后端架构设计"
date: "2026-06-01"
summary: "在这篇文章中..."
tags: ["Next.js", "Jamstack"]
---
```

### 2. 构建时动态解析
在 Next.js 服务端，我们使用 `gray-matter` 解析元数据，并使用 `marked` 将 Markdown 正文渲染为 HTML。

```typescript
import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { marked } from 'marked';

export function getPostBySlug(slug: string) {
  const fullPath = path.join(process.cwd(), 'content/posts', `${slug}.md`);
  const fileContents = fs.readFileSync(fullPath, 'utf8');
  const { data, content } = matter(fileContents);
  const htmlContent = marked(content);

  return {
    meta: data,
    html: htmlContent
  };
}
```

### 3. 一键部署与分发
当我在本地写完文章，只需执行：

```bash
git add .
git commit -m "feat: publish hello-world blog"
git push origin main
```

部署在 **Vercel** 上的项目会自动捕获 Git 推送事件，在几秒钟内完成构建，并通过全球 Edge CDN 分发。这意味着即使数万人同时访问，您的服务器也不会承受任何压力。

---

## 展望：为 AI 助手打下内容基础

这种方案不仅仅是简单。由于我们的文章和项目文档都是**纯文本、格式规范的 Markdown**，这为当前的 **AI RAG (检索增强生成)** 问答系统提供了清晰的数据基础。

当前站点已经接入页面级 AI 助手。当用户访问网站并提问“如何部署这个项目？”时，服务端会根据当前路由检索相关 Markdown 片段，再交给模型生成回答。答案质量取决于文档覆盖度、检索命中和模型能力，因此仍需要通过来源引用和清晰边界来降低误答风险。

*感谢您的阅读！欢迎在项目卡片中探索更多我的开源作品。*

---
title: "个人 AI 智能技术门户网站"
summary: "本网站是我的个人作品集与技术博客，采用 Next.js + CSS Modules 实现免维护 Jamstack 架构，并已接入多供应商 AI RAG，实现针对项目文档的单页智能问答。"
tags: ["Next.js", "TypeScript", "Vanilla CSS", "AI RAG"]
difficulty: "Medium"
status: "进行中"
githubUrl: "https://github.com/username/person-web"
demoUrl: "https://my-portfolio-demo.vercel.app"
coverImage: "/images/projects/portfolio-cover.jpg"
---

# 个人 AI 智能技术门户网站 (AI-Powered Portfolio)

这是一个为开发者量身定制的个人技术门户网站。除了展示项目和撰写博客，本网站最独特的地方在于其**面向 AI RAG 问答**的设计理念。

---

## 🚀 核心特性

- **视觉与交互设计**：全站采用 CSS Modules 和手写 CSS 变量，支持暗黑模式、卡片悬停和基础响应式布局。
- **免后端 CMS**：使用本地 Markdown 编写博客与项目文档，接入 Git 写作工作流，降低服务器和数据库维护成本。
- **项目文档沙盒**：每个项目卡片点击均可进入专属深度文档页，阅读结构完整的技术细节。
- **AI 文档问答**：内置 AI 问答浮窗，通过 Serverless API 路由安全调用服务端配置的 LLM Provider，基于项目 Markdown 自动回答用户关于架构、API 或部署的提问。

---

## 🛠️ 技术架构

本项目的技术选型均以“高性能、零维护、高扩展性”为原则：

1. **框架**：`Next.js (App Router) + TypeScript`
2. **样式**：`Vanilla CSS + CSS Modules`（不依赖 Tailwind，手写高保真微交互样式）
3. **内容解析**：`gray-matter`（元数据解析） + `marked`（Markdown 渲染）
4. **AI 接口层**：统一封装多供应商模型调用，并通过服务端 API 保护 Key。

---

## 📦 安装与本地开发

在本地克隆并运行本项目非常简单。

### 1. 克隆仓库
```bash
git clone https://github.com/username/person-web.git
cd person-web
```

### 2. 安装依赖
```bash
npm install
```

### 3. 启动开发服务器
```bash
npm run dev
```
打开浏览器访问 [http://localhost:3000](http://localhost:3000) 即可预览。

### 4. 生产环境构建
```bash
npm run build
npm run start
```

---

## 📝 常见问题 (FAQ)

### 如何发布新博客或更新项目？
只需在 `/content/posts/` 或 `/content/projects/` 目录下新建 `.md` 文件，书写好 Frontmatter 后提交代码至 Git 仓库即可。Vercel 会自动捕获并完成部署，整个过程在 30 秒内完成。

### AI 问答是如何运作的？
当用户在本项目页面向 AI 提问时，前端会通过 `/api/chat` 调用服务端配置的供应商。API 端会根据当前路由构造页面上下文，并结合本地增强检索或本地 JSON 向量检索，把相关 Markdown 片段交给模型生成流式回答。回答下方会展示聚合后的参考来源，便于用户判断答案依据。

---
title: "TechPortal 网站架构与技术方案设计书"
summary: "本项目的技术方案设计书。详细阐述了个人技术门户网站的 Jamstack 架构体系、免后端博客系统实现路径，以及当前基于多供应商 LLM 与本地 JSON RAG 的页面级知识库问答。"
tags: ["架构设计", "Next.js", "AI", "RAG"]
difficulty: "Hard"
status: "已完成"
githubUrl: "https://github.com/username/person-web"
demoUrl: "http://localhost:3000"
coverImage: "/images/projects/architecture-cover.jpg"
---

# 个人技术网站与AI助手建设方案设计 (Technical Design Proposal)

本方案旨在设计一个**高视觉品质、低后端维护成本、面向内容沉淀的个人技术门户网站**。网站核心功能包括**个人项目展示**、**免后端博客系统**，以及已经接入的 **AI/RAG（检索增强生成）页面文档问答系统**。

---

## 一、 核心架构设计 (Architecture Overview)

为了实现“零后端维护”且“对AI友好（易于检索和解析）”的目标，方案采用**现代 Jamstack (Static Site Generation / Incremental Static Regeneration) 架构**。

```mermaid
graph TD
    A[个人/写作] -->|提交 Markdown| B(GitHub Repository)
    B -->|自动化构建部署| C(Vercel / Netlify / Cloudflare Pages)
    C -->|服务端静态生成 SSG| D(前端用户界面)
    C -->|Serverless Functions / API Routes| E[AI RAG 服务端代理]
    E <-->|调用/上下文注入| F[LLM Provider]
    D -->|获取博客 & 项目文档| C
    D -->|发起文档问答| E
```

### 1. 技术栈选型 (Technology Stack)

| 维度 | 技术选型 | 选用理由 |
| :--- | :--- | :--- |
| **核心框架** | **Next.js (App Router)** | 拥有原生的 Route Handlers，接入 AI 接口时不需要额外部署传统后端，安全性与集成度较高。同时原生支持静态路由和动态渲染。 |
| **样式与视觉** | **Vanilla CSS + CSS Modules** | 提供较高的定制自由度，支持暗黑主题、CSS 变量和基础微交互，避免直接套用模板化 UI。 |
| **博客与文档引擎** | **Local Markdown** | 文章和项目文档以 `.md` 文件形式存放于项目代码库中。构建时自动解析为静态页面。无数据库开销，内容受 Git 控制，天然适合 AI 进行内容读取与索引。 |
| **部署平台** | **Vercel / Cloudflare Pages** | 与 GitHub 深度集成，实现 Push 即部署；提供免费的全球 CDN 加速和 Serverless 运行环境。 |

---

## 二、 核心功能模块设计 (Detailed Module Design)

### 1. 免后端博客系统 (Zero-Backend Blog System)

利用 Git 作为内容仓库，实现文章更新，无需搭建任何传统数据库或管理后台。

*   **数据流向**：
    ```text
    [撰写 posts/my-article.md] ──> [Git Push] ──> [Vercel 自动构建] ──> [渲染为静态 HTML (SSG)]
    ```
*   **技术实现细节**：
    *   在项目根目录设立 `/content/posts` 和 `/content/projects` 文件夹。
    *   使用 `gray-matter` 解析 Markdown 头部元数据（Frontmatter，如标题、日期、标签、封面图）。
    *   使用 `gray-matter` 解析 Frontmatter，并使用 `marked` 渲染 Markdown 主体。
    *   **可扩展性**：如果未来希望用手机或可视化界面写博客，可一键接入 **Decap CMS (Netlify CMS)**，在前端网页上直接提交 Markdown 修改回 Git。

### 2. 个人项目展示系统 (Project Showcase)

项目展示不仅仅是链接列表，也是当前 AI 问答的重要知识库。

*   **双层架构**：
    1.  **项目卡片墙**：提供高视觉吸引力的磁贴网格布局，支持按标签（如 React, AI, Node）交互式过滤。
    2.  **项目文档页**：每个项目拥有专属的深度介绍和详细文档页（由 `/content/projects/xxx.md` 渲染）。详细文档包括：*架构设计*、*安装部署*、*核心API说明*、*常见问题*。
*   **与 AI 的纽带**：这些项目 Markdown 文档会作为页面级 RAG 系统的**知识源**。

### 3. AI 问答与 RAG 接入

项目详情页通过服务端 Route Handler 调用已配置的 LLM Provider，并结合当前页面上下文、本地增强检索或本地 JSON 向量检索生成回答。

```mermaid
sequenceDiagram
    autonumber
    actor User as 用户
    participant FE as 前端 Chat UI
    participant API as Serverless Route (Next.js)
    participant Doc as 项目文档 (Markdown)
    participant AI as LLM Provider
    
    User->>FE: 针对当前项目提问: "这个项目如何配置数据库?"
    FE->>API: 携带问题 + 当前项目 ID (Project_ID)
    Note over API: 读取 /content/projects/{Project_ID}.md 的文本内容
    API->>AI: 组装 Prompt: [检索片段/页面上下文] + [用户提问]
    AI-->>API: 返回智能生成的回答 (支持流式传输 Stream)
    API-->>FE: 流式渲染回答到界面上
    FE-->>User: 展示回答与参考来源
```

*   **RAG 方案（轻量高效）**：
    *   由于是个人网站，项目文档总体积较小，**无需昂贵的向量数据库**。
    *   **检索增强模式**：当用户在“A项目”页面提问时，API 根据当前路由检索相关 Markdown 片段，并把命中内容作为上下文交给模型。
    *   **安全机制**：所有 API 请求通过 Next.js API Routes 转发，API Key 安全地保存在环境变量中，不会泄露给前端。

---

## 三、 第一阶段实施规划 (Phase 1 Implementation Plan)

第一阶段的目标是**建立视觉基础，完成项目展示和免后端博客核心功能的上线**。

### 1. 视觉与交互风格设计
*   **现代暗黑美学**：深灰色底色结合极光渐变（Aura Gradients）作为点缀，营造沉浸式科技感。
*   **毛玻璃（Glassmorphism）质感**：导航栏与卡片采用半透明模糊背景，搭配细腻 of 单像素边框。
*   **丝滑的微动画**：卡片悬停上浮、页面切换渐隐渐显，利用 CSS 变量和原生过渡动画实现 60FPS 帧率。

### 2. 目录结构规划
```text
person-web/
├── content/              # 纯文本内容库 (Git CMS)
│   ├── posts/            # 博客文章 (.md)
│   └── projects/         # 项目文档 (.md)
├── src/
│   ├── app/              # Next.js App Router 页面与路由
│   │   ├── layout.tsx    # 全局模版 (包含 AIWidget 挂载点)
│   │   ├── page.tsx      # 首页 (个人介绍 + 项目墙)
│   │   ├── blog/         # 博客列表与详情页 (/blog/[slug])
│   │   └── projects/     # 项目详情页 (/projects/[slug])
│   ├── components/       # 可复用 UI 组件 (Card, Navigation, Footer等)
│   ├── styles/           # 核心设计系统与 Vanilla CSS 样式
│   │   ├── variables.css # 颜色、间距、过渡等 CSS 变量
│   │   └── globals.css   # 全局样式
│   └── lib/              # 内容解析核心工具 (Markdown parser)
├── public/               # 静态资源 (图片、图标等)
└── package.json
```

---

## 四、 后续演进建议 (Future Expansion)

1.  **AI 能力演进**：当前已完成流式页面问答、停止生成、请求限流、访问保护和来源引用展示，后续可继续增加更细的成本统计、调用配额和共享限流存储。
2.  **极简的写作流**：使用 VS Code 的 Markdown 插件（如 Markdown All in One）在本地书写，通过 Git Commit 提交，在手机端可以使用 GitHub App 直接编辑对应的 Markdown 文件实现即时发布。

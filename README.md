# TechPortal

个人技术门户与页面级 AI 问答助手。项目使用 Next.js App Router、TypeScript、CSS Modules 和本地 Markdown 内容库，提供项目展示、技术博客、全站悬浮 AI 助手和本地 JSON RAG 检索。

## 功能概览

- 项目与博客内容来自 `content/projects`、`content/posts` Markdown。
- 全站挂载 `AIWidget`，根据当前路由构造页面上下文。
- `/api/chat` 使用服务端环境变量代理调用 LLM，不向浏览器暴露 API Key。
- 支持本地增强检索，以及可选的本地 JSON 向量检索。
- AI 回答支持流式输出、停止生成、复制回答、Markdown 渲染和来源引用展示。
- 内置请求大小限制、来源校验、IP/全站限流、并发限制和服务端 telemetry。

## 本地运行

```bash
npm install
npm run dev
```

默认访问：

```txt
http://localhost:3000
```

生产构建：

```bash
npm run build
npm run start
```

## AI 配置

聊天模型 Key 配置在 `.env.local` 或部署平台环境变量中。可用供应商由 `/api/ai/providers` 根据已配置 Key 返回。

本地 JSON RAG 索引生成：

```bash
npm run rag:build
```

Embedding 连通性测试：

```bash
npm run rag:test
```

详细配置见：

- `docs/ai-provider-config.md`
- `docs/local-json-rag.md`
- `docs/streaming-llm-api.md`

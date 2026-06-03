# AI 助手架构说明

本文档记录当前站点 AI 助手的主要实现。目标是让用户在任意页面打开悬浮助手，并基于当前路由上下文进行问答。

## 全局入口

`src/app/layout.tsx` 全局挂载 `AIWidget`，所以助手在首页、项目页、博客页和详情页都可用。

核心前端组件：

```txt
src/components/AIWidget.tsx
src/components/AIWidget.module.css
```

`AIWidget` 是 Client Component，负责：

- 打开和关闭右下角悬浮聊天面板。
- 读取当前 `pathname`。
- 展示供应商和模型选择器。
- 展示“语义检索”开关，关闭时走本地增强检索，开启时才尝试向量 RAG。
- 发送问题到 `/api/chat`。
- 读取 `ReadableStream` 并逐步渲染回答。
- 停止生成、重新生成、清空当前路由会话。
- 渲染 Markdown、表格、引用、代码块和复制按钮。
- 在回答下方折叠展示本次检索命中的聚合参考来源。

## 服务端接口

当前有两个 AI 相关接口：

```txt
src/app/api/chat/route.ts
src/app/api/ai/providers/route.ts
```

`/api/chat` 是全站 AI 问答入口，接收：

```json
{
  "question": "用户问题",
  "pathname": "/blog/example",
  "provider": "gemini",
  "model": "gemini-3-flash-preview",
  "enableSemanticRetrieval": false
}
```

接口在服务端根据 `pathname` 构造页面上下文，然后调用对应供应商的流式 API。浏览器不会提交页面正文，也不会接触 API Key。

`src/app/api/projects/[slug]/chat/route.ts` 是项目页兼容入口，会先把 slug 转成 `/projects/[slug]` pathname，再复用同一套 `src/lib/ai/chat-handler.ts` 处理逻辑。核心校验、限流、检索、流式响应、来源引用和 telemetry 都集中在共享 handler 中维护。

成功建立流式响应时，接口返回纯文本流，并通过响应头携带元信息：

```txt
X-AI-Provider
X-AI-Model
X-AI-Context-Title
X-AI-Context-Kind
X-AI-Request-Id
X-AI-Sources
```

`X-AI-Sources` 是 URL 编码后的 JSON，包含本次检索模式、命中数量和按路径聚合后的参考来源。前端会把这些来源绑定到对应 AI 消息。

`/api/ai/providers` 返回已配置 Key 的供应商列表和可选模型。前端只展示这份服务端列表。

## 路由上下文

上下文构造位于：

```txt
src/lib/ai/context.ts
```

当前支持：

- `/`：首页和内容索引。
- `/projects`：项目列表。
- `/projects/[slug]`：项目 Markdown 正文。
- `/blog`：博客列表。
- `/blog/[slug]`：博客 Markdown 正文。
- 其他路径：站点级索引兜底。

详情页 slug 会经过安全正则校验，避免任意路径拼接到文件读取逻辑中。

每个上下文包含：

- `kind`：上下文类型。
- `path`：当前路径。
- `title`：页面标题。
- `summary`：摘要。
- `tags`：标签。
- `metadata`：结构化元信息。
- `sections`：分段上下文。
- `content`：兼容旧逻辑的合并文本。

## Prompt 与上下文预算

Prompt 构造位于：

```txt
src/lib/ai/prompt.ts
```

系统提示要求模型：

- 只能依据当前页面上下文回答。
- 不编造上下文之外的事实。
- 上下文没有答案时明确说明。
- 使用中文，输出普通文本或 Markdown，不输出 HTML。

当前预算：

```txt
AI_MAX_CONTEXT_LENGTH = 18000
AI_MAX_SECTION_LENGTH = 6000
AI_CONTEXT_RELEVANT_CHUNK_LIMIT = 8
AI_CONTEXT_CHUNK_SIZE = 900
```

上下文会先保留页面元信息，再把长正文切成片段，并按用户问题关键词提取相关片段。最后仍会做整体截断，避免项目或文章正文过长导致请求体失控。

## 本地 JSON RAG 检索层

当前项目已经接入本地 JSON 向量索引 RAG，不依赖独立向量数据库：

```txt
src/lib/ai/retrieval/types.ts
src/lib/ai/retrieval/chunk.ts
src/lib/ai/retrieval/local.ts
src/lib/ai/retrieval/synonyms.ts
src/lib/ai/retrieval/vector.ts
src/lib/ai/retrieval/index.ts
src/lib/ai/embedding.ts
scripts/build-rag-index.mjs
```

检索模式：

- `vector`：读取 `data/rag-index.json`，用当前问题生成查询向量，按余弦相似度召回 Markdown 分片。
- `local`：本地增强检索，使用 BM25/TF-IDF 风格打分、中文 n-gram、字段权重、同义词和当前路由加权，不调用 Embedding API。

语义向量检索默认关闭。只有页面开关开启，并且 `/api/chat` 收到 `enableSemanticRetrieval: true` 时，服务端才会调用 Embedding API。关闭时使用 `local` 本地增强检索，不会为用户问题产生额外 Embedding 调用。

索引生成：

```bash
npm run rag:build
```

脚本会读取 `content/posts` 和 `content/projects` 的 Markdown，按标题、小节和长度切成统一 `RetrievalChunk`，调用配置的 Embedding API 生成向量并写入 `data/rag-index.json`。

当前支持的 Embedding provider：

- `volcengine`：豆包 / 火山方舟多模态向量化，默认模型 `doubao-embedding-vision-251215`，接口 `/api/v3/embeddings/multimodal`，并开启稀疏向量。
- `gemini`：Gemini Embedding，默认模型 `gemini-embedding-001`。

聊天模型和检索模型是分开的。比如页面回答可以使用 `doubao-seed-2-0-mini-260428`，检索向量当前使用 `doubao-embedding-vision-251215` 或你在火山方舟创建的向量化接入点 ID。

检索配置：

```env
AI_RETRIEVAL_TOP_K=8
AI_RETRIEVAL_CHUNK_SIZE=900
AI_RETRIEVAL_CHUNK_OVERLAP=120
AI_EMBEDDING_PROVIDER=volcengine
AI_EMBEDDING_ENDPOINT=multimodal
AI_EMBEDDING_MODEL=doubao-embedding-vision-251215
AI_EMBEDDING_DIMENSIONS=1024
AI_EMBEDDING_SPARSE_ENABLED=true
RAG_INDEX_PATH=rag-index.json
```

详细维护说明见 `docs/ai-retrieval-maintenance.md` 和 `docs/local-json-rag.md`。

## Provider 调度

统一入口：

```txt
src/lib/ai/index.ts
```

调度规则：

- Gemini：`src/lib/ai/providers/gemini.ts`
- Claude：`src/lib/ai/providers/anthropic.ts`
- OpenAI-compatible：`src/lib/ai/providers/openai-compatible.ts`

OpenAI-compatible 覆盖 OpenAI、OpenRouter、DeepSeek、豆包 / 火山方舟、通义千问 / 百炼、Kimi、智谱、百度千帆、xAI、Groq、Mistral、Together、硅基流动。

## 流式输出适配

不同供应商的上游流式格式不一致：

- Gemini 使用 SSE，文本在 `candidates[].content.parts[].text`。
- OpenAI-compatible 使用 SSE，文本在 `choices[].delta.content`。
- Claude 使用 SSE，文本在 `content_block_delta.delta.text`。

服务端会把这些格式统一转换成 `text/plain` 的 `ReadableStream<Uint8Array>`。前端只需要读取文本 chunk 并追加到当前 AI 消息。

前端做了渲染缓冲：收到 chunk 后先进入 buffer，再用 `requestAnimationFrame` 小批量刷新，避免每个微小 token 都触发 React 更新。

## 会话存储

页面问答会话保存在浏览器 `sessionStorage`：

```txt
ai-widget:sessions:v1
```

存储策略：

- 按 pathname 分组。
- 每个页面最多保留 30 条消息。
- 刷新当前页面后恢复该页面会话。
- 切换路由时加载对应路由会话。
- 使用 `useSyncExternalStore` 同步存储快照。

这只是浏览器本地会话，不会写入服务端，也不会跨设备同步。

## 模型偏好存储

用户选择的供应商和模型保存在浏览器 `localStorage`：

```txt
ai-widget:model-preference:v1
```

刷新页面后，前端会先请求 `/api/ai/providers`，再用本地偏好和服务端可用列表做匹配。偏好不可用时自动回退，不会显示未配置或未开通模型。

## Markdown 渲染

AI 回答由前端轻量 Markdown 渲染器处理，支持：

- 二级、三级标题。
- 有序和无序列表。
- 行内代码。
- 加粗。
- Markdown 链接和裸 URL。
- 引用块。
- 表格。
- 分隔线。
- 代码块和复制代码。

链接会做协议校验，只允许站内路径、锚点、`http`、`https` 和 `mailto`。

## 当前边界

当前实现适合“站长统一配置 Key”的个人网站场景。项目已经内置：

- 请求限流和来源校验。
- 全站总请求限流。
- 单 IP 和全站并发限制。
- 请求体大小限制。
- 长上下文按问题相关性提取。
- 本地增强检索兜底。
- 本地 JSON 向量 RAG，支持豆包 / 火山方舟 Embedding。
- 服务端 AI 调用埋点日志。

公开部署前还可以继续补：

- 用户级或 IP 级调用配额。
- 成本统计后台或外部日志平台。
- 敏感词或滥用检测。
- 多实例共享限流存储。

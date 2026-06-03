# 本地 JSON RAG 实现说明

本文档记录当前站点的 RAG 实现。项目不接入专门向量数据库，而是用 Embedding API 生成本地 JSON 向量索引，运行时读取 `data/rag-index.json` 做语义检索。

## 实现目标

- 支持真正的语义检索，不只依赖关键词匹配。
- 支持豆包 / 火山方舟 Embedding，也保留 Gemini Embedding 兼容。
- 不把 API Key 暴露给前端。
- 不引入独立向量数据库，降低个人站维护成本。
- 页面开关关闭时不调用 Embedding API，走本地增强检索。
- 页面开关开启后，索引不存在、配置不匹配或 Embedding API 失败时，自动回退本地增强检索。

## 核心文件

```txt
src/lib/ai/embedding.ts
src/lib/ai/retrieval/local.ts
src/lib/ai/retrieval/synonyms.ts
src/lib/ai/retrieval/vector.ts
src/lib/ai/retrieval/index.ts
scripts/build-rag-index.mjs
data/rag-index.json
```

`data/rag-index.json` 是生成物，包含 Markdown 分片文本和向量。当前仓库只放 `data/.gitkeep`，索引需要通过脚本生成。

## 配置方式

推荐豆包 / 火山方舟检索配置：

```env
AI_EMBEDDING_PROVIDER=volcengine
AI_EMBEDDING_ENDPOINT=multimodal
AI_EMBEDDING_MODEL=doubao-embedding-vision-251215
AI_EMBEDDING_API_KEY=
AI_EMBEDDING_DIMENSIONS=1024
AI_EMBEDDING_SPARSE_ENABLED=true
RAG_INDEX_PATH=rag-index.json
```

如果 `AI_EMBEDDING_API_KEY` 为空，运行时会回退读取 `ARK_API_KEY` 或 `VOLCENGINE_API_KEY`。官方 OpenAI SDK 示例使用的是 `ARK_API_KEY`；如果聊天模型 Key 和向量模型 Key 不同，建议把向量 Key 单独填到 `AI_EMBEDDING_API_KEY`。

Gemini 检索配置：

```env
AI_EMBEDDING_PROVIDER=gemini
AI_EMBEDDING_MODEL=gemini-embedding-001
AI_EMBEDDING_DIMENSIONS=768
AI_EMBEDDING_API_KEY=
RAG_INDEX_PATH=rag-index.json
```

如果 `AI_EMBEDDING_API_KEY` 为空，Gemini 会回退读取 `GEMINI_API_KEY`。

## 生成索引

修改或新增 Markdown 内容后执行：

```bash
npm run rag:build
```

生成索引前可以先做一次 Embedding 连通性测试：

```bash
npm run rag:test
```

这个命令只会发送一条“测试文本”，输出 Key 来源、Key 指纹、模型、状态码、错误信息和返回向量维度，不会输出 Key 明文。若返回 `InvalidEndpointOrModel.NotFound`，说明当前 Key 对 `AI_EMBEDDING_MODEL` 没有调用权限，或模型 ID / 接入点 ID 与当前账号不匹配。

脚本会读取：

```txt
content/posts/*.md
content/projects/*.md
```

然后按标题、小节和长度切块，调用配置的 Embedding API 生成向量，并写入：

```txt
data/rag-index.json
```

索引内会记录：

- `provider`
- `model`
- `dimensions`
- `endpoint`
- `generatedAt`
- `chunkCount`
- `chunks`

运行时会校验当前环境变量和索引元信息是否一致。比如索引用豆包生成，但环境变量切到了 Gemini，向量检索不会启用，会自动回退本地增强检索。

## 运行时流程

用户在 AI 助手提问后，`/api/chat` 的流程是：

1. 根据当前 pathname 构造页面上下文。
2. 读取页面传入的 `enableSemanticRetrieval`。
3. 如果开关关闭，直接走本地增强检索，不调用 Embedding API。
4. 如果开关开启，优先读取本地 JSON 索引并生成查询向量。
5. 用余弦相似度匹配 topK 分片。
6. 当前页面、博客区、项目区会得到很小的路径加权。
7. 将命中的少量分片传入 prompt。
8. LLM 按已检索上下文流式回答。

如果向量索引不可用，则执行本地增强检索：

```txt
vector -> local
```

所以没有索引时网站不会报错，只是回答质量回到本地增强检索水平。

## 页面开关

AI 助手面板里有“语义检索”开关：

- 关闭：使用本地增强检索，不会为用户问题调用 Embedding API。
- 开启：为用户问题调用一次 Embedding API，命中 `data/rag-index.json` 后把语义相关片段交给聊天模型。

开关状态保存在浏览器 `localStorage`：

```txt
ai-widget:semantic-retrieval:v1
```

服务端默认值仍是关闭。只有请求体显式传入 `enableSemanticRetrieval: true` 时，`/api/chat` 才会尝试向量检索。

两种检索方式的实现要求和维护规则见 `docs/ai-retrieval-maintenance.md`。如果后面忘了“本地增强检索”到底是什么，可以直接看该文档里的“方式一：local 本地增强检索”和“白话版理解”。

## 豆包兼容说明

聊天模型和检索向量模型是两套配置。

页面回答可以继续使用：

```env
VOLCENGINE_MODEL=doubao-seed-2-0-mini-260428
```

RAG 检索应使用 Embedding 模型：

```env
AI_EMBEDDING_PROVIDER=volcengine
AI_EMBEDDING_ENDPOINT=multimodal
AI_EMBEDDING_MODEL=doubao-embedding-vision-251215
AI_EMBEDDING_DIMENSIONS=1024
AI_EMBEDDING_SPARSE_ENABLED=true
```

不要把 `Doubao-Seed-2.0-mini` 或 `Doubao-Seed-1.8` 这类聊天模型填到 `AI_EMBEDDING_MODEL`。聊天模型用于生成回答，Embedding 模型用于把文本变成向量。

当前火山方舟实现使用官方多模态向量化接口。虽然这里只传文本，但 `doubao-embedding-text-240715` 已下线，所以按火山文档改用 `doubao-embedding-vision-251215`：

```txt
POST https://ark.cn-beijing.volces.com/api/v3/embeddings/multimodal
Authorization: Bearer <key>
```

请求体核心字段：

```json
{
  "model": "doubao-embedding-vision-251215",
  "input": [
    {
      "type": "text",
      "text": "文本内容"
    }
  ],
  "encoding_format": "float",
  "dimensions": 1024,
  "sparse_embedding": {
    "type": "enabled"
  }
}
```

`doubao-embedding-vision-251215` 支持 1024 或 2048 维，当前默认 1024。开启 `AI_EMBEDDING_SPARSE_ENABLED=true` 后，构建索引和用户查询都会请求 `sparse_embedding`。当前实现会把 dense 余弦相似度作为主分数，sparse 点积作为小权重补充分数，用于 hybrid rerank。

如果火山方舟控制台给你的是向量化推理接入点，也可以把 `AI_EMBEDDING_MODEL` 改成对应的 `ep-...`。如果模型 ID 和账号开通状态不一致，接口会返回无权限或模型不存在；这时以控制台“调用信息 / API 调用”里的模型 ID 或接入点 ID 为准。

## 维护规则

以下情况需要重新执行 `npm run rag:build`：

- 新增、删除、修改 `content/posts` 或 `content/projects` Markdown。
- 修改 `AI_RETRIEVAL_CHUNK_SIZE` 或 `AI_RETRIEVAL_CHUNK_OVERLAP`。
- 切换 `AI_EMBEDDING_PROVIDER`。
- 切换 `AI_EMBEDDING_MODEL`。
- 切换 `AI_EMBEDDING_ENDPOINT`。
- 修改 `AI_EMBEDDING_DIMENSIONS`。
- 修改 `AI_EMBEDDING_SPARSE_ENABLED`。

建议公开部署时把 `npm run rag:build` 放在构建流程前，或者本地生成 `data/rag-index.json` 后随代码一起部署。索引包含公开 Markdown 正文和向量，如果内容不是公开信息，不建议提交索引文件。

## 当前边界

- 本地 JSON 索引适合个人站、小型博客和项目文档。
- 文档规模很大时，JSON 文件会变大，冷启动读取和相似度计算会变慢。
- 当前没有增量索引，每次生成会重建全部分片。
- 当前没有 rerank 模型，topK 只按向量相似度和路径轻微加权排序。
- 多实例部署时，各实例需要拿到同一份 `data/rag-index.json`。

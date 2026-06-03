# AI 检索方式实现与维护要求

本文档记录 AI 助手当前两种检索方式，方便后期扩展、维护和排查成本问题。

## 检索总链路

`/api/chat` 会根据页面开关选择检索链路：

```txt
语义检索关闭：
local 本地增强检索 -> 当前页面上下文兜底

语义检索开启：
vector 向量语义检索 -> local 本地增强检索 -> 当前页面上下文兜底
```

服务端默认不开启向量语义检索。只有请求体显式传入：

```json
{
  "enableSemanticRetrieval": true
}
```

才会尝试调用 Embedding API。

## 方式一：local 本地增强检索

实现文件：

```txt
src/lib/ai/retrieval/local.ts
src/lib/ai/retrieval/synonyms.ts
src/lib/ai/retrieval/chunk.ts
```

启用条件：

- 页面“语义检索”开关关闭时默认使用。
- 向量语义检索失败或无命中时自动回退使用。

成本：

- 不调用 Embedding API。
- 不读取 `data/rag-index.json`。
- 只使用服务端本地 Markdown 分片和本地算法。

核心算法：

- BM25 / TF-IDF 风格打分。
- 中文 2-3 字 n-gram。
- 英文、数字、代码类 token 分词。
- 标题、标签、小节、路径、正文分字段加权。
- 技术同义词扩展。
- 短语精确命中加权。
- 当前路由加权。
- 同一来源分片适度分散，避免 topK 被单篇文章占满。

字段权重方向：

```txt
title   高
tags    高
heading 中高
path    中
content 正常
```

基本要求：

- 必须零外部 API 成本。
- 必须在 `content/posts` 和 `content/projects` 内容变化后自动基于最新 Markdown 运行，不需要单独构建索引。
- 必须保留当前路由加权。
- 必须在无命中时回退当前页面上下文分片。
- 同义词表只维护稳定技术词，不要把临时问题塞进表里。

维护方式：

- 新增常见技术别名时，更新 `src/lib/ai/retrieval/synonyms.ts`。
- 调整召回偏好时，优先调字段权重，不要直接改 prompt。
- 内容规模很大后，如果运行时构建统计变慢，再考虑缓存 local index。

适合问题：

- 用户用标题、标签、技术词、功能词提问。
- 中文问法与正文词汇有部分重合。
- 需要零 Embedding 成本的公开网站默认检索。

边界：

- 不能理解距离很远的语义改写。
- 同义词表没覆盖的概念可能召回弱。
- 不适合替代真正向量语义检索。

### 白话版理解

可以把 local 本地增强检索理解成：

```txt
不调用向量模型，不花 Embedding API 钱，只靠网站本地已有的 Markdown 内容，先帮 AI 找出最相关的几段文字，再交给 AI 回答。
```

它不是普通搜索框里的简单 `Ctrl + F`。普通搜索通常只是判断“某个词有没有出现”，local 本地增强检索会同时考虑更多因素：

- 用户问题里有哪些重要词。
- 这些词有没有出现在文章标题、摘要、标签、小节、路径或正文里。
- 命中的位置重不重要，比如标题和标签比正文更重要。
- 当前用户所在页面是否和某篇文章或项目文档更相关。
- 有没有稳定的技术同义词，比如 `RAG`、`检索增强生成`、`向量检索` 这类表达。
- 中文内容能不能按 2-3 字短词拆开匹配，而不是只按完整词匹配。
- topK 结果不要被同一篇文章占满，尽量给 AI 更均衡的参考片段。

举例，用户问：

```txt
如果我担心数据库坏掉、服务器维护麻烦、后台有安全漏洞，这个项目是怎么规避这些风险的？
```

local 会从问题里抓到类似这些重要概念：

```txt
数据库
服务器维护
后台
安全漏洞
风险
```

然后去 `content/posts` 和 `content/projects` 的 Markdown 分片里找相关内容，比如：

```txt
无需数据库
避免 SQL 注入
Git 管理内容版本
零后端维护
Markdown 存储内容
SSG 静态生成
```

最后只把最相关的几段内容交给 LLM。LLM 回答时看到的是这些被挑出来的上下文，而不是整个网站所有文字。

### 和向量检索的区别

local 本地增强检索：

```txt
靠关键词、字段权重、同义词、当前路由和本地打分判断相关性。
不调用 Embedding API。
速度快，成本低。
内容少、关键词明显时通常很稳。
```

vector 向量语义检索：

```txt
先把文章分片变成数字向量。
再把用户问题也变成数字向量。
用向量相似度判断“意思是否接近”。
更适合问法和原文不太一样、内容量变多、需要跨文档语义召回的场景。
需要调用 Embedding API，并维护 data/rag-index.json。
```

所以在当前内容还不多、用户问题和原文关键词重合较多时，local 可能比 vector 更稳定。等文章和项目文档变多，或者用户经常用和原文完全不同的表达提问时，vector 的优势会更明显。

### 分片是谁在做

local 本地增强检索的分片由服务端代码自动完成，不需要手动操作。

具体位置：

```txt
src/lib/ai/retrieval/chunk.ts
```

触发时机：

```txt
用户提问 -> /api/chat -> retrieveRelevantChunks -> buildContentChunks
```

也就是说，每次 AI 助手需要做本地增强检索时，服务端会读取当前项目里的 Markdown 内容：

```txt
content/posts/*.md
content/projects/*.md
```

然后自动做这些事：

- 读取博客和项目文档。
- 把 summary、status、difficulty、正文等内容拼成可检索文本。
- 先按 Markdown 标题分段，比如 `##`、`###`。
- 如果某一段太长，再按长度切成小块。
- 默认每块大约 `900` 字符。
- 相邻块默认重叠 `120` 字符，避免一句话刚好被切断后丢失上下文。

相关配置：

```env
AI_RETRIEVAL_CHUNK_SIZE=900
AI_RETRIEVAL_CHUNK_OVERLAP=120
```

如果本地增强检索没有命中内容，还会用当前页面上下文做兜底分片：

```txt
buildContextFallbackChunks(context)
```

所以这里的“分 chunk”不是用户做，也不是浏览器做，而是服务端检索模块自动做。

## 方式二：vector 向量语义检索

实现文件：

```txt
src/lib/ai/embedding.ts
src/lib/ai/retrieval/vector.ts
scripts/build-rag-index.mjs
data/rag-index.json
```

启用条件：

- 页面“语义检索”开关开启。
- `data/rag-index.json` 存在。
- 索引里的 `provider`、`model`、`dimensions` 和当前环境变量兼容。
- 服务端有可用 Embedding Key。

成本：

- 执行 `npm run rag:build` 时，会为 Markdown 分片调用 Embedding API。
- 用户每次提问且开关开启时，会为问题调用一次 Embedding API。

核心算法：

- 构建阶段将 Markdown 分片转成 embedding，写入本地 JSON。
- 运行时将用户问题转成 embedding。
- 用余弦相似度在本地 JSON 中排序。
- 多模态 endpoint 可选请求 sparse embedding，作为 dense 分数之外的 hybrid rerank 补充分数。
- 当前路由有轻微加权。
- 向量检索失败时回退 local 本地增强检索。

支持 provider：

```txt
volcengine 豆包 / 火山方舟 Embedding
gemini     Gemini Embedding
```

推荐豆包配置：

```env
AI_EMBEDDING_PROVIDER=volcengine
AI_EMBEDDING_ENDPOINT=multimodal
AI_EMBEDDING_MODEL=doubao-embedding-vision-251215
AI_EMBEDDING_DIMENSIONS=1024
AI_EMBEDDING_SPARSE_ENABLED=true
RAG_INDEX_PATH=rag-index.json
```

火山方舟实现调用：

```txt
POST https://ark.cn-beijing.volces.com/api/v3/embeddings/multimodal
```

当前使用 `doubao-embedding-vision-251215`，并开启 `sparse_embedding`。索引会保存 `sparseEmbedding`，运行时查询也会请求稀疏向量。索引的 endpoint 和 sparse 开关必须和运行时配置一致，否则会跳过向量检索并回退 local。

基本要求：

- 不接专门向量数据库。
- 不把 API Key 暴露给浏览器。
- 索引文件固定在 `data/` 目录内。
- 索引配置不匹配时必须跳过向量检索。
- 向量失败不能阻断聊天接口。

维护方式：

- 新增或修改 Markdown 后，重新执行 `npm run rag:build`。
- 切换 Embedding provider、model、endpoint、dimensions、sparse 开关后，重新执行 `npm run rag:build`。
- 如果内容不是公开信息，不建议提交 `data/rag-index.json`。
- 如果文档规模显著变大，再考虑增量索引或专门向量数据库。

适合问题：

- 用户问法与正文没有明显关键词重合。
- 需要跨文章、跨项目找语义相关内容。
- 内容数量变多后，想提升召回质量。

边界：

- 有 Embedding API 成本。
- 需要维护索引生成流程。
- 本地 JSON 适合小型个人站，文档规模大时会变慢。

### 白话版理解

可以把 vector 向量语义检索理解成：

```txt
先把文章内容提前翻译成一串数字，再把用户问题也翻译成一串数字，然后比较这些数字谁和谁更接近。
```

这里的“一串数字”就是 embedding。它不是给人看的，而是给机器比较语义相似度用的。

举个简单例子，原文里可能写的是：

```txt
这个项目使用 Markdown 作为内容源，通过 Git 提交触发 Vercel 自动构建。
```

用户可能问：

```txt
我不想用后台管理系统，以后怎么发布新内容？
```

这两个句子表面上关键词不完全一样，但意思接近。向量检索的目的就是识别这种“意思接近”，而不是只看有没有出现同一个词。

当前项目的 vector 检索分两步。

第一步：构建索引。

执行：

```bash
npm run rag:build
```

脚本位置：

```txt
scripts/build-rag-index.mjs
```

脚本会做这些事：

- 读取 `content/posts` 和 `content/projects` 的 Markdown。
- 按标题和长度把内容切成 chunk。
- 调用 Embedding API，把每个 chunk 变成 dense 向量。
- 当前豆包配置还会请求 `sparse_embedding`，得到稀疏向量。
- 把 chunk 原文、路径、标题、标签、dense 向量、sparse 向量写入 `data/rag-index.json`。

第二步：用户提问时查询索引。

当页面“语义检索”开关开启时：

```txt
用户提问 -> /api/chat -> vectorSearch
```

运行时会做这些事：

- 读取 `data/rag-index.json`。
- 校验索引里的 provider、model、endpoint、dimensions、sparse 开关是否和当前环境变量一致。
- 调用 Embedding API，把用户问题也变成向量。
- 用余弦相似度比较“问题向量”和“每个 chunk 向量”。
- 如果开启 sparse，再把 sparse 分数作为补充分数。
- 当前页面路径会有一点加权。
- 选出 topK 个最相关 chunk 交给 LLM 回答。

当前豆包向量配置：

```env
AI_EMBEDDING_PROVIDER=volcengine
AI_EMBEDDING_ENDPOINT=multimodal
AI_EMBEDDING_MODEL=doubao-embedding-vision-251215
AI_EMBEDDING_DIMENSIONS=1024
AI_EMBEDDING_SPARSE_ENABLED=true
```

对应接口：

```txt
POST https://ark.cn-beijing.volces.com/api/v3/embeddings/multimodal
```

### 向量分片是谁在做

vector 的分片不是在用户每次提问时临时做的，而是在构建向量索引时做的。

也就是执行这条命令时：

```bash
npm run rag:build
```

由这个脚本负责：

```txt
scripts/build-rag-index.mjs
```

它会读取 Markdown、切 chunk、调用 Embedding API，并生成：

```txt
data/rag-index.json
```

用户真正提问时，vector 检索不会重新切文章内容，而是直接读取已经生成好的 `data/rag-index.json`。运行时只需要把“用户问题”调用一次 Embedding API 变成向量，再去 JSON 索引里比较相似度。

所以两种方式的分片时机不同：

```txt
local：用户提问时，服务端现场读取 Markdown 并分片。
vector：执行 npm run rag:build 时提前分片并生成索引，用户提问时只查索引。
```

## 页面文案要求

页面开关文案必须明确成本边界：

```txt
关闭：本地增强检索，不调用 Embedding API
开启：向量优先，可能调用 Embedding API
```

不要把关闭状态描述为“只按 tag”或“普通关键词”，它实际包含 BM25、n-gram、字段权重和同义词扩展。

## 扩展优先级

后期建议按这个顺序扩展：

1. 先补 `synonyms.ts` 的稳定技术同义词。
2. 再根据日志观察 `retrievalMode`、`retrievalHitCount`、`retrievalTopScore`。
3. 本地检索不够时，再调整字段权重。
4. 内容量明显变大后，再考虑缓存 local index。
5. JSON 向量索引变慢后，再考虑接入专门向量数据库。

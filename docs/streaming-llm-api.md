# 流式输出展示与 LLM API 接入实现说明

本文档记录站点 AI 助手的实现方案：前端以悬浮聊天窗口展示流式输出，后端根据当前页面路由注入上下文，并安全调用多供应商 LLM API。

## 目标

- 在全站右下角提供一个明显的 AI 助手入口。
- 根据当前页面路由自动识别上下文，而不是让用户手动选择项目或复制正文。
- 支持流式输出，让用户可以边生成边阅读。
- 支持 Gemini、OpenAI、Claude、OpenRouter、DeepSeek、豆包、通义千问、Kimi、智谱、百度千帆、xAI、Groq、Mistral、Together、硅基流动等供应商。
- API Key 只保存在服务端环境变量中，不进入浏览器 bundle，也不通过页面配置暴露。

## 核心文件

- `src/components/AIWidget.tsx`：全站悬浮聊天组件，负责路由读取、消息状态、流式读取和停止生成。
- `src/components/AIWidget.module.css`：悬浮入口、聊天面板、消息气泡、移动端适配样式。
- `src/app/layout.tsx`：全局挂载 `AIWidget`。
- `src/app/api/chat/route.ts`：全站流式聊天接口。
- `src/app/api/projects/[slug]/chat/route.ts`：项目页兼容入口，复用同一个流式聊天 handler。
- `src/lib/ai/chat-handler.ts`：统一处理请求校验、限流、上下文、检索、流式响应、来源引用和 telemetry。
- `src/lib/ai/context.ts`：根据 pathname 生成页面上下文。
- `src/lib/ai/prompt.ts`：统一构造系统提示词和用户提示词。
- `src/lib/ai/retrieval/*`：本地增强检索、本地 JSON 向量 RAG 与兜底检索。
- `src/lib/ai/embedding.ts`：Gemini / 豆包火山方舟 Embedding 接入。
- `scripts/build-rag-index.mjs`：生成 `data/rag-index.json` 向量索引。
- `src/lib/ai/index.ts`：统一 provider 调度。
- `src/lib/ai/providers/gemini.ts`：Gemini 非流式与流式调用。
- `src/lib/ai/providers/openai-compatible.ts`：OpenAI-compatible 非流式与流式调用。
- `src/lib/ai/providers/anthropic.ts`：Claude Messages API 非流式与流式调用。
- `src/lib/markdown.ts`：读取项目、博客 Markdown 源内容和列表元数据。

## 前端流式展示

前端组件是 Client Component，通过 `usePathname()` 获取当前路径：

```tsx
const pathname = usePathname();
```

发送问题时，前端只提交必要参数：

```ts
fetch('/api/chat', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ question, pathname, provider, model, enableSemanticRetrieval }),
});
```

浏览器不会提交页面正文，也不会接触 API Key。上下文由服务端根据 pathname 自行解析。

接口返回 `text/plain` 的 `ReadableStream`。前端使用 `getReader()` 持续读取 chunk，并追加到当前 AI 消息：

```ts
const reader = response.body?.getReader();
const decoder = new TextDecoder();

while (true) {
  const { done, value } = await reader.read();

  if (done) break;

  const chunk = decoder.decode(value, { stream: true });
  updateMessageText(aiMsgId, (currentText) => currentText + chunk);
}
```

这样 UI 不需要等待完整回答返回。每收到一段文本，就立即渲染到消息气泡里。成功建立流式响应后，服务端还会通过 `X-AI-Sources` 响应头返回本次检索命中的聚合参考来源，前端会把来源绑定到对应 AI 消息并默认折叠展示。

`/api/projects/[slug]/chat` 会把 slug 转成 `/projects/[slug]` pathname，并复用 `src/lib/ai/chat-handler.ts` 的同一套处理流程。当前不再维护独立的非流式 JSON 项目问答分支。

## 停止生成

前端使用 `AbortController` 保存当前请求：

```ts
const abortController = new AbortController();
abortControllerRef.current = abortController;
```

用户点击停止按钮时：

```ts
abortControllerRef.current?.abort();
```

浏览器会中断当前 fetch，请求状态回到可输入状态。

## 路由上下文识别

服务端接口不会信任前端传来的正文，只信任 pathname，并通过白名单规则解析：

- `/`：首页上下文，包含站点介绍、项目列表、博客列表。
- `/projects`：项目索引上下文。
- `/projects/[slug]`：读取 `content/projects/[slug].md`。
- `/blog`：博客索引上下文。
- `/blog/[slug]`：读取 `content/posts/[slug].md`。
- 其他路径：使用站点级索引兜底。

项目和博客 slug 使用安全正则校验：

```ts
/^[a-z0-9][a-z0-9-]*$/i
```

这样可以避免把任意路径拼进文件读取逻辑。

## RAG 检索上下文

`/api/chat` 在调用 LLM 前会先执行检索：

```txt
vector -> local
```

页面 AI 面板提供“语义检索”开关。关闭时走 `local` 本地增强检索，不会调用 Embedding API；开启时才优先使用 `data/rag-index.json` 做向量检索。索引由下面命令生成：

```bash
npm run rag:build
```

当前支持两类 Embedding provider：

- `volcengine`：豆包 / 火山方舟多模态向量化，默认 `doubao-embedding-vision-251215`，并开启稀疏向量。
- `gemini`：Gemini，默认 `gemini-embedding-001`。

豆包聊天模型和豆包 Embedding 模型不是同一个配置。页面回答可以使用 `Doubao-Seed` 聊天模型；RAG 检索当前使用 `doubao-embedding-vision-251215` 或火山方舟接入点 ID。当前火山方舟实现调用 `/api/v3/embeddings/multimodal`。

如果开关开启但索引不存在、索引 provider/model 和当前配置不一致，或查询向量生成失败，接口会自动回退到本地增强检索，不影响 AI 助手基本可用性。

## Prompt 结构

`src/lib/ai/prompt.ts` 中统一生成页面级 prompt。结构包含：

- 当前路径
- 上下文类型
- 来源说明
- 标题
- 摘要
- 标签
- Markdown 或列表内容
- 用户问题

系统提示词要求模型：

- 只能依据当前页面上下文回答。
- 不编造上下文之外的信息。
- 上下文没有答案时明确说明。
- 使用中文，输出普通文本或 Markdown，不输出 HTML。

上下文内容会被限制在 `MAX_CONTEXT_LENGTH` 内。命中 RAG 或本地增强检索时，Prompt 只传入 topK 检索片段；未命中时，才使用页面上下文的提取结果。

## LLM Provider 调度

前端可以选择 provider 和 model，但实际 key、endpoint、请求构造都在服务端。

统一入口：

```ts
generateAnswerStream({
  provider,
  model,
  question,
  context,
});
```

调度规则：

- `gemini` 走 Gemini REST API。
- `anthropic` 走 Claude Messages API。
- 其他主流供应商优先走 OpenAI-compatible `/chat/completions`。

API Key 从环境变量读取：

```env
GEMINI_API_KEY=
OPENAI_API_KEY=
ANTHROPIC_API_KEY=
OPENROUTER_API_KEY=
DEEPSEEK_API_KEY=
VOLCENGINE_API_KEY=
DASHSCOPE_API_KEY=
MOONSHOT_API_KEY=
ZHIPU_API_KEY=
BAIDU_API_KEY=
XAI_API_KEY=
GROQ_API_KEY=
MISTRAL_API_KEY=
TOGETHER_API_KEY=
SILICONFLOW_API_KEY=
```

这些变量不加 `NEXT_PUBLIC_` 前缀，因此不会暴露到浏览器。

## Gemini 流式接入

Gemini 使用 REST 流式接口：

```txt
POST https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse
```

请求头：

```ts
{
  'Content-Type': 'application/json',
  'x-goog-api-key': apiKey,
}
```

Gemini 返回 SSE。服务端解析 `data:` 行，从 `candidates[].content.parts[].text` 中提取文本，再写入本站统一文本流。

## OpenAI-compatible 流式接入

OpenAI、OpenRouter、DeepSeek、豆包、通义千问、Kimi、智谱、百度千帆、xAI、Groq、Mistral、Together、硅基流动使用兼容接口：

```txt
POST {baseUrl}/chat/completions
```

请求体中开启：

```json
{
  "stream": true
}
```

上游返回 SSE。服务端解析每行 `data:`，从：

```ts
choices[].delta.content
```

提取增量文本，并转成统一 `ReadableStream<Uint8Array>`。

当前 OpenAI-compatible base URL：

| Provider | Base URL |
|---|---|
| OpenAI | `https://api.openai.com/v1` |
| OpenRouter | `https://openrouter.ai/api/v1` |
| DeepSeek | `https://api.deepseek.com/v1` |
| 豆包 / 火山方舟 | `https://ark.cn-beijing.volces.com/api/v3` |
| 通义千问 / 百炼 | `https://dashscope.aliyuncs.com/compatible-mode/v1` |
| Kimi / Moonshot | `https://api.moonshot.cn/v1` |
| 智谱 GLM | `https://open.bigmodel.cn/api/paas/v4` |
| 百度千帆 | `https://qianfan.baidubce.com/v2` |
| xAI | `https://api.x.ai/v1` |
| Groq | `https://api.groq.com/openai/v1` |
| Mistral AI | `https://api.mistral.ai/v1` |
| Together AI | `https://api.together.xyz/v1` |
| 硅基流动 | `https://api.siliconflow.cn/v1` |

## Claude 流式接入

Claude 使用 Anthropic Messages API：

```txt
POST https://api.anthropic.com/v1/messages
```

请求头：

```ts
{
  'Content-Type': 'application/json',
  'x-api-key': apiKey,
  'anthropic-version': '2023-06-01',
}
```

流式模式下请求体设置：

```json
{
  "stream": true
}
```

Anthropic 返回 SSE。服务端解析 `content_block_delta` 事件中的 `delta.text`，再转成本站统一文本流。

## 为什么服务端转成 text/plain

不同供应商的流式格式不完全一致：

- Gemini 文本位置是 `candidates[].content.parts[].text`。
- OpenAI-compatible 文本位置是 `choices[].delta.content`。

如果把上游 SSE 原样透传给浏览器，前端就要理解每个供应商的协议差异。

当前实现是在服务端做协议适配，前端只消费统一的纯文本流：

```txt
Content-Type: text/plain; charset=utf-8
```

这样前端更简单，也方便后续新增 provider。来源引用、实际 provider、模型、请求 ID 和页面上下文类型通过响应头返回。

关键响应头：

```txt
X-AI-Provider
X-AI-Model
X-AI-Context-Title
X-AI-Context-Kind
X-AI-Request-Id
X-AI-Sources
```

`X-AI-Sources` 是 URL 编码后的 JSON，包含 `mode`、`hitCount`、`sourceCount`、`topScore` 和按路径聚合后的 `sources`。同一路径的多个 chunk 会合并成一个来源，避免前端重复展示。

## 错误处理

接口会在以下情况返回 JSON 错误：

- 请求体不是 JSON。
- 问题为空。
- 问题超过长度限制。
- 当前路径无法解析到上下文。
- provider 未配置 API Key。
- 上游模型请求失败或超时。

流式请求建立前发生错误时，返回 JSON；成功建立后，返回文本流。

## 安全边界

当前方案保护了以下边界：

- API Key 只存在服务端环境变量。
- 浏览器不能配置或读取 key。
- 前端只通过 `/api/ai/providers` 获取已配置 Key 的供应商，不展示未配置供应商。
- 前端不上传页面正文，避免用户篡改上下文。
- 服务端按 pathname 白名单读取本地 Markdown。
- slug 使用正则校验，避免路径穿越。
- AI API 路由强制动态执行，且响应禁用缓存。
- `/api/chat` 内置内存限流，默认每个 IP 每 60 秒最多 10 次请求。
- `/api/chat` 内置全站总请求限流，默认每 60 秒最多 60 次请求。
- `/api/chat` 内置并发限制，默认同一 IP 最多 2 个并发生成，全站最多 8 个并发生成。
- 请求体大小默认限制为 4096 字节，避免超大 JSON 请求消耗服务端资源。
- 生产环境支持 `AI_ALLOWED_ORIGINS` 来源白名单校验。
- 上下文会按问题相关性提取片段，避免每次把长篇 Markdown 全量发送给模型。
- 服务端输出 AI 调用埋点日志，用于观察限流、错误、耗时和模型使用情况。

## 限流与来源校验

当前基础防护在 `src/lib/ai/security.ts` 中实现，并由 `src/lib/ai/chat-handler.ts` 统一调用。

限流配置：

```env
AI_RATE_LIMIT_WINDOW_MS=60000
AI_RATE_LIMIT_MAX_REQUESTS=10
AI_GLOBAL_RATE_LIMIT_WINDOW_MS=60000
AI_GLOBAL_RATE_LIMIT_MAX_REQUESTS=60
AI_MAX_CONCURRENT_REQUESTS_PER_IP=2
AI_MAX_GLOBAL_CONCURRENT_REQUESTS=8
AI_MAX_REQUEST_BODY_BYTES=4096
```

默认含义：

- 同一 IP 每 60 秒最多请求 10 次同一 AI chat scope。
- 全站每 60 秒最多接受 60 次同一 AI chat scope 请求。
- 同一 IP 最多同时保持 2 个生成中的请求。
- 全站最多同时保持 8 个生成中的请求。
- 单个请求体最多 4096 字节。

超过后接口返回 `429` 或 `413`，并尽量带上：

```txt
Retry-After
X-RateLimit-Limit
X-RateLimit-Remaining
X-RateLimit-Reset
```

并发限制命中时还会返回：

```txt
X-AI-Concurrency-Limit
X-AI-Concurrency-Active
```

来源白名单配置：

```env
AI_ALLOWED_ORIGINS=https://your-domain.com
```

多个域名用英文逗号分隔：

```env
AI_ALLOWED_ORIGINS=https://your-domain.com,https://www.your-domain.com
```

开发环境下不会启用来源限制，避免本地调试受影响。生产环境如果配置了 `AI_ALLOWED_ORIGINS`，接口会校验请求的 `Origin` 或 `Referer` 是否在白名单中。

当前限流是内存级方案，适合单实例个人站的基础防护。多实例部署或高流量场景应改为 Redis、Upstash、Vercel KV 或网关级限流。

## 上下文预算优化

Prompt 构造在 `src/lib/ai/prompt.ts` 中完成。当前默认预算：

```env
AI_MAX_CONTEXT_LENGTH=18000
AI_MAX_SECTION_LENGTH=6000
AI_CONTEXT_RELEVANT_CHUNK_LIMIT=8
AI_CONTEXT_CHUNK_SIZE=900
AI_RETRIEVAL_TOP_K=8
AI_RETRIEVAL_CHUNK_SIZE=900
AI_RETRIEVAL_CHUNK_OVERLAP=120
```

处理策略：

- 元信息始终保留，包括路径、页面类型、标题、摘要、标签和结构化字段。
- `/api/chat` 会先调用 `src/lib/ai/retrieval` 的统一检索入口。
- 关闭语义检索时使用 `local` 本地增强检索，不调用 Embedding API。
- 开启语义检索时优先使用 `vector`，失败后回退 `local`。
- Markdown 会按标题、小节和长度切成统一 chunk。
- 根据用户问题对标题、标签、路径、小节、正文做 BM25/TF-IDF 风格打分，并结合中文 n-gram、同义词、短语和当前路由加权。
- 长正文只保留得分最高的相关片段。
- 如果本地增强检索没有命中，则保留当前页面相关片段作为兜底。
- 最终仍受 `AI_MAX_CONTEXT_LENGTH` 总预算限制。

这可以降低模型输入 token 成本，也减少恶意请求通过长页面上下文大量消耗 Key 的风险。

## 服务端埋点日志

AI 调用日志在 `src/lib/ai/telemetry.ts` 中实现，由共享 chat handler 统一调用。`/api/chat` 和 `/api/projects/[slug]/chat` 会记录各自的 route 字段。

配置：

```env
AI_TELEMETRY_ENABLED=true
AI_TELEMETRY_SALT=
```

默认开启。设置 `AI_TELEMETRY_ENABLED=false` 可以关闭输出。`AI_TELEMETRY_SALT` 用于生成 IP hash，不配置时会使用站点名作为 salt。

日志输出到服务端控制台：

```txt
[ai-telemetry] {"requestId":"...","route":"/api/chat","status":"success","durationMs":1840,"ipHash":"...","provider":"gemini","model":"gemini-3-flash-preview","pageKind":"blog-post","pathname":"/blog/hello-world","questionLength":32,"contextLength":5200,"httpStatus":200,"timestamp":"..."}
```

会记录：

- `requestId`：单次请求 ID，响应头也会返回 `X-AI-Request-Id`。
- `status`：`success`、`error`、`rate_limited`、`concurrency_limited`、`bad_request`、`blocked`、`not_found`。
- `durationMs`：接口处理耗时。
- `ipHash`：hash 后的客户端 IP。
- `provider` / `model`：实际调用的供应商和模型。
- `pageKind` / `pathname`：页面类型和路径。
- `questionLength` / `contextLength`：问题长度和上下文长度。
- `retrievalMode` / `retrievalHitCount` / `retrievalTopScore` / `retrievalSourceCount`：检索模式和命中统计。
- `httpStatus`、`reason`、`errorType`：状态、原因和错误类型。

不会记录：

- API Key。
- 用户完整问题。
- AI 完整回答。
- 原始 IP。

本地开发时在运行 `npm run dev` 的终端查看。部署后在平台函数日志、Docker logs、PM2 logs 或服务器进程日志中查看。

## 公开网站的 Key 配置策略

公开网站不能让访客在普通页面里直接配置供应商 Key 后由浏览器调用模型。原因很简单：只要 Key 进入浏览器，无论放在输入框、localStorage、前端状态还是请求头里，都可以被用户或脚本读取。

推荐方案分两类。

### 方案一：站长统一配置 Key

这是当前项目采用的方案，也是个人作品站最合适的方案。

站长在部署平台或 `.env.local` 中配置：

```env
GEMINI_API_KEY=
OPENAI_API_KEY=
ANTHROPIC_API_KEY=
OPENROUTER_API_KEY=
DEEPSEEK_API_KEY=
VOLCENGINE_API_KEY=
DASHSCOPE_API_KEY=
MOONSHOT_API_KEY=
ZHIPU_API_KEY=
BAIDU_API_KEY=
XAI_API_KEY=
GROQ_API_KEY=
MISTRAL_API_KEY=
TOGETHER_API_KEY=
SILICONFLOW_API_KEY=
```

访客只访问前端页面，向 `/api/chat` 提问。服务端读取环境变量并代理调用 LLM。浏览器永远拿不到真实 Key。

这种方案适合：

- 公开作品站。
- 个人博客。
- 希望访客无需注册即可体验 AI 问答。
- 站长愿意承担模型调用成本。

当前已经完成：

- IP 或会话维度限流。
- 单次问题长度限制。
- Origin / Referer 校验。

后续上线前建议继续增加：

- 每日调用额度。
- 可选验证码或登录门槛。

### 方案二：用户自带 Key，服务端加密保存

如果产品目标是让每个用户使用自己的 Key，不能把 Key 保存在浏览器里。正确做法是：

1. 用户登录。
2. 用户在设置页提交自己的 Key。
3. 前端只把 Key 通过 HTTPS 提交一次。
4. 服务端加密后存入数据库或密钥管理系统。
5. 调用模型时，服务端解密并使用。
6. 前端设置页只展示脱敏值，例如 `sk-...abcd`。
7. 用户可以删除或替换 Key，但不能再次查看完整 Key。

这种方案适合：

- SaaS 工具。
- 多用户系统。
- 每个用户有独立额度或独立供应商账号。

该方案需要额外建设登录、数据库、加密、审计和密钥轮换能力，不适合当前这个零数据库个人门户的第一阶段。

### 不推荐方案

- 把 Key 写进前端环境变量。
- 使用 `NEXT_PUBLIC_*` 暴露 LLM Key。
- 让用户在页面输入 Key 后直接从浏览器请求 OpenAI/Gemini。
- 把 Key 存到 localStorage 或 cookie 后由前端读取。
- 用简单混淆、Base64、加密 JS 代码来“隐藏” Key。

这些方式都无法真正保护 Key。

后续上线前建议继续补充：

- 多实例共享限流存储。
- 请求日志脱敏。
- 模型调用成本统计。
- 对公网部署时增加验证码或登录态保护。

## 当前用户体验

- 全站右下角显示 AI 悬浮按钮。
- 点击后打开聊天面板。
- 面板顶部展示当前上下文类型，例如“当前项目文档”“当前博客文章”。
- 用户提问后，回答会流式追加显示。
- 回答下方会折叠展示本次检索命中的参考来源。
- 生成中可以点击停止按钮中断。
- 路由切换后，助手顶部上下文和下一次请求会自动使用新页面上下文。

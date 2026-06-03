# AI 供应商与模型配置

当前项目采用“站长统一配置 Key”的方式：所有 LLM API Key 只放在服务端环境变量中，前端页面只能看到已启用的供应商和模型名称，看不到任何真实 Key。

## 配置位置

本地开发时在项目根目录的 `.env.local` 中配置。公开部署时应放在部署平台的服务端环境变量里。

不要使用 `NEXT_PUBLIC_*` 保存 LLM Key。带有 `NEXT_PUBLIC_` 前缀的变量会进入浏览器 bundle，用户可以在前端拿到。

## 支持的 Key

按需配置其中一个或多个供应商：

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

`/api/ai/providers` 只返回已经配置 Key 的供应商。未配置 Key 的供应商不会展示在页面选择器中。

## 默认模型

每个供应商都可以配置默认模型：

```env
GEMINI_MODEL=
OPENAI_MODEL=
ANTHROPIC_MODEL=
OPENROUTER_MODEL=
DEEPSEEK_MODEL=
VOLCENGINE_MODEL=
DASHSCOPE_MODEL=
MOONSHOT_MODEL=
ZHIPU_MODEL=
BAIDU_MODEL=
XAI_MODEL=
GROQ_MODEL=
MISTRAL_MODEL=
TOGETHER_MODEL=
SILICONFLOW_MODEL=
```

如果页面请求的模型不在当前供应商可用列表中，服务端会回退到环境变量默认模型；如果默认模型也不可用，则回退到该供应商列表里的第一个模型。

## 豆包模型白名单

豆包 / 火山方舟的模型列表可能包含大量非文本聊天模型。当前项目会过滤图片、视频、语音、Embedding、OCR、Rerank 等非聊天模型。

如果只想保留已经开通的文本聊天模型，可以用白名单进一步限制：

```env
VOLCENGINE_MODEL=doubao-seed-2-0-mini-260428
VOLCENGINE_ALLOWED_MODELS=doubao-seed-2-0-mini-260428,doubao-seed-2-0-mini-260215,doubao-seed-1-8-251228
```

如果 Key 所属账号没有开通某个模型，调用时仍会失败。需要在火山方舟控制台开通对应模型，或把它从 `VOLCENGINE_ALLOWED_MODELS` 中移除。

## RAG 检索模型配置

聊天模型只负责生成回答，RAG 检索需要单独配置 Embedding 模型。

项目根目录提供了专门模板：

```txt
.env.rag.example
```

可以把其中内容复制到 `.env.local`，再填写自己的 Key。

豆包 / 火山方舟推荐：

```env
AI_EMBEDDING_PROVIDER=volcengine
AI_EMBEDDING_ENDPOINT=multimodal
AI_EMBEDDING_MODEL=doubao-embedding-vision-251215
AI_EMBEDDING_DIMENSIONS=1024
AI_EMBEDDING_SPARSE_ENABLED=true
AI_EMBEDDING_API_KEY=
RAG_INDEX_PATH=rag-index.json
```

如果 `AI_EMBEDDING_API_KEY` 为空，会回退使用 `ARK_API_KEY` 或 `VOLCENGINE_API_KEY`。官方 OpenAI SDK 示例使用的是 `ARK_API_KEY`；如果聊天模型 Key 和向量模型 Key 不同，建议把向量 Key 单独填到 `AI_EMBEDDING_API_KEY`。不要把 `Doubao-Seed-2.0-mini` 或 `Doubao-Seed-1.8` 填到 `AI_EMBEDDING_MODEL`，它们是聊天模型，不是向量模型。

当前火山方舟向量实现调用多模态向量化接口，并按文档开启稀疏向量：

```txt
POST https://ark.cn-beijing.volces.com/api/v3/embeddings/multimodal
```

如果控制台提供的是接入点 ID，也可以把 `AI_EMBEDDING_MODEL` 改成对应 `ep-...`。

生成本地 JSON 向量索引：

```bash
npm run rag:build
```

详细说明见：

```txt
docs/local-json-rag.md
```

## 更换 Key

1. 修改 `.env.local` 中对应供应商的 `*_API_KEY`。
2. 如果换了模型，同时修改对应的 `*_MODEL` 或供应商白名单。
3. 重启本地开发服务。
4. 刷新页面，供应商和模型列表会重新从 `/api/ai/providers` 获取。

## 页面模型偏好

用户在页面上选择过的供应商和模型会保存在浏览器 `localStorage`：

```txt
ai-widget:model-preference:v1
```

刷新页面后，前端会读取这个偏好，并和服务端返回的可用列表做匹配：

- 偏好供应商和模型仍可用：恢复上次选择。
- 偏好供应商可用但模型不可用：回退到该供应商第一个模型。
- 偏好供应商不可用：回退到第一个已配置供应商。
- 服务端没有任何 Key：不写入偏好，页面显示未配置状态。

## 常见错误

Key 无效：检查 Key 是否复制完整、是否属于对应供应商、是否已经过期。

模型未开通：在供应商控制台开通模型服务，或改用已开通模型。

权限不足：检查账号、项目、地域、服务授权是否匹配。豆包 / 火山方舟尤其需要确认方舟控制台模型已激活。

额度不足：检查账户余额、免费额度、计费开关和组织限额。

请求频率过高：等待一段时间后重试，或在服务端增加限流和队列。

请求超时：当前上游请求有超时保护。上下文过长、供应商响应慢或网络不稳定时可能触发。

## 安全边界

当前方案保护的是 API Key，不是免费额度。公开网站中任何访客都可以通过页面调用站长配置的模型，因此后续公开部署前应补充：

- 站点级请求限流。
- 来源校验。
- 单次上下文长度和输出长度限制。
- 失败日志和成本监控。
- 必要时增加登录或验证码。

当前项目已经内置基础防刷配置：

```env
AI_RATE_LIMIT_WINDOW_MS=60000
AI_RATE_LIMIT_MAX_REQUESTS=10
AI_GLOBAL_RATE_LIMIT_WINDOW_MS=60000
AI_GLOBAL_RATE_LIMIT_MAX_REQUESTS=60
AI_MAX_CONCURRENT_REQUESTS_PER_IP=2
AI_MAX_GLOBAL_CONCURRENT_REQUESTS=8
AI_MAX_REQUEST_BODY_BYTES=4096
```

这些限制是进程内内存方案，适合本地开发和单实例个人站。多实例或高流量部署时，应换成 Redis、Upstash、Vercel KV 或网关级限流。

上下文预算也可以通过环境变量控制：

```env
AI_MAX_CONTEXT_LENGTH=18000
AI_MAX_SECTION_LENGTH=6000
AI_CONTEXT_RELEVANT_CHUNK_LIMIT=8
AI_CONTEXT_CHUNK_SIZE=900
```

默认策略会保留页面元信息，并只从长正文中提取和用户问题相关的片段，减少 token 成本和恶意刷上下文的消耗。

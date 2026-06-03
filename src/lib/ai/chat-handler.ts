import { generateAnswerStream } from '@/lib/ai';
import { getProviderOption, normalizeModel } from '@/lib/ai/config';
import { getAiPageContext } from '@/lib/ai/context';
import { getPublicAiErrorMessage } from '@/lib/ai/errors';
import { retrieveRelevantChunks } from '@/lib/ai/retrieval';
import {
  RequestBodyTooLargeError,
  acquireAiRequestSlot,
  checkGlobalRateLimit,
  checkRateLimit,
  getClientIp,
  getRateLimitHeaders,
  readLimitedJson,
  validateRequestOrigin,
  withStreamFinalizer,
} from '@/lib/ai/security';
import { createSourceMetadataHeader, getSourceMetadataHeaderName } from '@/lib/ai/sources';
import { createAiRequestId, getErrorType, hashClientIp, logAiTelemetry } from '@/lib/ai/telemetry';

const MAX_QUESTION_LENGTH = 1000;

type HandleAiChatRequestInput = {
  request: Request;
  route: string;
  rateLimitScope: string;
  forcedPathname?: string;
};

function readStringField(payload: unknown, field: string) {
  if (typeof payload !== 'object' || payload === null) {
    return undefined;
  }

  const value = (payload as Record<string, unknown>)[field];

  return typeof value === 'string' ? value.trim() : undefined;
}

function readBooleanField(payload: unknown, field: string) {
  if (typeof payload !== 'object' || payload === null) {
    return undefined;
  }

  const value = (payload as Record<string, unknown>)[field];

  return typeof value === 'boolean' ? value : undefined;
}

export async function handleAiChatRequest({
  request,
  route,
  rateLimitScope,
  forcedPathname,
}: HandleAiChatRequestInput) {
  const requestId = createAiRequestId();
  const startedAt = Date.now();
  const clientIp = getClientIp(request);
  const ipHash = hashClientIp(clientIp);

  if (!validateRequestOrigin(request)) {
    logAiTelemetry({
      requestId,
      route,
      status: 'blocked',
      durationMs: Date.now() - startedAt,
      ipHash,
      httpStatus: 403,
      reason: 'origin',
    });

    return Response.json({ error: '请求来源不被允许。' }, { status: 403 });
  }

  const rateLimit = checkRateLimit(`${rateLimitScope}:${clientIp}`);

  if (!rateLimit.allowed) {
    logAiTelemetry({
      requestId,
      route,
      status: 'rate_limited',
      durationMs: Date.now() - startedAt,
      ipHash,
      httpStatus: 429,
      reason: 'client_rate_limit',
    });

    return Response.json(
      { error: '请求过于频繁，请稍后再试。' },
      {
        status: 429,
        headers: getRateLimitHeaders(rateLimit),
      }
    );
  }

  const globalRateLimit = checkGlobalRateLimit(rateLimitScope);

  if (!globalRateLimit.allowed) {
    logAiTelemetry({
      requestId,
      route,
      status: 'rate_limited',
      durationMs: Date.now() - startedAt,
      ipHash,
      httpStatus: 429,
      reason: 'global_rate_limit',
    });

    return Response.json(
      { error: 'AI 服务当前请求较多，请稍后再试。' },
      {
        status: 429,
        headers: getRateLimitHeaders(globalRateLimit),
      }
    );
  }

  let payload: unknown;

  try {
    payload = await readLimitedJson(request);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      logAiTelemetry({
        requestId,
        route,
        status: 'bad_request',
        durationMs: Date.now() - startedAt,
        ipHash,
        httpStatus: 413,
        reason: 'body_too_large',
      });

      return Response.json({ error: error.message }, { status: 413 });
    }

    logAiTelemetry({
      requestId,
      route,
      status: 'bad_request',
      durationMs: Date.now() - startedAt,
      ipHash,
      httpStatus: 400,
      reason: 'invalid_json',
      errorType: getErrorType(error),
    });

    return Response.json({ error: '请求体必须是 JSON。' }, { status: 400 });
  }

  const question = readStringField(payload, 'question') ?? '';
  const pathname = forcedPathname ?? readStringField(payload, 'pathname') ?? '/';
  const requestedProvider = readStringField(payload, 'provider');
  const requestedModel = readStringField(payload, 'model');
  const enableSemanticRetrieval = readBooleanField(payload, 'enableSemanticRetrieval') ?? false;

  if (!question) {
    logAiTelemetry({
      requestId,
      route,
      status: 'bad_request',
      durationMs: Date.now() - startedAt,
      ipHash,
      pathname,
      questionLength: 0,
      httpStatus: 400,
      reason: 'empty_question',
    });

    return Response.json({ error: '问题不能为空。' }, { status: 400 });
  }

  if (question.length > MAX_QUESTION_LENGTH) {
    logAiTelemetry({
      requestId,
      route,
      status: 'bad_request',
      durationMs: Date.now() - startedAt,
      ipHash,
      pathname,
      questionLength: question.length,
      httpStatus: 400,
      reason: 'question_too_long',
    });

    return Response.json(
      { error: `问题过长，请控制在 ${MAX_QUESTION_LENGTH} 个字符以内。` },
      { status: 400 }
    );
  }

  let context;

  try {
    context = getAiPageContext(pathname);
  } catch {
    logAiTelemetry({
      requestId,
      route,
      status: 'not_found',
      durationMs: Date.now() - startedAt,
      ipHash,
      pathname,
      questionLength: question.length,
      httpStatus: 404,
      reason: 'context_not_found',
    });

    return Response.json({ error: '未找到当前页面可用的上下文。' }, { status: 404 });
  }

  const provider = getProviderOption(requestedProvider);
  const model = normalizeModel(provider, requestedModel);
  const retrieval = await retrieveRelevantChunks({
    question,
    pathname: context.path,
    context,
    semanticEnabled: enableSemanticRetrieval,
  });
  const requestSlot = acquireAiRequestSlot(`${rateLimitScope}:${clientIp}`);

  if (!requestSlot.allowed) {
    logAiTelemetry({
      requestId,
      route,
      status: 'concurrency_limited',
      durationMs: Date.now() - startedAt,
      ipHash,
      provider: provider.id,
      model,
      pageKind: context.kind,
      pathname: context.path,
      questionLength: question.length,
      contextLength: retrieval.contextLength,
      retrievalMode: retrieval.mode,
      retrievalHitCount: retrieval.hitCount,
      retrievalTopScore: retrieval.topScore,
      retrievalSourceCount: retrieval.sourceCount,
      httpStatus: 429,
      reason: requestSlot.reason === 'global' ? 'global_concurrency' : 'client_concurrency',
    });

    return Response.json(
      {
        error:
          requestSlot.reason === 'global'
            ? 'AI 服务当前并发请求较多，请稍后再试。'
            : '当前浏览器同时生成的回答过多，请先等待已有回答结束。',
      },
      {
        status: 429,
        headers: {
          'Retry-After': '10',
          'X-AI-Concurrency-Limit': String(requestSlot.limit),
          'X-AI-Concurrency-Active': String(requestSlot.active),
        },
      }
    );
  }

  try {
    const result = await generateAnswerStream({
      provider: provider.id,
      model,
      question,
      context,
      retrieval: {
        mode: retrieval.mode,
        chunks: retrieval.chunks,
      },
    });
    let loggedCompletion = false;
    const logCompletion = (status: 'success' | 'error', reason?: string) => {
      if (loggedCompletion) {
        return;
      }

      loggedCompletion = true;
      logAiTelemetry({
        requestId,
        route,
        status,
        durationMs: Date.now() - startedAt,
        ipHash,
        provider: result.provider,
        model: result.model,
        pageKind: context.kind,
        pathname: context.path,
        questionLength: question.length,
        contextLength: retrieval.contextLength,
        retrievalMode: retrieval.mode,
        retrievalHitCount: retrieval.hitCount,
        retrievalTopScore: retrieval.topScore,
        retrievalSourceCount: retrieval.sourceCount,
        httpStatus: status === 'success' ? 200 : 499,
        reason,
      });
    };

    return new Response(
      withStreamFinalizer(result.stream, (reason) => {
        requestSlot.release();
        logCompletion(reason === 'complete' ? 'success' : 'error', reason);
      }),
      {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store, no-transform',
          'X-RateLimit-Limit': String(rateLimit.limit),
          'X-RateLimit-Remaining': String(rateLimit.remaining),
          'X-RateLimit-Reset': String(rateLimit.resetAt),
          'X-AI-Provider': result.provider,
          'X-AI-Model': result.model,
          'X-AI-Context-Title': encodeURIComponent(context.title),
          'X-AI-Context-Kind': context.kind,
          'X-AI-Request-Id': requestId,
          [getSourceMetadataHeaderName()]: createSourceMetadataHeader(retrieval),
        },
      }
    );
  } catch (error) {
    requestSlot.release();
    logAiTelemetry({
      requestId,
      route,
      status: 'error',
      durationMs: Date.now() - startedAt,
      ipHash,
      provider: provider.id,
      model,
      pageKind: context.kind,
      pathname: context.path,
      questionLength: question.length,
      contextLength: retrieval.contextLength,
      retrievalMode: retrieval.mode,
      retrievalHitCount: retrieval.hitCount,
      retrievalTopScore: retrieval.topScore,
      retrievalSourceCount: retrieval.sourceCount,
      httpStatus: 502,
      errorType: getErrorType(error),
    });

    return Response.json({ error: getPublicAiErrorMessage(error) }, { status: 502 });
  }
}

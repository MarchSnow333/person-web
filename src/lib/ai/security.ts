const RATE_LIMIT_WINDOW_MS = getPositiveInteger(process.env.AI_RATE_LIMIT_WINDOW_MS, 60_000);
const RATE_LIMIT_MAX_REQUESTS = getPositiveInteger(process.env.AI_RATE_LIMIT_MAX_REQUESTS, 10);
const GLOBAL_RATE_LIMIT_WINDOW_MS = getPositiveInteger(
  process.env.AI_GLOBAL_RATE_LIMIT_WINDOW_MS,
  RATE_LIMIT_WINDOW_MS
);
const GLOBAL_RATE_LIMIT_MAX_REQUESTS = getPositiveInteger(process.env.AI_GLOBAL_RATE_LIMIT_MAX_REQUESTS, 60);
const MAX_CONCURRENT_REQUESTS_PER_IP = getPositiveInteger(process.env.AI_MAX_CONCURRENT_REQUESTS_PER_IP, 2);
const MAX_GLOBAL_CONCURRENT_REQUESTS = getPositiveInteger(process.env.AI_MAX_GLOBAL_CONCURRENT_REQUESTS, 8);
const MAX_REQUEST_BODY_BYTES = getPositiveInteger(process.env.AI_MAX_REQUEST_BODY_BYTES, 4096);
const RATE_LIMIT_STORE_MAX_SIZE = 500;

type RateLimitEntry = {
  count: number;
  resetAt: number;
};

type RateLimitOptions = {
  windowMs?: number;
  maxRequests?: number;
};

type AcquiredRequestSlot = {
  allowed: true;
  release: () => void;
};

type RejectedRequestSlot = {
  allowed: false;
  reason: 'client' | 'global';
  active: number;
  limit: number;
};

const rateLimitStore = new Map<string, RateLimitEntry>();
const concurrentRequestsByKey = new Map<string, number>();
let globalConcurrentRequests = 0;

function getPositiveInteger(value: string | undefined, fallback: number) {
  const parsedValue = Number(value);

  if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
    return fallback;
  }

  return Math.floor(parsedValue);
}

function getHeaderValue(headers: Headers, name: string) {
  return headers.get(name)?.trim() || '';
}

function parseAllowedOrigins() {
  return (process.env.AI_ALLOWED_ORIGINS || process.env.AI_SITE_URL || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function getOriginFromUrl(url: string) {
  if (!url) {
    return '';
  }

  try {
    return new URL(url).origin.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function getClientIp(request: Request) {
  const headers = request.headers;
  const forwardedFor = getHeaderValue(headers, 'x-forwarded-for');

  if (forwardedFor) {
    return forwardedFor.split(',')[0]?.trim() || 'unknown';
  }

  return (
    getHeaderValue(headers, 'x-real-ip') ||
    getHeaderValue(headers, 'cf-connecting-ip') ||
    'unknown'
  );
}

export function validateRequestOrigin(request: Request) {
  if (process.env.NODE_ENV !== 'production') {
    return true;
  }

  const allowedOrigins = parseAllowedOrigins();

  if (allowedOrigins.length === 0) {
    return true;
  }

  const origin = getHeaderValue(request.headers, 'origin').replace(/\/+$/, '');
  const referer = getHeaderValue(request.headers, 'referer');
  const refererOrigin = getOriginFromUrl(referer);

  return allowedOrigins.includes(origin) || allowedOrigins.includes(refererOrigin);
}

export function checkRateLimit(key: string, options: RateLimitOptions = {}) {
  const now = Date.now();
  const windowMs = options.windowMs ?? RATE_LIMIT_WINDOW_MS;
  const maxRequests = options.maxRequests ?? RATE_LIMIT_MAX_REQUESTS;
  const current = rateLimitStore.get(key);

  if (!current || current.resetAt <= now) {
    rateLimitStore.set(key, {
      count: 1,
      resetAt: now + windowMs,
    });
    pruneRateLimitStore(now);

    return {
      allowed: true,
      limit: maxRequests,
      remaining: maxRequests - 1,
      resetAt: now + windowMs,
    };
  }

  if (current.count >= maxRequests) {
    return {
      allowed: false,
      limit: maxRequests,
      remaining: 0,
      resetAt: current.resetAt,
    };
  }

  current.count += 1;

  return {
    allowed: true,
    limit: maxRequests,
    remaining: maxRequests - current.count,
    resetAt: current.resetAt,
  };
}

export function checkGlobalRateLimit(scope: string) {
  return checkRateLimit(`global:${scope}`, {
    windowMs: GLOBAL_RATE_LIMIT_WINDOW_MS,
    maxRequests: GLOBAL_RATE_LIMIT_MAX_REQUESTS,
  });
}

export function getRateLimitHeaders(rateLimit: ReturnType<typeof checkRateLimit>) {
  return {
    'Retry-After': String(Math.max(1, Math.ceil((rateLimit.resetAt - Date.now()) / 1000))),
    'X-RateLimit-Limit': String(rateLimit.limit),
    'X-RateLimit-Remaining': String(rateLimit.remaining),
    'X-RateLimit-Reset': String(rateLimit.resetAt),
  };
}

export function acquireAiRequestSlot(key: string): AcquiredRequestSlot | RejectedRequestSlot {
  const currentClientRequests = concurrentRequestsByKey.get(key) ?? 0;

  if (globalConcurrentRequests >= MAX_GLOBAL_CONCURRENT_REQUESTS) {
    return {
      allowed: false,
      reason: 'global',
      active: globalConcurrentRequests,
      limit: MAX_GLOBAL_CONCURRENT_REQUESTS,
    };
  }

  if (currentClientRequests >= MAX_CONCURRENT_REQUESTS_PER_IP) {
    return {
      allowed: false,
      reason: 'client',
      active: currentClientRequests,
      limit: MAX_CONCURRENT_REQUESTS_PER_IP,
    };
  }

  globalConcurrentRequests += 1;
  concurrentRequestsByKey.set(key, currentClientRequests + 1);

  let released = false;

  return {
    allowed: true,
    release: () => {
      if (released) {
        return;
      }

      released = true;
      globalConcurrentRequests = Math.max(0, globalConcurrentRequests - 1);

      const nextClientRequests = Math.max(0, (concurrentRequestsByKey.get(key) ?? 1) - 1);

      if (nextClientRequests === 0) {
        concurrentRequestsByKey.delete(key);
      } else {
        concurrentRequestsByKey.set(key, nextClientRequests);
      }
    },
  };
}

export class RequestBodyTooLargeError extends Error {
  constructor(public maxBytes: number) {
    super(`请求体不能超过 ${maxBytes} 字节。`);
    this.name = 'RequestBodyTooLargeError';
  }
}

export async function readLimitedJson(request: Request, maxBytes = MAX_REQUEST_BODY_BYTES) {
  const contentLength = Number(getHeaderValue(request.headers, 'content-length'));

  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new RequestBodyTooLargeError(maxBytes);
  }

  if (!request.body) {
    return null;
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      totalBytes += value.byteLength;

      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new RequestBodyTooLargeError(maxBytes);
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;

  chunks.forEach((chunk) => {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  });

  return JSON.parse(new TextDecoder().decode(body));
}

type StreamFinalizerReason = 'complete' | 'cancel' | 'error';

export function withStreamFinalizer(
  stream: ReadableStream<Uint8Array>,
  finalizer: (reason: StreamFinalizerReason) => void
) {
  const reader = stream.getReader();
  let finalized = false;
  let readerReleased = false;

  const finalize = (reason: StreamFinalizerReason) => {
    if (!finalized) {
      finalized = true;
      finalizer(reason);
    }
  };

  const releaseReader = () => {
    if (!readerReleased) {
      readerReleased = true;
      reader.releaseLock();
    }
  };

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();

        if (done) {
          controller.close();
          finalize('complete');
          releaseReader();
          return;
        }

        controller.enqueue(value);
      } catch (error) {
        finalize('error');
        releaseReader();
        controller.error(error);
      }
    },
    async cancel(reason) {
      try {
        await reader.cancel(reason);
      } finally {
        finalize('cancel');
        releaseReader();
      }
    },
  });
}

function pruneRateLimitStore(now: number) {
  if (rateLimitStore.size <= RATE_LIMIT_STORE_MAX_SIZE) {
    return;
  }

  for (const [key, entry] of rateLimitStore.entries()) {
    if (entry.resetAt <= now || rateLimitStore.size > RATE_LIMIT_STORE_MAX_SIZE) {
      rateLimitStore.delete(key);
    }
  }
}

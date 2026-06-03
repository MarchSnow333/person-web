import { createHash, randomUUID } from 'crypto';
import type { AiContextKind, AiProviderId } from './types';

type AiTelemetryStatus =
  | 'blocked'
  | 'bad_request'
  | 'not_found'
  | 'rate_limited'
  | 'concurrency_limited'
  | 'success'
  | 'error';

type AiTelemetryEvent = {
  requestId: string;
  route: string;
  status: AiTelemetryStatus;
  durationMs: number;
  ipHash: string;
  provider?: AiProviderId;
  model?: string;
  pageKind?: AiContextKind;
  pathname?: string;
  questionLength?: number;
  contextLength?: number;
  retrievalMode?: string;
  retrievalHitCount?: number;
  retrievalTopScore?: number;
  retrievalSourceCount?: number;
  httpStatus?: number;
  reason?: string;
  errorType?: string;
};

const TELEMETRY_ENABLED = process.env.AI_TELEMETRY_ENABLED !== 'false';
const TELEMETRY_SALT = process.env.AI_TELEMETRY_SALT || process.env.AI_SITE_NAME || 'person-web';

export function createAiRequestId() {
  return randomUUID();
}

export function hashClientIp(ip: string) {
  return createHash('sha256')
    .update(`${TELEMETRY_SALT}:${ip}`)
    .digest('hex')
    .slice(0, 16);
}

export function getErrorType(error: unknown) {
  if (error instanceof Error) {
    return error.name || 'Error';
  }

  return typeof error;
}

export function logAiTelemetry(event: AiTelemetryEvent) {
  if (!TELEMETRY_ENABLED) {
    return;
  }

  console.info('[ai-telemetry]', JSON.stringify({
    ...event,
    timestamp: new Date().toISOString(),
  }));
}

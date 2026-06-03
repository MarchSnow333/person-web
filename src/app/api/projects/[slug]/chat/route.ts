import { handleAiChatRequest } from '@/lib/ai/chat-handler';
import { getClientIp } from '@/lib/ai/security';
import { createAiRequestId, hashClientIp, logAiTelemetry } from '@/lib/ai/telemetry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isSafeSlug(slug: string) {
  return /^[a-z0-9][a-z0-9-]*$/i.test(slug);
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;

  if (!isSafeSlug(slug)) {
    const startedAt = Date.now();
    const requestId = createAiRequestId();

    logAiTelemetry({
      requestId,
      route: '/api/projects/[slug]/chat',
      status: 'bad_request',
      durationMs: Date.now() - startedAt,
      ipHash: hashClientIp(getClientIp(request)),
      pathname: `/projects/${slug}`,
      httpStatus: 400,
      reason: 'invalid_slug',
    });

    return Response.json({ error: '项目标识无效。' }, { status: 400 });
  }

  return handleAiChatRequest({
    request,
    route: '/api/projects/[slug]/chat',
    rateLimitScope: 'project-chat',
    forcedPathname: `/projects/${slug}`,
  });
}

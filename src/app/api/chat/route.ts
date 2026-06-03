import { handleAiChatRequest } from '@/lib/ai/chat-handler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  return handleAiChatRequest({
    request,
    route: '/api/chat',
    rateLimitScope: 'chat',
  });
}

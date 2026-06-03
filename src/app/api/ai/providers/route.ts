import { getConfiguredProviderOptionsWithDiscoveredModels } from '@/lib/ai/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json(
    {
      providers: await getConfiguredProviderOptionsWithDiscoveredModels(),
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}

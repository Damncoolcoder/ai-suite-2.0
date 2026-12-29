import { NextResponse } from 'next/server';
import { getProviderStatus } from '@/lib/ai-router';
import { resolveServerKey } from '@/lib/byok';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const geminiApiKey = resolveServerKey(req, 'x-gemini-api-key', 'GEMINI_API_KEY');
    const openaiApiKey = resolveServerKey(req, 'x-openai-api-key', 'OPENAI_API_KEY');
    const status = await getProviderStatus({ geminiApiKey, openaiApiKey });
    return NextResponse.json(status);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to inspect provider status';
    return NextResponse.json(
      {
        gemini: { configured: false, defaultModel: 'gemini-3.5-flash' },
        openai: { configured: false, defaultModel: 'gpt-4o-mini' },
        ollama: { reachable: false, models: [] },
        spring: { reachable: false, url: process.env.SPRING_BACKEND_URL || 'http://127.0.0.1:8085' },
        activeDefault: 'none',
        error: message,
      },
      { status: 200 }
    );
  }
}

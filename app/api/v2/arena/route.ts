import { NextResponse } from 'next/server';
import { z } from 'zod';
import { generateText } from '@/lib/ai-router';
import { resolveServerKey } from '@/lib/byok';
import type { ProviderId } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ProviderSchema = z.enum(['auto', 'gemini', 'openai', 'ollama', 'spring']);

const SideSchema = z.object({
  provider: ProviderSchema,
  model: z.string().min(1),
  systemPrompt: z.string().optional(),
});

const ArenaRequestSchema = z.object({
  prompt: z.string().trim().min(1, 'Prompt is required'),
  left: SideSchema,
  right: SideSchema,
});

interface ArenaSideResult {
  text?: string;
  error?: string;
  provider: string;
  model: string;
  latencyMs: number;
  charsPerSec: number;
}

async function runArenaSide(
  prompt: string,
  side: { provider: ProviderId; model: string; systemPrompt?: string },
  keys: { geminiApiKey?: string; openaiApiKey?: string }
): Promise<ArenaSideResult> {
  const started = Date.now();
  try {
    const result = await generateText({
      messages: [{ role: 'user', content: prompt }],
      systemPrompt: side.systemPrompt?.trim() || undefined,
      provider: side.provider,
      model: side.model,
      temperature: 0.65,
      geminiApiKey: keys.geminiApiKey,
      openaiApiKey: keys.openaiApiKey,
    });

    const elapsed = Math.max(1, result.latencyMs || Date.now() - started);
    const charsPerSec = Number((result.text.length / (elapsed / 1000)).toFixed(1));

    return {
      text: result.text,
      provider: result.provider,
      model: result.model,
      latencyMs: elapsed,
      charsPerSec,
    };
  } catch (err) {
    const elapsed = Math.max(1, Date.now() - started);
    return {
      error: err instanceof Error ? err.message : 'Model generation failed',
      provider: side.provider,
      model: side.model,
      latencyMs: elapsed,
      charsPerSec: 0,
    };
  }
}

export async function POST(req: Request) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = ArenaRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return NextResponse.json(
        { error: issue ? `${issue.path.join('.') || 'request'}: ${issue.message}` : 'Invalid arena request' },
        { status: 400 }
      );
    }

    const { prompt, left, right } = parsed.data;
    const geminiApiKey = resolveServerKey(req, 'x-gemini-api-key', 'GEMINI_API_KEY');
    const openaiApiKey = resolveServerKey(req, 'x-openai-api-key', 'OPENAI_API_KEY');
    const keys = { geminiApiKey, openaiApiKey };

    const [leftSettled, rightSettled] = await Promise.allSettled([
      runArenaSide(prompt, left, keys),
      runArenaSide(prompt, right, keys),
    ]);

    const leftResult: ArenaSideResult =
      leftSettled.status === 'fulfilled'
        ? leftSettled.value
        : {
            error:
              leftSettled.reason instanceof Error
                ? leftSettled.reason.message
                : String(leftSettled.reason),
            provider: left.provider,
            model: left.model,
            latencyMs: 0,
            charsPerSec: 0,
          };

    const rightResult: ArenaSideResult =
      rightSettled.status === 'fulfilled'
        ? rightSettled.value
        : {
            error:
              rightSettled.reason instanceof Error
                ? rightSettled.reason.message
                : String(rightSettled.reason),
            provider: right.provider,
            model: right.model,
            latencyMs: 0,
            charsPerSec: 0,
          };

    return NextResponse.json({
      left: leftResult,
      right: rightResult,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Arena comparison failed';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

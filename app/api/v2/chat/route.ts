import { NextResponse } from 'next/server';
import { z } from 'zod';
import { generateText, streamTextSSE, type RouterMessage } from '@/lib/ai-router';
import { resolveServerKey } from '@/lib/byok';
import type { ProviderId } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ProviderSchema = z.enum(['auto', 'gemini', 'openai', 'ollama', 'spring']);

const MessageSchema = z.object({
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string().default(''),
  imageDataUrl: z.string().optional(),
});

const ChatRequestSchema = z.object({
  messages: z.array(MessageSchema).min(1, 'At least one message is required'),
  systemPrompt: z.string().optional(),
  provider: ProviderSchema.optional(),
  model: z.string().optional(),
  temperature: z.number().min(0).max(2).optional(),
  stream: z.boolean().optional(),
  mode: z.enum(['conversation', 'code']).optional(),
});

const CODE_SYSTEM_PROMPT = `You are an elite Staff Software Engineer inside AI Suite 2.0 Code Studio.
Rules:
1. Write clean, modern, production-ready code with strong typing, edge-case handling, and zero placeholders or TODO stubs.
2. Always format code inside fenced Markdown blocks with explicit language tags (e.g. \`\`\`typescript, \`\`\`python, \`\`\`tsx, \`\`\`html).
3. Whenever the user asks for a web UI, landing page, dashboard, game, calculator, visualization, or any HTML/CSS/JS frontend prototype, output a SINGLE self-contained \`\`\`html fenced code block containing complete <!DOCTYPE html>, inline <style>, and inline <script> with polished modern styling and zero broken external dependencies so the Live Sandbox Preview renders immediately.
4. Keep prose concise: briefly state key architectural choices or how to run/use the solution.`;

export async function POST(req: Request) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = ChatRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return NextResponse.json(
        { error: issue ? `${issue.path.join('.') || 'request'}: ${issue.message}` : 'Invalid request payload' },
        { status: 400 }
      );
    }

    const { messages, systemPrompt, provider, model, temperature, stream, mode } = parsed.data;

    const sanitizedMessages: RouterMessage[] = messages
      .filter((m) => m.content.trim().length > 0 || Boolean(m.imageDataUrl))
      .map((m) => ({
        role: m.role,
        content: m.content,
        ...(m.imageDataUrl ? { imageDataUrl: m.imageDataUrl } : {}),
      }));

    if (sanitizedMessages.length === 0) {
      return NextResponse.json({ error: 'Messages cannot be empty' }, { status: 400 });
    }

    const trimmedSystemPrompt = systemPrompt?.trim();
    const effectiveSystemPrompt =
      trimmedSystemPrompt || (mode === 'code' ? CODE_SYSTEM_PROMPT : undefined);

    const geminiApiKey = resolveServerKey(req, 'x-gemini-api-key', 'GEMINI_API_KEY');
    const openaiApiKey = resolveServerKey(req, 'x-openai-api-key', 'OPENAI_API_KEY');

    const routerOptions = {
      messages: sanitizedMessages,
      systemPrompt: effectiveSystemPrompt,
      provider: provider as ProviderId | undefined,
      model,
      temperature,
      geminiApiKey,
      openaiApiKey,
    };

    if (stream !== false) {
      const readable = streamTextSSE(routerOptions);
      return new Response(readable, {
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        },
      });
    }

    const result = await generateText(routerOptions);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Chat generation failed';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

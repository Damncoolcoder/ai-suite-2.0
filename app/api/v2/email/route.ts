import { NextResponse } from 'next/server';
import { z } from 'zod';
import { extractJsonFromText, generateText } from '@/lib/ai-router';
import { resolveServerKey } from '@/lib/byok';
import type { ProviderId } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ProviderSchema = z.enum(['auto', 'gemini', 'openai', 'ollama', 'spring']);

const EmailRequestSchema = z.object({
  prompt: z.string().trim().min(1, 'Email prompt is required'),
  tone: z.string().optional(),
  length: z.string().optional(),
  recipient: z.string().optional(),
  provider: ProviderSchema.optional(),
  model: z.string().optional(),
});

const EmailJsonSchema = z.object({
  subject: z.string().optional(),
  body: z.string().optional(),
  followUpIdeas: z.array(z.string()).optional(),
});

export async function POST(req: Request) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = EmailRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return NextResponse.json(
        { error: issue ? `${issue.path.join('.') || 'request'}: ${issue.message}` : 'Invalid email request' },
        { status: 400 }
      );
    }

    const { prompt, tone, length, recipient, provider, model } = parsed.data;
    const effectiveTone = (tone || 'Professional').trim();
    const effectiveLength = (length || 'Medium').trim();
    const effectiveRecipient = (recipient || '').trim();

    const userMessage = `Draft an email with the following specifications:
- Goal / Instructions: ${prompt}
- Tone: ${effectiveTone}
- Target Length: ${effectiveLength}
${effectiveRecipient ? `- Recipient: ${effectiveRecipient}` : ''}

Return ONLY a valid JSON object matching this exact schema:
{
  "subject": "Clear, compelling email subject line",
  "body": "Complete ready-to-send email body with appropriate greeting, well-spaced paragraphs (using \\n\\n), and sign-off.",
  "followUpIdeas": [
    "Short actionable follow-up suggestion #1",
    "Short actionable follow-up suggestion #2",
    "Short actionable follow-up suggestion #3"
  ]
}`;

    const geminiApiKey = resolveServerKey(req, 'x-gemini-api-key', 'GEMINI_API_KEY');
    const openaiApiKey = resolveServerKey(req, 'x-openai-api-key', 'OPENAI_API_KEY');

    const result = await generateText({
      messages: [{ role: 'user', content: userMessage }],
      systemPrompt:
        'You are an executive communications writer. Output strictly valid JSON with polished, natural, human-sounding email copy.',
      provider: provider as ProviderId | undefined,
      model,
      temperature: 0.6,
      jsonMode: true,
      geminiApiKey,
      openaiApiKey,
    });

    let subject = 'Follow-up';
    let body = '';
    let followUpIdeas: string[] = [];

    try {
      const rawJson = extractJsonFromText<unknown>(result.text);
      const validated = EmailJsonSchema.safeParse(rawJson);
      if (validated.success) {
        subject = (validated.data.subject || '').trim() || 'Follow-up';
        body = (validated.data.body || '').trim();
        followUpIdeas = (validated.data.followUpIdeas || [])
          .map((idea) => idea.trim())
          .filter(Boolean);
      }
    } catch {
      // Fallback extraction if model returned plain text
      const subjectMatch = result.text.match(/^Subject:\s*(.+)$/im);
      if (subjectMatch) {
        subject = subjectMatch[1].trim();
        body = result.text.replace(/^Subject:\s*.+$/im, '').trim();
      } else {
        body = result.text.trim();
      }
    }

    if (!body) {
      body = result.text.trim();
    }

    if (followUpIdeas.length === 0) {
      followUpIdeas = [
        'Send a brief 2-sentence bump if there is no reply in 3 business days.',
        'Attach a quick 1-page summary or calendar link to reduce friction.',
        'Follow up with a concrete proposed time slot for a 15-minute sync.',
      ];
    }

    return NextResponse.json({
      subject,
      body,
      followUpIdeas,
      provider: result.provider,
      model: result.model,
      latencyMs: result.latencyMs,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Email generation failed';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

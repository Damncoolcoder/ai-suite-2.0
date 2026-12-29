import { NextResponse } from 'next/server';
import { z } from 'zod';
import { extractJsonFromText, generateText } from '@/lib/ai-router';
import { resolveServerKey } from '@/lib/byok';
import type { ProviderId, QuizQuestionV2 } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ProviderSchema = z.enum(['auto', 'gemini', 'openai', 'ollama', 'spring']);

const QuizRequestSchema = z.object({
  topic: z.string().optional(),
  sourceText: z.string().optional(),
  youtubeUrl: z.string().optional(),
  language: z.string().optional().default('English'),
  count: z.coerce.number().optional().default(5),
  difficulty: z.string().optional().default('intermediate'),
  provider: ProviderSchema.optional(),
  model: z.string().optional(),
});

const RawQuestionSchema = z.object({
  question: z.string().min(3),
  options: z.array(z.union([z.string(), z.number()])).min(2),
  correct: z.union([z.number(), z.string()]),
  hint: z.string().optional(),
  explanation: z.string().optional(),
  subtopic: z.string().optional(),
});

const StrictQuizQuestionSchema = z.object({
  question: z.string().min(3),
  options: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1), z.string().min(1)]),
  correct: z.number().int().min(0).max(3),
  hint: z.string().min(1),
  explanation: z.string().min(1),
  subtopic: z.string().min(1),
});

function extractYouTubeId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && ['embed', 'shorts', 'live'].includes(parts[0])) {
        return /^[a-zA-Z0-9_-]{11}$/.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function decodeEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => {
      const c = Number(n);
      return Number.isFinite(c) ? String.fromCharCode(c) : '';
    });
}

async function fetchYouTubeCaptions(url: string): Promise<{ title: string; text: string }> {
  const videoId = extractYouTubeId(url);
  if (!videoId) {
    throw new Error('Please enter a valid YouTube video URL.');
  }

  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    'Accept-Language': 'en-US,en;q=0.9',
  };

  const watchRes = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
    headers,
    signal: AbortSignal.timeout(10000),
    cache: 'no-store',
  });
  if (!watchRes.ok) {
    throw new Error('Could not fetch captions from this YouTube video. Try pasting its transcript or notes instead.');
  }
  const html = await watchRes.text();
  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? decodeEntities(titleMatch[1]).replace(/\s*-\s*YouTube\s*$/i, '').trim()
    : `YouTube Video (${videoId})`;

  const tracksMatch = html.match(/"captionTracks"\s*:\s*(\[[\s\S]*?\])/);
  if (!tracksMatch) {
    throw new Error('This YouTube video has no accessible captions. Paste the transcript or summary in the Notes tab instead.');
  }

  let tracks: Array<{ baseUrl?: string; languageCode?: string }> = [];
  try {
    tracks = JSON.parse(tracksMatch[1]);
  } catch {
    tracks = [];
  }

  const chosen =
    tracks.find((t) => t.languageCode?.startsWith('en') && t.baseUrl) ||
    tracks.find((t) => Boolean(t.baseUrl));
  if (!chosen?.baseUrl) {
    throw new Error('No caption track found for this video. Paste the notes or transcript instead.');
  }

  const capUrl = chosen.baseUrl.replace(/\\u0026/g, '&');
  const capRes = await fetch(capUrl, {
    headers,
    signal: AbortSignal.timeout(10000),
    cache: 'no-store',
  });
  if (!capRes.ok) {
    throw new Error('Could not download video captions. Paste the notes or transcript instead.');
  }
  const xml = await capRes.text();
  const chunks = Array.from(xml.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g))
    .map((m) => decodeEntities(m[1]).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const text = chunks.join(' ').trim();
  if (text.length < 40) {
    throw new Error('Video captions were too short to generate a quiz. Paste notes or pick a topic instead.');
  }
  return { title, text };
}

function resolveCorrectIndex(rawCorrect: number | string, options: string[]): number {
  if (typeof rawCorrect === 'number' && Number.isFinite(rawCorrect)) {
    const idx = Math.round(rawCorrect);
    if (idx >= 0 && idx <= 3) return idx;
    if (idx >= 1 && idx <= 4) return idx - 1;
    return 0;
  }

  const str = String(rawCorrect).trim();
  const num = Number(str);
  if (str !== '' && Number.isFinite(num)) {
    const idx = Math.round(num);
    if (idx >= 0 && idx <= 3) return idx;
    if (idx >= 1 && idx <= 4) return idx - 1;
  }

  const letterMatch = str.toUpperCase().match(/^([A-D])(?:[.)\s]|$)/);
  if (letterMatch) {
    return letterMatch[1].charCodeAt(0) - 'A'.charCodeAt(0);
  }

  const lower = str.toLowerCase();
  const matchedIdx = options.findIndex((opt) => opt.toLowerCase() === lower);
  if (matchedIdx >= 0 && matchedIdx <= 3) return matchedIdx;

  return 0;
}

function normalizeQuizQuestions(raw: unknown, defaultSubtopic: string, limit: number): QuizQuestionV2[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.questions)) list = obj.questions;
    else if (Array.isArray(obj.quiz)) list = obj.quiz;
    else if (Array.isArray(obj.items)) list = obj.items;
  }

  const normalized: QuizQuestionV2[] = [];

  for (const item of list) {
    if (normalized.length >= limit) break;
    const parsedRaw = RawQuestionSchema.safeParse(item);
    if (!parsedRaw.success) continue;

    const cleanOptions = parsedRaw.data.options
      .map((o) => String(o).replace(/^[A-Da-d][.)]\s+/, '').trim())
      .filter(Boolean);

    if (cleanOptions.length < 2) continue;

    while (cleanOptions.length < 4) {
      cleanOptions.push(`None of the above (${cleanOptions.length + 1})`);
    }
    const fourOptions = cleanOptions.slice(0, 4) as [string, string, string, string];
    const correctIdx = Math.min(3, Math.max(0, resolveCorrectIndex(parsedRaw.data.correct, fourOptions)));

    const candidate = {
      question: parsedRaw.data.question.trim(),
      options: fourOptions,
      correct: correctIdx,
      hint:
        (parsedRaw.data.hint || '').trim() ||
        'Focus on the core concept named in the question and rule out choices that contradict it.',
      explanation:
        (parsedRaw.data.explanation || '').trim() ||
        `The correct answer is "${fourOptions[correctIdx]}".`,
      subtopic: (parsedRaw.data.subtopic || defaultSubtopic || 'General').trim(),
    };

    const strict = StrictQuizQuestionSchema.safeParse(candidate);
    if (strict.success) {
      normalized.push(strict.data);
    }
  }

  return normalized;
}

export async function POST(req: Request) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = QuizRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid quiz request payload' }, { status: 400 });
    }

    const { topic, sourceText, youtubeUrl, language, count, difficulty, provider, model } = parsed.data;
    let cleanTopic = (topic || '').trim();
    let cleanSource = (sourceText || '').trim();
    const cleanYt = (youtubeUrl || '').trim();
    const cleanLang = (language || 'English').trim() || 'English';

    if (cleanYt) {
      try {
        const yt = await fetchYouTubeCaptions(cleanYt);
        cleanSource = yt.text;
        if (!cleanTopic) cleanTopic = yt.title;
      } catch (err) {
        return NextResponse.json(
          { error: err instanceof Error ? err.message : 'Failed to extract YouTube captions.' },
          { status: 422 }
        );
      }
    }

    if (!cleanTopic && !cleanSource) {
      return NextResponse.json(
        { error: 'Please choose a topic, type any subject, paste notes, or enter a YouTube URL.' },
        { status: 400 }
      );
    }

    const safeCount = Math.min(15, Math.max(3, Math.round(Number(count) || 5)));
    const safeDifficulty = (difficulty || 'intermediate').trim();
    const defaultSubtopic = cleanTopic || 'General Knowledge';

    const sourceBlock = cleanSource
      ? `\n\nSource Material (ground every question directly in this content):\n${cleanSource.slice(0, 20000)}`
      : '';

    const prompt = `Create exactly ${safeCount} engaging, accurate multiple-choice quiz questions${
      cleanTopic ? ` about "${cleanTopic}"` : ' based on the provided source material'
    } at "${safeDifficulty}" difficulty.
Write all questions, options, hints, explanations, and subtopics in ${cleanLang}.${sourceBlock}

Return ONLY a valid JSON object matching this exact schema:
{
  "questions": [
    {
      "question": "Clear, engaging question text?",
      "options": ["Option 1", "Option 2", "Option 3", "Option 4"],
      "correct": 0,
      "hint": "A helpful 1-sentence clue that narrows down the answer without giving it away directly.",
      "explanation": "Concise 1-2 sentence explanation of why the correct option is right.",
      "subtopic": "Short 2-4 word theme tag"
    }
  ]
}

Strict Rules:
- Return exactly ${safeCount} distinct, interesting questions suitable for a general audience (accessible, clear, well-fact-checked).
- Every question MUST have exactly 4 distinct options (do NOT prefix options with A., B., C., D.).
- "correct" MUST be a 0-based integer (0, 1, 2, or 3) corresponding to the right answer in "options".
- Distribute correct indices evenly across 0, 1, 2, and 3.
- Output ONLY valid JSON.`;

    const systemPrompt =
      'You are an engaging quiz designer for learners and trivia fans of all backgrounds. Output strictly valid JSON with zero extra commentary.';

    const geminiApiKey = resolveServerKey(req, 'x-gemini-api-key', 'GEMINI_API_KEY');
    const openaiApiKey = resolveServerKey(req, 'x-openai-api-key', 'OPENAI_API_KEY');

    let result = await generateText({
      messages: [{ role: 'user', content: prompt }],
      systemPrompt,
      provider: provider as ProviderId | undefined,
      model,
      temperature: 0.5,
      jsonMode: true,
      geminiApiKey,
      openaiApiKey,
    });

    let questions: QuizQuestionV2[] = [];
    try {
      const extracted = extractJsonFromText<unknown>(result.text);
      questions = normalizeQuizQuestions(extracted, defaultSubtopic, safeCount);
    } catch {
      questions = [];
    }

    if (questions.length === 0) {
      result = await generateText({
        messages: [
          { role: 'user', content: prompt },
          { role: 'assistant', content: result.text.slice(0, 1500) },
          {
            role: 'user',
            content: `Your previous output could not be parsed as valid JSON. Return ONLY raw JSON matching {"questions":[{"question":"...","options":["...","...","...","..."],"correct":0,"hint":"...","explanation":"...","subtopic":"..."}]} with ${safeCount} items.`,
          },
        ],
        systemPrompt,
        provider: provider as ProviderId | undefined,
        model,
        temperature: 0.2,
        jsonMode: true,
        geminiApiKey,
        openaiApiKey,
      });

      try {
        const extracted = extractJsonFromText<unknown>(result.text);
        questions = normalizeQuizQuestions(extracted, defaultSubtopic, safeCount);
      } catch {
        questions = [];
      }
    }

    if (questions.length === 0) {
      return NextResponse.json(
        { error: 'The model returned malformed quiz data. Please try again or switch models.' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      questions,
      resolvedTitle: cleanTopic || 'Custom Quiz',
      provider: result.provider,
      model: result.model,
      latencyMs: result.latencyMs,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Quiz generation failed';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

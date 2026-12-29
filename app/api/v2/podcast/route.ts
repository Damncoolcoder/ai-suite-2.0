import { NextResponse } from 'next/server';
import { z } from 'zod';
import { extractJsonFromText, generateText } from '@/lib/ai-router';
import { resolveServerKey } from '@/lib/byok';
import type { ProviderId } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ProviderSchema = z.enum(['auto', 'gemini', 'openai', 'ollama', 'spring']);

const PodcastRequestSchema = z.object({
  url: z.string().optional(),
  transcript: z.string().optional(),
  question: z.string().optional(),
  provider: ProviderSchema.optional(),
  model: z.string().optional(),
});

const YOUTUBE_UNAVAILABLE_ERROR =
  'Could not auto-fetch captions for this YouTube video (it may disable captions or block automated fetches). Paste the transcript below to summarize it immediately.';

function extractYouTubeVideoId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;

  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;

      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && ['embed', 'shorts', 'live', 'v'].includes(parts[0])) {
        return /^[a-zA-Z0-9_-]{11}$/.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    });
}

function formatTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function extractBalancedJsonObject(source: string, markerRegex: RegExp): Record<string, unknown> | null {
  const match = markerRegex.exec(source);
  if (!match) return null;

  const startIdx = source.indexOf('{', match.index);
  if (startIdx === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = startIdx; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(startIdx, i + 1)) as Record<string, unknown>;
        } catch {
          return null;
        }
      }
    }
  }

  return null;
}

interface CaptionTrack {
  baseUrl?: string;
  languageCode?: string;
  kind?: string;
}

function parseJson3Transcript(raw: string): string {
  const data = JSON.parse(raw) as {
    events?: Array<{ tStartMs?: number; segs?: Array<{ utf8?: string }> }>;
  };
  const events = Array.isArray(data?.events) ? data.events : [];
  const pieces: string[] = [];
  let lastMarkerSec = -60;

  for (const ev of events) {
    if (!Array.isArray(ev.segs)) continue;
    const text = ev.segs
      .map((s) => s.utf8 || '')
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;

    const sec = typeof ev.tStartMs === 'number' ? ev.tStartMs / 1000 : 0;
    if (sec - lastMarkerSec >= 45) {
      pieces.push(`\n[${formatTimestamp(sec)}] ${text}`);
      lastMarkerSec = sec;
    } else {
      pieces.push(text);
    }
  }

  return pieces.join(' ').replace(/\s+\n/g, '\n').trim();
}

function parseXmlTranscript(xml: string): string {
  const pieces: string[] = [];
  let lastMarkerSec = -60;

  // Match standard <text start="12.34" ...>content</text>
  const textTagRegex = /<text\b[^>]*start="([^"]+)"[^>]*>([\s\S]*?)<\/text>/gi;
  let match: RegExpExecArray | null;
  while ((match = textTagRegex.exec(xml)) !== null) {
    const startSec = parseFloat(match[1]) || 0;
    const cleaned = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) continue;

    if (startSec - lastMarkerSec >= 45) {
      pieces.push(`\n[${formatTimestamp(startSec)}] ${cleaned}`);
      lastMarkerSec = startSec;
    } else {
      pieces.push(cleaned);
    }
  }

  if (pieces.length > 0) {
    return pieces.join(' ').replace(/\s+\n/g, '\n').trim();
  }

  // Fallback: match timedtext <p t="12340" ...>content</p>
  const pTagRegex = /<p\b[^>]*t="(\d+)"[^>]*>([\s\S]*?)<\/p>/gi;
  while ((match = pTagRegex.exec(xml)) !== null) {
    const startSec = (parseInt(match[1], 10) || 0) / 1000;
    const cleaned = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) continue;

    if (startSec - lastMarkerSec >= 45) {
      pieces.push(`\n[${formatTimestamp(startSec)}] ${cleaned}`);
      lastMarkerSec = startSec;
    } else {
      pieces.push(cleaned);
    }
  }

  if (pieces.length > 0) {
    return pieces.join(' ').replace(/\s+\n/g, '\n').trim();
  }

  // Last resort: strip all tags
  return decodeHtmlEntities(xml.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchYouTubeCaptions(url: string): Promise<{ title: string; transcript: string }> {
  const videoId = extractYouTubeVideoId(url);
  if (!videoId) {
    throw new Error(YOUTUBE_UNAVAILABLE_ERROR);
  }

  const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=en`;
  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    'Accept-Language': 'en-US,en;q=0.9',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  };

  const pageRes = await fetch(watchUrl, {
    headers,
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
  });

  if (!pageRes.ok) {
    throw new Error(YOUTUBE_UNAVAILABLE_ERROR);
  }

  const html = await pageRes.text();
  const playerResponse = extractBalancedJsonObject(
    html,
    /(?:var\s+)?ytInitialPlayerResponse\s*=\s*/
  );

  let title = '';
  const videoDetails = playerResponse?.videoDetails as { title?: string } | undefined;
  if (videoDetails?.title) {
    title = videoDetails.title.trim();
  } else {
    const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
    if (titleMatch) {
      title = decodeHtmlEntities(titleMatch[1]).replace(/\s*-\s*YouTube\s*$/i, '').trim();
    }
  }

  const captionsObj = playerResponse?.captions as
    | { playerCaptionsTracklistRenderer?: { captionTracks?: CaptionTrack[] } }
    | undefined;
  let tracks: CaptionTrack[] =
    captionsObj?.playerCaptionsTracklistRenderer?.captionTracks || [];

  // Fallback regex extraction for captionTracks array if playerResponse parsing missed it
  if (tracks.length === 0) {
    const tracksMatch = html.match(/"captionTracks"\s*:\s*(\[[\s\S]*?\])/);
    if (tracksMatch) {
      try {
        tracks = JSON.parse(tracksMatch[1]) as CaptionTrack[];
      } catch {
        tracks = [];
      }
    }
  }

  if (!Array.isArray(tracks) || tracks.length === 0) {
    throw new Error(YOUTUBE_UNAVAILABLE_ERROR);
  }

  const chosen =
    tracks.find((t) => t.languageCode?.startsWith('en') && t.kind !== 'asr' && t.baseUrl) ||
    tracks.find((t) => t.languageCode?.startsWith('en') && t.baseUrl) ||
    tracks.find((t) => Boolean(t.baseUrl));

  if (!chosen?.baseUrl) {
    throw new Error(YOUTUBE_UNAVAILABLE_ERROR);
  }

  const baseUrl = chosen.baseUrl.replace(/\\u0026/g, '&');

  // Attempt JSON3 first for clean timing & text segments, then fall back to XML
  const json3Url = baseUrl.includes('fmt=')
    ? baseUrl.replace(/fmt=[^&]+/, 'fmt=json3')
    : `${baseUrl}&fmt=json3`;

  let transcript = '';
  try {
    const j3Res = await fetch(json3Url, {
      headers,
      signal: AbortSignal.timeout(10000),
      cache: 'no-store',
    });
    if (j3Res.ok) {
      const raw = await j3Res.text();
      if (raw.trim().startsWith('{')) {
        transcript = parseJson3Transcript(raw);
      } else if (raw.trim().startsWith('<')) {
        transcript = parseXmlTranscript(raw);
      }
    }
  } catch {
    // Fall through to XML fetch
  }

  if (!transcript) {
    const xmlRes = await fetch(baseUrl, {
      headers,
      signal: AbortSignal.timeout(10000),
      cache: 'no-store',
    });
    if (!xmlRes.ok) {
      throw new Error(YOUTUBE_UNAVAILABLE_ERROR);
    }
    const xml = await xmlRes.text();
    transcript = parseXmlTranscript(xml);
  }

  if (!transcript || transcript.length < 20) {
    throw new Error(YOUTUBE_UNAVAILABLE_ERROR);
  }

  return {
    title: title || `YouTube Episode (${videoId})`,
    transcript,
  };
}

const PodcastBriefJsonSchema = z.object({
  title: z.string().optional(),
  executiveSummary: z.string().optional(),
  chapters: z
    .array(
      z.object({
        timestamp: z.string().optional(),
        title: z.string().optional(),
        summary: z.string().optional(),
      })
    )
    .optional(),
  keyTakeaways: z.array(z.string()).optional(),
  quotes: z.array(z.string()).optional(),
  actionItems: z.array(z.string()).optional(),
});

export async function POST(req: Request) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = PodcastRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid podcast request payload' }, { status: 400 });
    }

    const { url, transcript: rawTranscript, question, provider, model } = parsed.data;
    let fullTranscript = (rawTranscript || '').trim();
    let detectedTitle = '';

    if (!fullTranscript) {
      if (!url || !url.trim()) {
        return NextResponse.json(
          { error: 'Provide either a YouTube URL or a transcript.' },
          { status: 400 }
        );
      }

      try {
        const fetched = await fetchYouTubeCaptions(url.trim());
        fullTranscript = fetched.transcript;
        detectedTitle = fetched.title;
      } catch {
        return NextResponse.json({ error: YOUTUBE_UNAVAILABLE_ERROR }, { status: 422 });
      }
    }

    const trimmedForModel =
      fullTranscript.length > 36000
        ? `${fullTranscript.slice(0, 36000)}\n\n[Transcript truncated for length]`
        : fullTranscript;

    const geminiApiKey = resolveServerKey(req, 'x-gemini-api-key', 'GEMINI_API_KEY');
    const openaiApiKey = resolveServerKey(req, 'x-openai-api-key', 'OPENAI_API_KEY');

    // Follow-up Q&A mode grounded in the episode transcript
    if (question && question.trim().length > 0) {
      const qaResult = await generateText({
        messages: [
          {
            role: 'user',
            content: `Episode Transcript:\n${trimmedForModel}\n\nQuestion: ${question.trim()}`,
          },
        ],
        systemPrompt:
          'You are an expert podcast & video analyst. Answer the user question strictly based on the provided episode transcript. Reference timestamps when present in the transcript. If the transcript does not cover the answer, explicitly say so.',
        provider: provider as ProviderId | undefined,
        model,
        temperature: 0.3,
        geminiApiKey,
        openaiApiKey,
      });

      return NextResponse.json({
        answer: qaResult.text,
        provider: qaResult.provider,
        model: qaResult.model,
        latencyMs: qaResult.latencyMs,
      });
    }

    // Structured PodcastBrief generation mode
    const briefPrompt = `Analyze the following podcast/video transcript${detectedTitle ? ` titled "${detectedTitle}"` : ''} and return ONLY a valid JSON object with this exact structure:
{
  "title": "Concise descriptive episode title",
  "executiveSummary": "A clear 3-4 sentence executive summary capturing the core thesis and value of the episode.",
  "chapters": [
    { "timestamp": "00:00", "title": "Chapter title", "summary": "1-2 sentence summary of what is discussed." }
  ],
  "keyTakeaways": ["4 to 7 sharp, specific takeaways"],
  "quotes": ["2 to 4 memorable verbatim or closely paraphrased quotes from the transcript"],
  "actionItems": ["3 to 5 concrete, practical action items listeners can apply"]
}

Guidelines:
- Generate 4 to 7 chapters using actual timestamps from the transcript when available (or estimated timestamps like "00:00", "05:00" if none exist).
- Return strictly valid JSON with no markdown commentary outside the JSON object.

Transcript:
${trimmedForModel}`;

    const result = await generateText({
      messages: [{ role: 'user', content: briefPrompt }],
      systemPrompt:
        'You are a precision media intelligence engine that converts transcripts into structured executive briefs in strict JSON.',
      provider: provider as ProviderId | undefined,
      model,
      temperature: 0.35,
      jsonMode: true,
      geminiApiKey,
      openaiApiKey,
    });

    let title = detectedTitle || 'Episode Executive Brief';
    let executiveSummary = '';
    let chapters: { timestamp: string; title: string; summary: string }[] = [];
    let keyTakeaways: string[] = [];
    let quotes: string[] = [];
    let actionItems: string[] = [];

    try {
      const rawJson = extractJsonFromText<unknown>(result.text);
      const validated = PodcastBriefJsonSchema.safeParse(rawJson);
      if (validated.success) {
        const d = validated.data;
        title = (d.title || detectedTitle || 'Episode Executive Brief').trim();
        executiveSummary = (d.executiveSummary || '').trim();
        chapters = (d.chapters || [])
          .map((c, idx) => ({
            timestamp: (c.timestamp || `0${idx}:00`).trim(),
            title: (c.title || `Section ${idx + 1}`).trim(),
            summary: (c.summary || '').trim(),
          }))
          .filter((c) => c.title || c.summary);
        keyTakeaways = (d.keyTakeaways || []).map((s) => s.trim()).filter(Boolean);
        quotes = (d.quotes || []).map((s) => s.trim()).filter(Boolean);
        actionItems = (d.actionItems || []).map((s) => s.trim()).filter(Boolean);
      } else {
        executiveSummary = result.text.trim();
      }
    } catch {
      executiveSummary = result.text.trim();
    }

    if (!executiveSummary) {
      executiveSummary =
        keyTakeaways[0] || 'Summary generated from transcript. Review the chapters and takeaways below.';
    }

    const transcriptExcerpt =
      fullTranscript.length > 600
        ? `${fullTranscript.slice(0, 599).trimEnd()}…`
        : fullTranscript;

    return NextResponse.json({
      title,
      executiveSummary,
      chapters,
      keyTakeaways,
      quotes,
      actionItems,
      transcriptExcerpt,
      fullTranscript: fullTranscript.slice(0, 120000),
      provider: result.provider,
      model: result.model,
      latencyMs: result.latencyMs,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Podcast summarization failed';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

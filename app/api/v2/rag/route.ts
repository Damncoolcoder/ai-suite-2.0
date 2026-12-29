import { NextResponse } from 'next/server';
import { z } from 'zod';
import { generateText, type RouterMessage } from '@/lib/ai-router';
import { resolveServerKey } from '@/lib/byok';
import type { ProviderId, RagCitation } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ProviderSchema = z.enum(['auto', 'gemini', 'openai', 'ollama', 'spring']);

const RagRequestSchema = z.object({
  question: z.string().trim().min(1, 'Question is required'),
  docs: z
    .array(
      z.object({
        name: z.string().min(1),
        chunks: z.array(
          z.object({
            index: z.number().int().nonnegative(),
            text: z.string(),
          })
        ),
      })
    )
    .min(1, 'At least one document is required'),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant', 'system']),
        content: z.string(),
        imageDataUrl: z.string().optional(),
      })
    )
    .optional(),
  provider: ProviderSchema.optional(),
  model: z.string().optional(),
});

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'being', 'but', 'by',
  'can', 'could', 'did', 'do', 'does', 'doing', 'for', 'from', 'had', 'has',
  'have', 'having', 'he', 'her', 'here', 'hers', 'him', 'his', 'how', 'i',
  'if', 'in', 'into', 'is', 'it', 'its', 'just', 'me', 'more', 'most', 'my',
  'no', 'nor', 'not', 'of', 'on', 'or', 'our', 'ours', 'out', 'over', 'she',
  'should', 'so', 'some', 'such', 'than', 'that', 'the', 'their', 'theirs',
  'them', 'then', 'there', 'these', 'they', 'this', 'those', 'through', 'to',
  'too', 'under', 'up', 'very', 'was', 'we', 'were', 'what', 'when', 'where',
  'which', 'while', 'who', 'whom', 'why', 'will', 'with', 'would', 'you', 'your',
]);

function normalizeText(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
}

function tokenize(text: string, dropStopwords = true): string[] {
  const raw = normalizeText(text)
    .split(/\s+/)
    .flatMap((token) => (token.includes('-') ? [token, ...token.split('-')] : [token]))
    .filter((t) => t.length > 1);

  if (!dropStopwords) return raw;
  const filtered = raw.filter((t) => !STOPWORDS.has(t));
  return filtered.length > 0 ? filtered : raw;
}

function extractNgrams(tokens: string[], n: number): string[] {
  const grams: string[] = [];
  for (let i = 0; i <= tokens.length - n; i++) {
    grams.push(tokens.slice(i, i + n).join(' '));
  }
  return grams;
}

interface FlatChunk {
  docName: string;
  chunkIndex: number;
  text: string;
  normalized: string;
  tokens: string[];
  termFreq: Map<string, number>;
}

interface ScoredChunk {
  chunk: FlatChunk;
  rawScore: number;
}

function rankChunks(
  question: string,
  docs: { name: string; chunks: { index: number; text: string }[] }[],
  topK = 5
): { chunk: FlatChunk; score: number }[] {
  const flat: FlatChunk[] = [];
  for (const doc of docs) {
    for (const c of doc.chunks) {
      const trimmed = c.text.trim();
      if (!trimmed) continue;
      const tokens = tokenize(trimmed, true);
      const termFreq = new Map<string, number>();
      for (const t of tokens) {
        termFreq.set(t, (termFreq.get(t) || 0) + 1);
      }
      flat.push({
        docName: doc.name,
        chunkIndex: c.index,
        text: trimmed,
        normalized: normalizeText(trimmed),
        tokens,
        termFreq,
      });
    }
  }

  if (flat.length === 0) return [];

  const N = flat.length;
  const avgdl = flat.reduce((sum, c) => sum + Math.max(1, c.tokens.length), 0) / N;

  const queryTokens = tokenize(question, true);
  const uniqueQueryTerms = Array.from(new Set(queryTokens));
  const queryAllTokens = tokenize(question, false);
  const normalizedQuestion = normalizeText(question);
  const bigrams = extractNgrams(queryAllTokens, 2).filter((bg) => {
    const parts = bg.split(' ');
    return parts.some((p) => !STOPWORDS.has(p));
  });
  const trigrams = extractNgrams(queryAllTokens, 3);

  // Document frequency across chunks for each query term
  const df = new Map<string, number>();
  for (const term of uniqueQueryTerms) {
    let count = 0;
    for (const chunk of flat) {
      if (chunk.termFreq.has(term)) count++;
    }
    df.set(term, count);
  }

  const k1 = 1.5;
  const b = 0.75;

  const scored: ScoredChunk[] = flat.map((chunk) => {
    const dl = Math.max(1, chunk.tokens.length);
    let bm25 = 0;
    let tfidf = 0;
    let matchedTerms = 0;

    for (const term of uniqueQueryTerms) {
      const tf = chunk.termFreq.get(term) || 0;
      if (tf === 0) continue;
      matchedTerms++;
      const docFreq = df.get(term) || 0;
      const idf = Math.log((N - docFreq + 0.5) / (docFreq + 0.5) + 1);

      bm25 += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (dl / avgdl))));
      tfidf += (1 + Math.log(tf)) * Math.log(1 + N / (docFreq + 1));
    }

    // Coverage bonus for matching multiple distinct query terms
    const coverage = uniqueQueryTerms.length > 0 ? matchedTerms / uniqueQueryTerms.length : 0;
    const coverageBonus = coverage * 1.2;

    // Phrase boost: exact query, trigrams, bigrams
    let phraseBoost = 0;
    if (normalizedQuestion.length >= 6 && chunk.normalized.includes(normalizedQuestion)) {
      phraseBoost += 3.0;
    }
    for (const tri of trigrams) {
      if (tri.length >= 8 && chunk.normalized.includes(tri)) {
        phraseBoost += 1.25;
      }
    }
    for (const bi of bigrams) {
      if (bi.length >= 5 && chunk.normalized.includes(bi)) {
        phraseBoost += 0.65;
      }
    }

    // Subtle filename relevance boost
    const normalizedDocName = normalizeText(chunk.docName);
    let nameBoost = 0;
    for (const term of uniqueQueryTerms) {
      if (term.length >= 3 && normalizedDocName.includes(term)) {
        nameBoost += 0.35;
      }
    }

    const rawScore = bm25 + 0.25 * tfidf + coverageBonus + phraseBoost + nameBoost;
    return { chunk, rawScore };
  });

  scored.sort((a, b) => b.rawScore - a.rawScore);

  const hasPositiveScore = scored.some((s) => s.rawScore > 0);
  if (!hasPositiveScore) {
    // Fallback for broad overview queries like "summarize everything": pick evenly distributed chunks
    const selected: { chunk: FlatChunk; score: number }[] = [];
    const step = Math.max(1, Math.floor(flat.length / topK));
    for (let i = 0; i < flat.length && selected.length < topK; i += step) {
      selected.push({ chunk: flat[i], score: 0.25 });
    }
    return selected;
  }

  const positive = scored.filter((s) => s.rawScore > 0).slice(0, topK);
  const maxScore = positive[0].rawScore;

  return positive.map((item) => {
    const relative = item.rawScore / maxScore;
    const confidence = 1 - Math.exp(-item.rawScore / 3.5);
    const normalizedScore = Math.min(0.99, Math.max(0.05, 0.55 * relative + 0.45 * confidence));
    return {
      chunk: item.chunk,
      score: Number(normalizedScore.toFixed(3)),
    };
  });
}

function buildExcerpt(text: string, maxLen = 240): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

export async function POST(req: Request) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = RagRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return NextResponse.json(
        { error: issue ? `${issue.path.join('.') || 'request'}: ${issue.message}` : 'Invalid RAG request' },
        { status: 400 }
      );
    }

    const { question, docs, history, provider, model } = parsed.data;
    const ranked = rankChunks(question, docs, 5);

    if (ranked.length === 0) {
      return NextResponse.json(
        { error: 'The provided documents contain no readable text chunks.' },
        { status: 400 }
      );
    }

    const citations: RagCitation[] = ranked.map((r) => ({
      chunkIndex: r.chunk.chunkIndex,
      docName: r.chunk.docName,
      excerpt: buildExcerpt(r.chunk.text),
      score: r.score,
    }));

    const contextBlock = ranked
      .map(
        (r, i) =>
          `[Source #${i + 1}] (Document: ${r.chunk.docName}, Chunk #${r.chunk.chunkIndex})\n${r.chunk.text}`
      )
      .join('\n\n---\n\n');

    const systemPrompt = `You are a strict, evidence-grounded Research & Document Intelligence assistant.
Rules:
1. Answer ONLY using information explicitly supported by the provided document sources below. Do NOT invent or assume facts outside these sources.
2. Cite sources inline right after every factual claim using the exact format [Source #1], [Source #2], etc.
3. Structure your answer clearly with concise paragraphs or bullet points.
4. If any part of the user's question is NOT covered by the provided sources, explicitly list what is missing under a final "**Gaps Not Covered in Documents**" section. If none of the sources answer the question, clearly say so.`;

    const priorHistory: RouterMessage[] = (history || [])
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim().length > 0)
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    const messages: RouterMessage[] = [
      ...priorHistory,
      {
        role: 'user',
        content: `Retrieved Document Sources:\n\n${contextBlock}\n\nUser Question: ${question}`,
      },
    ];

    const geminiApiKey = resolveServerKey(req, 'x-gemini-api-key', 'GEMINI_API_KEY');
    const openaiApiKey = resolveServerKey(req, 'x-openai-api-key', 'OPENAI_API_KEY');

    const result = await generateText({
      messages,
      systemPrompt,
      provider: provider as ProviderId | undefined,
      model,
      temperature: 0.25,
      geminiApiKey,
      openaiApiKey,
    });

    return NextResponse.json({
      answer: result.text,
      citations,
      provider: result.provider,
      model: result.model,
      latencyMs: result.latencyMs,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'RAG generation failed';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

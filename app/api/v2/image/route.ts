import { NextResponse } from 'next/server';
import { z } from 'zod';
import { extractJsonFromText, generateText } from '@/lib/ai-router';
import { resolveServerKey } from '@/lib/byok';
import type { ProviderId } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ProviderSchema = z.enum(['auto', 'gemini', 'openai', 'ollama', 'spring']);
const AspectRatioSchema = z.enum(['1:1', '16:9', '9:16', '4:3']);

type AspectRatio = z.infer<typeof AspectRatioSchema>;

const ImageRequestSchema = z.object({
  prompt: z.string().min(1, 'Prompt is required'),
  style: z.string().optional(),
  aspectRatio: AspectRatioSchema.optional().default('1:1'),
  negativePrompt: z.string().optional(),
  count: z.coerce.number().optional().default(1),
  enhanceOnly: z.boolean().optional().default(false),
  enhancePrompt: z.boolean().optional().default(false),
  provider: ProviderSchema.optional(),
  model: z.string().optional(),
});

interface DimensionSpec {
  width: number;
  height: number;
  openaiSize: '1024x1024' | '1792x1024' | '1024x1792';
}

const ASPECT_DIMENSIONS: Record<AspectRatio, DimensionSpec> = {
  '1:1': { width: 1024, height: 1024, openaiSize: '1024x1024' },
  '16:9': { width: 1280, height: 720, openaiSize: '1792x1024' },
  '9:16': { width: 720, height: 1280, openaiSize: '1024x1792' },
  '4:3': { width: 1024, height: 768, openaiSize: '1024x1024' },
};

interface GeneratedImageItem {
  dataUrl: string;
  seed: number;
  width: number;
  height: number;
  engine: string;
}

type SvgMotif = 'cyber' | 'cosmic' | 'landscape' | 'abstract' | 'botanical' | 'architectural';

interface SvgArtDirection {
  palette: [string, string, string, string, string];
  motif: SvgMotif;
}

const GEMINI_IMAGE_MODELS: ReadonlyArray<{ model: string; engine: string }> = [
  { model: 'gemini-3-pro-image', engine: 'nano-banana-pro' },
  { model: 'gemini-nano-banana-3', engine: 'nano-banana-3' },
  { model: 'gemini-3.1-flash-image', engine: 'nano-banana-2' },
  { model: 'gemini-3.1-flash-lite-image', engine: 'nano-banana-2-lite' },
  { model: 'gemini-2.5-flash-image', engine: 'gemini-2.5-flash-image' },
];

function normalizeStyle(style?: string): string | undefined {
  const trimmed = (style || '').trim();
  if (!trimmed || /^none$/i.test(trimmed)) return undefined;
  return trimmed;
}

async function callGeminiTextDirect(
  apiKey: string,
  userContent: string,
  systemPrompt: string,
  options?: { temperature?: number; maxTokens?: number; jsonMode?: boolean }
): Promise<{ text: string; provider: string; model: string; latencyMs: number } | null> {
  if (!apiKey) return null;
  const models = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest', 'gemini-2.5-flash'];
  for (const model of models) {
    const started = Date.now();
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: userContent }] }],
          systemInstruction: { parts: [{ text: systemPrompt }] },
          generationConfig: {
            temperature: options?.temperature ?? 0.65,
            maxOutputTokens: options?.maxTokens ?? 300,
            ...(options?.jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        }),
        signal: AbortSignal.timeout(25000),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = (data?.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || '')
        .join('')
        .trim();
      if (text) {
        return { text, provider: 'gemini', model, latencyMs: Date.now() - started };
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createRng(seed: number): () => number {
  let state = seed >>> 0 || 1337;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeHex(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9A-Fa-f]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  }
  return fallback;
}

function buildFallbackEnhancedPrompt(prompt: string, style?: string, negativePrompt?: string): string {
  const cleanStyle = (style || '').trim();
  const styleDesc = cleanStyle
    ? `${cleanStyle} aesthetic, `
    : 'cinematic fine-art digital photography, ';
  const negClause = negativePrompt?.trim() ? ` Avoid: ${negativePrompt.trim()}.` : '';
  return `${prompt.trim()}, ${styleDesc}volumetric atmospheric lighting, rich depth of field, intricate textures, balanced golden-ratio composition, crisp focus, ultra-detailed masterwork.${negClause}`;
}

async function enhancePromptWithLLM(
  prompt: string,
  style: string | undefined,
  negativePrompt: string | undefined,
  provider: ProviderId | undefined,
  model: string | undefined,
  byokGeminiKey?: string
): Promise<{ enhancedPrompt: string; provider: string; model: string; latencyMs: number }> {
  const started = Date.now();
  const cleanStyle = normalizeStyle(style);
  const styleLine = cleanStyle
    ? `Target artistic style: ${cleanStyle}.`
    : 'Preserve the natural style implied by the user prompt.';
  const negLine = negativePrompt?.trim()
    ? `Avoid mentioning or including: ${negativePrompt.trim()}.`
    : '';

  const userContent = `Expand this image prompt into a vivid, richly detailed single-paragraph image generation prompt (50-85 words). CRITICAL: Preserve every single subject, object, count, color, text, action, and detail from the user's original prompt without changing or replacing them; only add lighting, framing, atmosphere, and texture details. Output plain text with no markdown or quotes.\n\nOriginal prompt: ${prompt.trim()}\n${styleLine}\n${negLine}`;
  const systemPrompt =
    'You are an award-winning visual art director and prompt engineer. Faithfully preserve the user subject and exact details. Return ONLY the enhanced image prompt as plain text, with no preamble, bullet points, or quotation marks.';

  if (byokGeminiKey) {
    const direct = await callGeminiTextDirect(byokGeminiKey, userContent, systemPrompt, {
      temperature: 0.6,
      maxTokens: 300,
    });
    if (direct) {
      const cleaned = direct.text.replace(/^["'`]+|["'`]+$/g, '').trim();
      if (cleaned.length >= 12) {
        return {
          enhancedPrompt: cleaned,
          provider: direct.provider,
          model: direct.model,
          latencyMs: direct.latencyMs,
        };
      }
    }
  }

  try {
    const res = await generateText({
      messages: [{ role: 'user', content: userContent }],
      systemPrompt,
      provider,
      model,
      temperature: 0.6,
      maxTokens: 300,
    });

    const cleaned = res.text.replace(/^["'`]+|["'`]+$/g, '').trim();
    if (cleaned.length >= 12) {
      return {
        enhancedPrompt: cleaned,
        provider: res.provider,
        model: res.model,
        latencyMs: res.latencyMs,
      };
    }
  } catch {
    // Fall through to deterministic enhancer
  }

  return {
    enhancedPrompt: buildFallbackEnhancedPrompt(prompt, cleanStyle, negativePrompt),
    provider: 'local-enhancer',
    model: 'prompt-studio',
    latencyMs: Date.now() - started,
  };
}

function extractGeminiImageDataUrl(data: unknown): string | null {
  const parsed = data as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { mimeType?: string; data?: string };
          inline_data?: { mime_type?: string; data?: string };
        }>;
      };
    }>;
  };
  const parts = parsed?.candidates?.[0]?.content?.parts || [];
  for (const part of parts) {
    const inline = part.inlineData || part.inline_data;
    const b64 = inline?.data;
    const mime = (part.inlineData?.mimeType || part.inline_data?.mime_type || 'image/png').trim();
    if (b64 && b64.length > 200) {
      return `data:${mime};base64,${b64}`;
    }
  }
  return null;
}

async function tryGeminiImage(
  apiKey: string,
  prompt: string,
  negativePrompt: string | undefined,
  aspectRatio: AspectRatio,
  seed: number,
  multiVariation: boolean
): Promise<{ dataUrl: string; engine: string; model: string } | null> {
  if (!apiKey) return null;

  const fullText = [
    multiVariation
      ? `Generate an accurate, high-resolution image faithfully depicting every detail of the prompt below (subtle composition variation #${(seed % 997) + 1}):\n${prompt}`
      : prompt,
    negativePrompt?.trim() ? `Strictly avoid: ${negativePrompt.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  for (const { model: modelName, engine } of GEMINI_IMAGE_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const requestBodies: Array<Record<string, unknown>> = [
      {
        contents: [{ role: 'user', parts: [{ text: fullText }] }],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE'],
          imageConfig: { aspectRatio },
        },
      },
      {
        contents: [{ role: 'user', parts: [{ text: `${fullText}\nAspect ratio: ${aspectRatio}` }] }],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE'],
        },
      },
    ];

    for (let attemptIdx = 0; attemptIdx < requestBodies.length; attemptIdx++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBodies[attemptIdx]),
          signal: AbortSignal.timeout(32000),
        });

        if (!res.ok) {
          // If the model rejects imageConfig with 400, retry once without imageConfig
          if (attemptIdx === 0 && res.status === 400) {
            continue;
          }
          break;
        }

        const data = await res.json();
        const dataUrl = extractGeminiImageDataUrl(data);
        if (dataUrl) {
          return { dataUrl, engine, model: modelName };
        }
        break;
      } catch {
        break;
      }
    }
  }
  return null;
}

async function tryOpenAIImage(
  apiKey: string,
  prompt: string,
  openaiSize: DimensionSpec['openaiSize']
): Promise<string | null> {
  if (!apiKey) return null;

  const attempts: Array<Record<string, unknown>> = [
    {
      model: 'gpt-image-1',
      prompt: prompt.slice(0, 3800),
      n: 1,
      size:
        openaiSize === '1792x1024'
          ? '1536x1024'
          : openaiSize === '1024x1792'
            ? '1024x1536'
            : '1024x1024',
    },
    {
      model: 'dall-e-3',
      prompt: prompt.slice(0, 3800),
      n: 1,
      size: openaiSize,
      response_format: 'b64_json',
    },
  ];

  for (const body of attempts) {
    try {
      const res = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(26000),
      });

      if (!res.ok) continue;

      const data = (await res.json()) as {
        data?: Array<{ b64_json?: string; url?: string }>;
      };
      const b64 = data?.data?.[0]?.b64_json;
      if (b64 && b64.length > 200) {
        return `data:image/png;base64,${b64}`;
      }
    } catch {
      // Try next OpenAI model candidate
    }
  }

  return null;
}

async function tryHuggingFaceImage(
  hfKey: string,
  prompt: string,
  negativePrompt: string | undefined,
  width: number,
  height: number,
  seed: number
): Promise<string | null> {
  if (!hfKey) return null;

  try {
    const res = await fetch(
      'https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${hfKey}`,
          'Content-Type': 'application/json',
          Accept: 'image/png',
        },
        body: JSON.stringify({
          inputs: prompt,
          parameters: {
            width,
            height,
            seed,
            ...(negativePrompt?.trim() ? { negative_prompt: negativePrompt.trim() } : {}),
          },
        }),
        signal: AbortSignal.timeout(22000),
      }
    );

    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/')) return null;

    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength < 1000) return null;

    const mime = contentType.split(';')[0].trim() || 'image/png';
    return `data:${mime};base64,${Buffer.from(arrayBuf).toString('base64')}`;
  } catch {
    return null;
  }
}

async function tryPollinationsImage(
  prompt: string,
  width: number,
  height: number,
  seed: number
): Promise<string | null> {
  const cleanEncoded = encodeURIComponent(prompt.trim().replace(/\s+/g, ' ').slice(0, 1200));
  const url = `https://image.pollinations.ai/prompt/${cleanEncoded}?width=${width}&height=${height}&seed=${seed}&model=flux&nologo=true`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'image/*' },
      signal: AbortSignal.timeout(22000),
      cache: 'no-store',
    });

    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/') || contentType.includes('svg')) return null;

    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength < 1500) return null;

    const mime = contentType.split(';')[0].trim() || 'image/jpeg';
    return `data:${mime};base64,${Buffer.from(arrayBuf).toString('base64')}`;
  } catch {
    return null;
  }
}

function deterministicArtDirection(prompt: string, style?: string): SvgArtDirection {
  const combined = `${prompt} ${style || ''}`.toLowerCase();

  if (/cyber|neon|synth|futur|tech|matrix|blade|sci-fi|robot|hologram/.test(combined)) {
    return {
      palette: ['#07071A', '#1A0B3B', '#FF2E93', '#00F5D4', '#FEE440'],
      motif: 'cyber',
    };
  }
  if (/space|galaxy|nebula|cosmos|star|planet|moon|astro|void|universe/.test(combined)) {
    return {
      palette: ['#050816', '#111B3D', '#6366F1', '#C084FC', '#38BDF8'],
      motif: 'cosmic',
    };
  }
  if (/city|arch|tower|skyline|urban|castle|temple|street|bridge|building/.test(combined)) {
    return {
      palette: ['#0D1321', '#1D2D44', '#F97316', '#FBBF24', '#38BDF8'],
      motif: 'architectural',
    };
  }
  if (/forest|flower|garden|botan|leaf|jungle|bloom|nature|tree|flora/.test(combined)) {
    return {
      palette: ['#071E18', '#113A2F', '#10B981', '#34D399', '#FDE68A'],
      motif: 'botanical',
    };
  }
  if (/mountain|ocean|sunset|desert|valley|sea|lake|cloud|landscape|horizon|beach/.test(combined)) {
    return {
      palette: ['#13102B', '#3B1F4B', '#F43F5E', '#FB923C', '#FDE047'],
      motif: 'landscape',
    };
  }

  const palettes: Array<SvgArtDirection> = [
    { palette: ['#0B0F1F', '#1E1B4B', '#818CF8', '#EC4899', '#FDE68A'], motif: 'abstract' },
    { palette: ['#0A1622', '#16324F', '#06B6D4', '#3B82F6', '#F472B6'], motif: 'landscape' },
    { palette: ['#1A0B1E', '#3A1447', '#E11D48', '#F59E0B', '#FEF08A'], motif: 'cosmic' },
    { palette: ['#091A1D', '#133C42', '#14B8A6', '#84CC16', '#FEF9C3'], motif: 'botanical' },
    { palette: ['#111827', '#1F2937', '#60A5FA', '#A78BFA', '#F472B6'], motif: 'architectural' },
  ];
  return palettes[hashString(combined) % palettes.length];
}

async function resolveSvgArtDirection(
  prompt: string,
  style: string | undefined,
  provider: ProviderId | undefined,
  model: string | undefined
): Promise<SvgArtDirection> {
  const fallback = deterministicArtDirection(prompt, style);
  const validMotifs: SvgMotif[] = [
    'cyber',
    'cosmic',
    'landscape',
    'abstract',
    'botanical',
    'architectural',
  ];

  try {
    const res = await generateText({
      messages: [
        {
          role: 'user',
          content: `Choose a cohesive 5-color artistic palette and geometric visual motif for this image prompt: "${prompt.slice(0, 300)}" (style: "${style || 'cinematic'}").
Return ONLY JSON:
{"palette":["#deepBg1","#deepBg2","#primary","#accent","#highlight"],"motif":"cyber|cosmic|landscape|abstract|botanical|architectural"}`,
        },
      ],
      systemPrompt: 'Return strictly valid JSON for color palette art direction.',
      provider,
      model,
      temperature: 0.5,
      jsonMode: true,
      maxTokens: 160,
    });

    const parsed = extractJsonFromText<{ palette?: unknown[]; motif?: unknown }>(res.text);
    const rawPalette = Array.isArray(parsed?.palette) ? parsed.palette : [];
    const palette: [string, string, string, string, string] = [
      normalizeHex(rawPalette[0], fallback.palette[0]),
      normalizeHex(rawPalette[1], fallback.palette[1]),
      normalizeHex(rawPalette[2], fallback.palette[2]),
      normalizeHex(rawPalette[3], fallback.palette[3]),
      normalizeHex(rawPalette[4], fallback.palette[4]),
    ];
    const motifStr = typeof parsed?.motif === 'string' ? parsed.motif.trim().toLowerCase() : '';
    const motif = validMotifs.includes(motifStr as SvgMotif)
      ? (motifStr as SvgMotif)
      : fallback.motif;

    return { palette, motif };
  } catch {
    return fallback;
  }
}

function buildStylizedSvgArt(
  prompt: string,
  width: number,
  height: number,
  seed: number,
  direction: SvgArtDirection
): string {
  const rand = createRng(hashString(`${prompt}:${seed}`));
  const [bg1, bg2, primary, accent, highlight] = direction.palette;
  const cx = Math.round(width * (0.35 + rand() * 0.3));
  const cy = Math.round(height * (0.28 + rand() * 0.22));
  const minDim = Math.min(width, height);
  const orbR = Math.round(minDim * (0.14 + rand() * 0.08));

  // Starfield / luminous bokeh particles
  const particles: string[] = [];
  for (let i = 0; i < 42; i++) {
    const px = Math.round(rand() * width);
    const py = Math.round(rand() * height * 0.85);
    const pr = (0.8 + rand() * 3.2).toFixed(1);
    const op = (0.18 + rand() * 0.72).toFixed(2);
    const fill = i % 3 === 0 ? highlight : i % 3 === 1 ? accent : '#FFFFFF';
    particles.push(`<circle cx="${px}" cy="${py}" r="${pr}" fill="${fill}" opacity="${op}" />`);
  }

  // Soft atmospheric aurora / nebula ribbons
  const ribbonY1 = Math.round(height * (0.25 + rand() * 0.2));
  const ribbonY2 = Math.round(height * (0.45 + rand() * 0.2));
  const aurora = `
    <path d="M -50 ${ribbonY1} Q ${Math.round(width * 0.3)} ${ribbonY1 - Math.round(height * 0.18)}, ${Math.round(width * 0.6)} ${ribbonY1 + Math.round(height * 0.06)} T ${width + 50} ${ribbonY1 - Math.round(height * 0.08)}"
      fill="none" stroke="url(#ribbonGrad)" stroke-width="${Math.round(minDim * 0.075)}" stroke-linecap="round" opacity="0.34" filter="url(#softBlur)" />
    <path d="M -50 ${ribbonY2} Q ${Math.round(width * 0.45)} ${ribbonY2 + Math.round(height * 0.14)}, ${Math.round(width * 0.75)} ${ribbonY2 - Math.round(height * 0.1)} T ${width + 50} ${ribbonY2 + Math.round(height * 0.04)}"
      fill="none" stroke="${accent}" stroke-width="${Math.round(minDim * 0.045)}" stroke-linecap="round" opacity="0.24" filter="url(#softBlur)" />
  `;

  // Motif-specific artistic centerpiece & foreground layers
  let motifLayer = '';

  if (direction.motif === 'cyber') {
    const horizon = Math.round(height * 0.62);
    const gridLines: string[] = [];
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const y = Math.round(horizon + Math.pow(t, 1.7) * (height - horizon));
      gridLines.push(
        `<line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="${accent}" stroke-width="1.5" opacity="${(0.15 + t * 0.55).toFixed(2)}" />`
      );
    }
    for (let i = -8; i <= 8; i++) {
      const topX = Math.round(width * 0.5 + i * (width * 0.04));
      const botX = Math.round(width * 0.5 + i * (width * 0.18));
      gridLines.push(
        `<line x1="${topX}" y1="${horizon}" x2="${botX}" y2="${height}" stroke="${primary}" stroke-width="1.4" opacity="0.45" />`
      );
    }
    const sunStripes: string[] = [];
    for (let i = 0; i < 6; i++) {
      const sy = Math.round(cy + orbR * 0.1 + i * (orbR * 0.15));
      sunStripes.push(
        `<rect x="${cx - orbR}" y="${sy}" width="${orbR * 2}" height="${Math.round(3 + i * 2.5)}" fill="${bg1}" opacity="0.72" />`
      );
    }
    motifLayer = `
      <circle cx="${cx}" cy="${cy}" r="${orbR}" fill="url(#orbGrad)" filter="url(#glow)" />
      ${sunStripes.join('\n')}
      <rect x="0" y="${horizon}" width="${width}" height="${height - horizon}" fill="${bg1}" opacity="0.75" />
      ${gridLines.join('\n')}
      <polygon points="0,${horizon} ${Math.round(width * 0.18)},${Math.round(horizon - height * 0.16)} ${Math.round(width * 0.34)},${horizon}" fill="${bg2}" opacity="0.92" />
      <polygon points="${Math.round(width * 0.62)},${horizon} ${Math.round(width * 0.82)},${Math.round(horizon - height * 0.2)} ${width},${horizon}" fill="${bg2}" opacity="0.92" />
    `;
  } else if (direction.motif === 'architectural') {
    const horizon = Math.round(height * 0.72);
    const buildings: string[] = [];
    const towerCount = 13;
    const stepW = width / towerCount;
    for (let i = 0; i < towerCount; i++) {
      const bw = Math.round(stepW * (0.68 + rand() * 0.45));
      const bh = Math.round(height * (0.18 + rand() * 0.42));
      const bx = Math.round(i * stepW - stepW * 0.1);
      const by = horizon - bh + Math.round(height * 0.12);
      const shade = i % 2 === 0 ? bg1 : bg2;
      buildings.push(`<rect x="${bx}" y="${by}" width="${bw}" height="${height - by}" fill="${shade}" stroke="${primary}" stroke-opacity="0.22" stroke-width="1.2" />`);
      for (let wy = by + 16; wy < horizon + 40; wy += 24) {
        if (rand() > 0.35) {
          buildings.push(
            `<rect x="${bx + 10}" y="${wy}" width="${Math.max(8, bw - 20)}" height="5" rx="2" fill="${rand() > 0.5 ? highlight : accent}" opacity="${(0.18 + rand() * 0.5).toFixed(2)}" />`
          );
        }
      }
    }
    motifLayer = `
      <circle cx="${cx}" cy="${cy}" r="${orbR}" fill="url(#orbGrad)" filter="url(#glow)" opacity="0.92" />
      ${buildings.join('\n')}
      <rect x="0" y="${horizon + 40}" width="${width}" height="${height - horizon}" fill="url(#waterGrad)" opacity="0.55" />
    `;
  } else if (direction.motif === 'botanical') {
    const petals: string[] = [];
    const count = 9;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * 360 + rand() * 15;
      const len = Math.round(minDim * (0.22 + rand() * 0.18));
      const wid = Math.round(len * 0.34);
      const fill = i % 2 === 0 ? primary : accent;
      petals.push(
        `<ellipse cx="${cx}" cy="${cy - Math.round(len * 0.45)}" rx="${wid}" ry="${len}" fill="${fill}" opacity="${(0.24 + rand() * 0.28).toFixed(2)}" transform="rotate(${angle.toFixed(1)} ${cx} ${cy})" />`
      );
    }
    const leaves: string[] = [];
    for (let i = 0; i < 6; i++) {
      const lx = Math.round((i / 5) * width);
      const ly = height;
      const tipX = Math.round(lx + (rand() - 0.5) * width * 0.22);
      const tipY = Math.round(height * (0.48 + rand() * 0.26));
      leaves.push(
        `<path d="M ${lx} ${ly} Q ${Math.round((lx + tipX) / 2 - 40)} ${Math.round((ly + tipY) / 2)}, ${tipX} ${tipY} Q ${Math.round((lx + tipX) / 2 + 45)} ${Math.round((ly + tipY) / 2 + 20)}, ${lx + 24} ${ly} Z" fill="${i % 2 === 0 ? bg2 : primary}" opacity="0.72" />`
      );
    }
    motifLayer = `
      <circle cx="${cx}" cy="${cy}" r="${Math.round(orbR * 1.4)}" fill="url(#orbGrad)" opacity="0.4" filter="url(#softBlur)" />
      ${petals.join('\n')}
      <circle cx="${cx}" cy="${cy}" r="${Math.round(orbR * 0.36)}" fill="${highlight}" opacity="0.88" filter="url(#glow)" />
      ${leaves.join('\n')}
    `;
  } else if (direction.motif === 'cosmic') {
    const rings: string[] = [];
    for (let i = 0; i < 4; i++) {
      const rx = Math.round(orbR * (1.55 + i * 0.48));
      const ry = Math.round(rx * (0.28 + rand() * 0.14));
      const rot = (-24 + i * 11 + rand() * 8).toFixed(1);
      rings.push(
        `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="${i % 2 === 0 ? highlight : accent}" stroke-width="${(2.6 - i * 0.4).toFixed(1)}" opacity="${(0.65 - i * 0.12).toFixed(2)}" transform="rotate(${rot} ${cx} ${cy})" />`
      );
    }
    const moonX = Math.round(cx + orbR * 1.75 * (rand() > 0.5 ? 1 : -1));
    const moonY = Math.round(cy - orbR * 0.7);
    motifLayer = `
      ${rings.slice(0, 2).join('\n')}
      <circle cx="${cx}" cy="${cy}" r="${orbR}" fill="url(#orbGrad)" filter="url(#glow)" />
      <circle cx="${cx + Math.round(orbR * 0.28)}" cy="${cy + Math.round(orbR * 0.18)}" r="${Math.round(orbR * 0.92)}" fill="${bg1}" opacity="0.42" />
      ${rings.slice(2).join('\n')}
      <circle cx="${moonX}" cy="${moonY}" r="${Math.round(orbR * 0.26)}" fill="${accent}" opacity="0.85" />
    `;
  } else if (direction.motif === 'landscape') {
    const ridge = (baseY: number, amp: number, fill: string, opacity: number) => {
      const pts: string[] = [`M 0 ${height}`, `L 0 ${baseY}`];
      const segs = 7;
      for (let i = 1; i <= segs; i++) {
        const x = Math.round((i / segs) * width);
        const y = Math.round(baseY - Math.sin((i / segs) * Math.PI * (1 + rand())) * amp - (rand() - 0.5) * amp * 0.6);
        const cpx = Math.round(((i - 0.5) / segs) * width);
        const cpy = Math.round(y - amp * 0.25);
        pts.push(`Q ${cpx} ${cpy}, ${x} ${y}`);
      }
      pts.push(`L ${width} ${height}`, 'Z');
      return `<path d="${pts.join(' ')}" fill="${fill}" opacity="${opacity}" />`;
    };
    motifLayer = `
      <circle cx="${cx}" cy="${cy}" r="${orbR}" fill="url(#orbGrad)" filter="url(#glow)" />
      ${ridge(Math.round(height * 0.62), Math.round(height * 0.18), primary, 0.38)}
      ${ridge(Math.round(height * 0.72), Math.round(height * 0.15), bg2, 0.78)}
      ${ridge(Math.round(height * 0.83), Math.round(height * 0.11), bg1, 0.95)}
    `;
  } else {
    // Abstract geometric prisms & flowing glass orbs
    const shapes: string[] = [];
    for (let i = 0; i < 8; i++) {
      const sx = Math.round(width * (0.12 + rand() * 0.76));
      const sy = Math.round(height * (0.15 + rand() * 0.7));
      const sr = Math.round(minDim * (0.06 + rand() * 0.16));
      const fill = i % 3 === 0 ? primary : i % 3 === 1 ? accent : highlight;
      if (i % 2 === 0) {
        shapes.push(
          `<circle cx="${sx}" cy="${sy}" r="${sr}" fill="${fill}" opacity="${(0.18 + rand() * 0.32).toFixed(2)}" />`
        );
      } else {
        const p1 = `${sx},${sy - sr}`;
        const p2 = `${sx + sr},${sy + Math.round(sr * 0.7)}`;
        const p3 = `${sx - sr},${sy + Math.round(sr * 0.7)}`;
        shapes.push(
          `<polygon points="${p1} ${p2} ${p3}" fill="${fill}" opacity="${(0.16 + rand() * 0.3).toFixed(2)}" transform="rotate(${Math.round(rand() * 360)} ${sx} ${sy})" />`
        );
      }
    }
    motifLayer = `
      <circle cx="${cx}" cy="${cy}" r="${Math.round(orbR * 1.2)}" fill="url(#orbGrad)" filter="url(#glow)" opacity="0.88" />
      ${shapes.join('\n')}
      <circle cx="${cx}" cy="${cy}" r="${Math.round(orbR * 1.75)}" fill="none" stroke="${highlight}" stroke-width="2" opacity="0.38" stroke-dasharray="12 10" />
    `;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <linearGradient id="skyGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bg1}" />
      <stop offset="55%" stop-color="${bg2}" />
      <stop offset="100%" stop-color="${bg1}" />
    </linearGradient>
    <radialGradient id="haloGrad" cx="${Math.round((cx / width) * 100)}%" cy="${Math.round((cy / height) * 100)}%" r="60%">
      <stop offset="0%" stop-color="${primary}" stop-opacity="0.46" />
      <stop offset="48%" stop-color="${accent}" stop-opacity="0.16" />
      <stop offset="100%" stop-color="${bg1}" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="orbGrad" x1="20%" y1="0%" x2="80%" y2="100%">
      <stop offset="0%" stop-color="${highlight}" />
      <stop offset="52%" stop-color="${primary}" />
      <stop offset="100%" stop-color="${accent}" />
    </linearGradient>
    <linearGradient id="ribbonGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${primary}" stop-opacity="0.1" />
      <stop offset="50%" stop-color="${accent}" stop-opacity="0.9" />
      <stop offset="100%" stop-color="${highlight}" stop-opacity="0.2" />
    </linearGradient>
    <linearGradient id="waterGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${primary}" stop-opacity="0.45" />
      <stop offset="100%" stop-color="${bg1}" stop-opacity="0.95" />
    </linearGradient>
    <radialGradient id="vignette" cx="50%" cy="50%" r="72%">
      <stop offset="65%" stop-color="#000000" stop-opacity="0" />
      <stop offset="100%" stop-color="#000000" stop-opacity="0.52" />
    </radialGradient>
    <filter id="glow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="14" result="blur" />
      <feMerge>
        <feMergeNode in="blur" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
    <filter id="softBlur" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="24" />
    </filter>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#skyGrad)" />
  <rect width="${width}" height="${height}" fill="url(#haloGrad)" />
  ${aurora}
  ${particles.join('\n  ')}
  ${motifLayer}
  <rect width="${width}" height="${height}" fill="url(#vignette)" />
</svg>`;
}

export async function POST(req: Request) {
  const started = Date.now();

  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = ImageRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid image request payload' },
        { status: 400 }
      );
    }

    const {
      prompt,
      style,
      aspectRatio,
      negativePrompt,
      count,
      enhanceOnly,
      enhancePrompt,
      provider,
      model,
    } = parsed.data;

    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      return NextResponse.json({ error: 'Prompt cannot be empty' }, { status: 400 });
    }

    const geminiKey = resolveServerKey(req, 'x-gemini-api-key', 'GEMINI_API_KEY');
    const openaiKey = resolveServerKey(req, 'x-openai-api-key', 'OPENAI_API_KEY');
    const hfKey = resolveServerKey(req, 'x-hf-api-key', 'HF_API_KEY');
    const headerGeminiKey = (req.headers.get('x-gemini-api-key') || '').trim();

    const cleanStyle = normalizeStyle(style);
    const cleanNegative = negativePrompt?.trim() || undefined;

    if (enhanceOnly) {
      const enhanced = await enhancePromptWithLLM(
        cleanPrompt,
        cleanStyle,
        cleanNegative,
        provider as ProviderId | undefined,
        model,
        headerGeminiKey || undefined
      );
      return NextResponse.json(enhanced);
    }

    const safeCount = Math.min(4, Math.max(1, Math.round(Number(count) || 1)));
    const dims = ASPECT_DIMENSIONS[aspectRatio];

    // Preserve the user's exact prompt unless enhancePrompt === true.
    // When style is selected (and not "None"), append it cleanly without altering the subject.
    let finalPrompt = cleanStyle ? `${cleanPrompt}, ${cleanStyle} style` : cleanPrompt;

    if (enhancePrompt) {
      const enhanced = await enhancePromptWithLLM(
        cleanPrompt,
        cleanStyle,
        cleanNegative,
        provider as ProviderId | undefined,
        model,
        headerGeminiKey || undefined
      );
      finalPrompt = enhanced.enhancedPrompt;
    }

    const baseSeed = Math.floor(Math.random() * 900_000_000) + 100_000;
    const seeds = Array.from({ length: safeCount }, (_, i) => baseSeed + i * 7919);

    let cachedSvgDirectionPromise: Promise<SvgArtDirection> | null = null;
    const getSvgDirection = () => {
      if (!cachedSvgDirectionPromise) {
        cachedSvgDirectionPromise = resolveSvgArtDirection(
          finalPrompt,
          cleanStyle,
          provider as ProviderId | undefined,
          model
        );
      }
      return cachedSvgDirectionPromise;
    };

    const generateOne = async (seed: number): Promise<GeneratedImageItem> => {
      // a) Gemini Flagship Image Generation (Nano Banana Pro -> 3 -> 2 -> 2 Lite -> 2.5)
      const geminiResult = await tryGeminiImage(
        geminiKey,
        finalPrompt,
        cleanNegative,
        aspectRatio,
        seed,
        safeCount > 1
      );
      if (geminiResult) {
        return {
          dataUrl: geminiResult.dataUrl,
          seed,
          width: dims.width,
          height: dims.height,
          engine: geminiResult.engine,
        };
      }

      // b) OpenAI Images
      const openaiUrl = await tryOpenAIImage(openaiKey, finalPrompt, dims.openaiSize);
      if (openaiUrl) {
        return {
          dataUrl: openaiUrl,
          seed,
          width: dims.width,
          height: dims.height,
          engine: 'openai-image',
        };
      }

      // c) Hugging Face Router (FLUX.1-schnell)
      const hfUrl = await tryHuggingFaceImage(
        hfKey,
        finalPrompt,
        cleanNegative,
        dims.width,
        dims.height,
        seed
      );
      if (hfUrl) {
        return {
          dataUrl: hfUrl,
          seed,
          width: dims.width,
          height: dims.height,
          engine: 'hf-flux',
        };
      }

      // d) Pollinations.ai (FLUX, free no-key fallback)
      const pollinationsPrompt = cleanNegative
        ? `${finalPrompt}, avoid ${cleanNegative}`
        : finalPrompt;
      const pollinationsUrl = await tryPollinationsImage(
        pollinationsPrompt,
        dims.width,
        dims.height,
        seed
      );
      if (pollinationsUrl) {
        return {
          dataUrl: pollinationsUrl,
          seed,
          width: dims.width,
          height: dims.height,
          engine: 'pollinations',
        };
      }

      // e) Guaranteed Stylized AI SVG Art Fallback
      const direction = await getSvgDirection();
      const svg = buildStylizedSvgArt(finalPrompt, dims.width, dims.height, seed, direction);
      const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg, 'utf-8').toString('base64')}`;

      return {
        dataUrl,
        seed,
        width: dims.width,
        height: dims.height,
        engine: 'svg-studio',
      };
    };

    const images = await Promise.all(seeds.map((seed) => generateOne(seed)));

    return NextResponse.json({
      images,
      engine: images[0]?.engine || 'svg-studio',
      finalPrompt,
      latencyMs: Date.now() - started,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Image generation failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

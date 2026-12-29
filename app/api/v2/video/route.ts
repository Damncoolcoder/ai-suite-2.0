import { NextResponse } from 'next/server';
import { z } from 'zod';
import { extractJsonFromText, generateText } from '@/lib/ai-router';
import { resolveServerKey } from '@/lib/byok';
import type { ProviderId } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ProviderSchema = z.enum(['auto', 'gemini', 'openai', 'ollama', 'spring']);
const VideoAspectSchema = z.enum(['16:9', '9:16', '1:1']);

type VideoAspectRatio = z.infer<typeof VideoAspectSchema>;
type CameraMove = 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right' | 'orbit';
type MoodIcon = 'spark' | 'wave' | 'grid' | 'stars' | 'pulse' | 'horizon';

const VideoRequestSchema = z.object({
  prompt: z.string().optional().default(''),
  style: z.string().optional(),
  aspectRatio: VideoAspectSchema.optional().default('16:9'),
  sceneCount: z.coerce.number().optional().default(4),
  regenerateSceneOnly: z.boolean().optional().default(false),
  visualPrompt: z.string().optional(),
  sceneIndex: z.coerce.number().optional(),
  provider: ProviderSchema.optional(),
  model: z.string().optional(),
});

export interface StoryboardScene {
  index: number;
  durationSec: number;
  headline: string;
  caption: string;
  visualPrompt: string;
  cameraMove: CameraMove;
  moodIcon: MoodIcon;
  palette: [string, string, string];
  narration: string;
  imageDataUrl?: string;
  imageEngine?: string;
}

const VIDEO_DIMENSIONS: Record<VideoAspectRatio, { width: number; height: number }> = {
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 720, height: 1280 },
  '1:1': { width: 1024, height: 1024 },
};

const SCENE_GEMINI_MODELS: ReadonlyArray<{ model: string; engine: string }> = [
  { model: 'gemini-3.1-flash-image', engine: 'nano-banana-2' },
  { model: 'gemini-3.1-flash-lite-image', engine: 'nano-banana-2-lite' },
  { model: 'gemini-2.5-flash-image', engine: 'gemini-2.5-flash-image' },
];

export interface VideoStoryboard {
  title: string;
  tagline: string;
  style: string;
  aspectRatio: VideoAspectRatio;
  scenes: StoryboardScene[];
}

const VALID_CAMERA_MOVES: readonly CameraMove[] = [
  'zoom-in',
  'zoom-out',
  'pan-left',
  'pan-right',
  'orbit',
];

const VALID_MOOD_ICONS: readonly MoodIcon[] = [
  'spark',
  'wave',
  'grid',
  'stars',
  'pulse',
  'horizon',
];

function clampInt(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(val)));
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function normalizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9A-Fa-f]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`.toUpperCase();
  }
  return fallback;
}

function getStylePalettes(style: string): Array<[string, string, string]> {
  const s = style.toLowerCase();
  if (/cyber|neon|sci-fi|tech|futur/.test(s)) {
    return [
      ['#0B1026', '#6366F1', '#00F5D4'],
      ['#13092B', '#EC4899', '#38BDF8'],
      ['#091B29', '#06B6D4', '#A855F7'],
      ['#1A0B2E', '#F43F5E', '#22D3EE'],
      ['#071426', '#3B82F6', '#FDE047'],
      ['#120824', '#8B5CF6', '#34D399'],
    ];
  }
  if (/minimal|product|clean|editorial|modern/.test(s)) {
    return [
      ['#0F172A', '#334155', '#38BDF8'],
      ['#111827', '#4F46E5', '#A5B4FC'],
      ['#18181B', '#0EA5E9', '#E0F2FE'],
      ['#0C1222', '#6366F1', '#F472B6'],
      ['#1E293B', '#14B8A6', '#99F6E4'],
      ['#090D16', '#818CF8', '#FDE68A'],
    ];
  }
  if (/warm|sunset|nature|documentary|organic/.test(s)) {
    return [
      ['#1C1224', '#EA580C', '#FDE047'],
      ['#13241E', '#10B981', '#A7F3D0'],
      ['#1E1B2E', '#F43F5E', '#FDBA74'],
      ['#0E1F2F', '#0284C7', '#7DD3FC'],
      ['#241418', '#D97706', '#FEF08A'],
      ['#161A2B', '#8B5CF6', '#F9A8D4'],
    ];
  }
  return [
    ['#0D1128', '#6366F1', '#38BDF8'],
    ['#1A1033', '#A855F7', '#F472B6'],
    ['#0B1F2A', '#14B8A6', '#FDE047'],
    ['#211024', '#EC4899', '#FB923C'],
    ['#0E172A', '#3B82F6', '#34D399'],
    ['#161130', '#818CF8', '#FDE68A'],
  ];
}

function buildSceneImagePrompt(
  visualPrompt: string,
  style: string,
  overallSubject?: string
): string {
  const cleanVisual = visualPrompt.trim();
  const cleanStyle = style.trim();
  const styleClause =
    cleanStyle && !cleanVisual.toLowerCase().includes(cleanStyle.toLowerCase())
      ? `, ${cleanStyle} style`
      : '';
  const subjectClause =
    overallSubject &&
    overallSubject.trim().length > 0 &&
    !cleanVisual.toLowerCase().includes(overallSubject.trim().toLowerCase().slice(0, 24))
      ? ` Depicting ${overallSubject.trim()}.`
      : '';
  return `${cleanVisual}${styleClause}.${subjectClause} Crisp cinematic film still, rich detail, no text overlays, no watermarks, no UI borders.`.trim();
}

async function tryGeminiSceneImage(
  geminiKey: string,
  scenePrompt: string,
  aspectRatio: VideoAspectRatio
): Promise<{ imageDataUrl: string; imageEngine: string } | null> {
  if (!geminiKey) return null;

  for (const { model, engine } of SCENE_GEMINI_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;

    const bodies: Array<Record<string, unknown>> = [
      {
        contents: [{ role: 'user', parts: [{ text: scenePrompt }] }],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE'],
          imageConfig: { aspectRatio },
        },
      },
      {
        contents: [
          {
            role: 'user',
            parts: [{ text: `${scenePrompt}\nAspect ratio: ${aspectRatio}` }],
          },
        ],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE'],
        },
      },
    ];

    for (let attempt = 0; attempt < bodies.length; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bodies[attempt]),
          signal: AbortSignal.timeout(22000),
        });

        if (!res.ok) {
          if (attempt === 0 && res.status === 400) continue;
          break;
        }

        const data = (await res.json()) as {
          candidates?: Array<{
            content?: {
              parts?: Array<{
                inlineData?: { mimeType?: string; data?: string };
                inline_data?: { mime_type?: string; data?: string };
              }>;
            };
          }>;
        };

        const parts = data?.candidates?.[0]?.content?.parts || [];
        for (const part of parts) {
          const inline = part.inlineData || part.inline_data;
          const b64 = inline?.data;
          const mime = (
            part.inlineData?.mimeType ||
            part.inline_data?.mime_type ||
            'image/png'
          ).trim();
          if (b64 && b64.length > 200) {
            return {
              imageDataUrl: `data:${mime};base64,${b64}`,
              imageEngine: engine,
            };
          }
        }
        break;
      } catch {
        break;
      }
    }
  }
  return null;
}

async function tryHfSceneImage(
  hfKey: string,
  scenePrompt: string,
  width: number,
  height: number,
  seed: number
): Promise<{ imageDataUrl: string; imageEngine: string } | null> {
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
          inputs: scenePrompt,
          parameters: { width, height, seed },
        }),
        signal: AbortSignal.timeout(18000),
      }
    );

    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/')) return null;

    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength < 1000) return null;

    const mime = contentType.split(';')[0].trim() || 'image/png';
    return {
      imageDataUrl: `data:${mime};base64,${Buffer.from(arrayBuf).toString('base64')}`,
      imageEngine: 'hf-flux',
    };
  } catch {
    return null;
  }
}

async function tryPollinationsSceneImage(
  scenePrompt: string,
  width: number,
  height: number,
  seed: number
): Promise<{ imageDataUrl: string; imageEngine: string } | null> {
  const encoded = encodeURIComponent(scenePrompt.trim().replace(/\s+/g, ' ').slice(0, 1200));
  const url = `https://image.pollinations.ai/prompt/${encoded}?width=${width}&height=${height}&seed=${seed}&model=flux&nologo=true`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'image/*' },
      signal: AbortSignal.timeout(18000),
      cache: 'no-store',
    });

    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/') || contentType.includes('svg')) return null;

    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength < 1500) return null;

    const mime = contentType.split(';')[0].trim() || 'image/jpeg';
    return {
      imageDataUrl: `data:${mime};base64,${Buffer.from(arrayBuf).toString('base64')}`,
      imageEngine: 'pollinations',
    };
  } catch {
    return null;
  }
}

async function generateSceneImage(params: {
  visualPrompt: string;
  style: string;
  aspectRatio: VideoAspectRatio;
  overallSubject?: string;
  seed: number;
  geminiKey: string;
  hfKey: string;
}): Promise<{ imageDataUrl: string; imageEngine: string } | null> {
  const { visualPrompt, style, aspectRatio, overallSubject, seed, geminiKey, hfKey } = params;
  const dims = VIDEO_DIMENSIONS[aspectRatio];
  const scenePrompt = buildSceneImagePrompt(visualPrompt, style, overallSubject);

  // 1) Gemini fast image models (3.1-flash-image -> 3.1-flash-lite-image -> 2.5-flash-image)
  const geminiImg = await tryGeminiSceneImage(geminiKey, scenePrompt, aspectRatio);
  if (geminiImg) return geminiImg;

  // 2) Hugging Face FLUX (when HF key is configured)
  const hfImg = await tryHfSceneImage(hfKey, scenePrompt, dims.width, dims.height, seed);
  if (hfImg) return hfImg;

  // 3) Pollinations.ai (FLUX, free permanent no-key fallback)
  return tryPollinationsSceneImage(scenePrompt, dims.width, dims.height, seed);
}

function buildFallbackStoryboard(
  prompt: string,
  style: string,
  aspectRatio: VideoAspectRatio,
  sceneCount: number
): VideoStoryboard {
  const cleanSubject = prompt.trim();
  const shortSubject = cleanSubject.slice(0, 64);
  const titleWords = cleanSubject
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());

  const title = titleWords.length > 0 ? titleWords.join(' ') : 'Cinematic Vision';
  const palettes = getStylePalettes(style);
  const hash = hashString(`${cleanSubject}:${style}`);

  const templates: Array<{
    headline: string;
    caption: string;
    visualFocus: string;
    cameraMove: CameraMove;
    moodIcon: MoodIcon;
    durationSec: number;
    narration: string;
  }> = [
    {
      headline: `${title}: Opening`,
      caption: `Wide establishing view of ${shortSubject}.`,
      visualFocus: `Wide atmospheric establishing shot of ${cleanSubject}, dramatic volumetric lighting, sharp cinematic focus, ${style} cinematography`,
      cameraMove: 'zoom-in',
      moodIcon: 'horizon',
      durationSec: 4,
      narration: `We open on ${cleanSubject}, setting the scene in vivid detail.`,
    },
    {
      headline: 'Closer Perspective',
      caption: `Close tracking shot capturing the details of ${shortSubject}.`,
      visualFocus: `Dynamic medium close-up tracking shot exploring the core textures and action of ${cleanSubject}, shallow depth of field, ${style} cinematography`,
      cameraMove: 'pan-right',
      moodIcon: 'wave',
      durationSec: 4,
      narration: `Moving closer, every distinct detail of ${shortSubject} comes sharply into focus.`,
    },
    {
      headline: 'Peak Action',
      caption: `Orbiting view at the height of ${shortSubject}.`,
      visualFocus: `Dramatic orbiting hero shot centering directly on ${cleanSubject} in motion, glowing rim light, high contrast, ${style} visual language`,
      cameraMove: 'orbit',
      moodIcon: 'pulse',
      durationSec: 4,
      narration: `Energy builds as ${shortSubject} reaches its most striking moment.`,
    },
    {
      headline: 'Full Panorama',
      caption: `Pulling back to reveal the full scale of ${shortSubject}.`,
      visualFocus: `Sweeping hero reveal showcasing the entire scene of ${cleanSubject} with rich environmental depth and luminous highlights, ${style} color grading`,
      cameraMove: 'zoom-out',
      moodIcon: 'spark',
      durationSec: 5,
      narration: `Stepping back reveals the complete scale and atmosphere of ${shortSubject}.`,
    },
    {
      headline: 'Signature Detail',
      caption: `Macro study highlighting craftsmanship in ${shortSubject}.`,
      visualFocus: `Crisp macro panning shot focusing on fine defining elements of ${cleanSubject}, moody key lighting, ${style} look`,
      cameraMove: 'pan-left',
      moodIcon: 'grid',
      durationSec: 3,
      narration: `Even the smallest details of ${shortSubject} reinforce the visual story.`,
    },
    {
      headline: 'Final Frame',
      caption: `Closing vista of ${shortSubject} fading into the horizon.`,
      visualFocus: `Epic closing wide vista of ${cleanSubject} under dramatic atmospheric light, serene and memorable final composition, ${style} finale`,
      cameraMove: 'zoom-in',
      moodIcon: 'stars',
      durationSec: 5,
      narration: `A lasting final view of ${shortSubject} closes the sequence.`,
    },
  ];

  const scenes: StoryboardScene[] = Array.from({ length: sceneCount }, (_, i) => {
    // Pick opening, middle beats, and closing finale coherently
    const tplIndex =
      i === sceneCount - 1 && sceneCount < templates.length
        ? templates.length - 1
        : i % templates.length;
    const tpl = templates[tplIndex];
    const palette = palettes[(i + hash) % palettes.length];

    return {
      index: i,
      durationSec: tpl.durationSec,
      headline: tpl.headline,
      caption: tpl.caption,
      visualPrompt: tpl.visualFocus,
      cameraMove: tpl.cameraMove,
      moodIcon: tpl.moodIcon,
      palette,
      narration: tpl.narration,
    };
  });

  return {
    title,
    tagline: `A ${sceneCount}-scene ${style.toLowerCase()} motion story.`,
    style,
    aspectRatio,
    scenes,
  };
}

function sanitizeStoryboard(
  raw: unknown,
  fallback: VideoStoryboard,
  sceneCount: number
): VideoStoryboard {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;

  const title =
    typeof obj.title === 'string' && obj.title.trim().length > 0
      ? obj.title.trim().slice(0, 90)
      : fallback.title;
  const tagline =
    typeof obj.tagline === 'string' && obj.tagline.trim().length > 0
      ? obj.tagline.trim().slice(0, 160)
      : fallback.tagline;
  const style =
    typeof obj.style === 'string' && obj.style.trim().length > 0
      ? obj.style.trim().slice(0, 60)
      : fallback.style;

  const rawScenes = Array.isArray(obj.scenes) ? obj.scenes : [];
  const scenes: StoryboardScene[] = Array.from({ length: sceneCount }, (_, i) => {
    const fb = fallback.scenes[i];
    const candidate = rawScenes[i];
    if (!candidate || typeof candidate !== 'object') return fb;
    const s = candidate as Record<string, unknown>;

    const durNum = Number(s.durationSec);
    const durationSec = clampInt(Number.isFinite(durNum) ? durNum : fb.durationSec, 3, 5);

    const headline =
      typeof s.headline === 'string' && s.headline.trim().length > 0
        ? s.headline.trim().slice(0, 72)
        : fb.headline;
    const caption =
      typeof s.caption === 'string' && s.caption.trim().length > 0
        ? s.caption.trim().slice(0, 180)
        : fb.caption;
    const visualPrompt =
      typeof s.visualPrompt === 'string' && s.visualPrompt.trim().length > 0
        ? s.visualPrompt.trim().slice(0, 320)
        : fb.visualPrompt;
    const narration =
      typeof s.narration === 'string' && s.narration.trim().length > 0
        ? s.narration.trim().slice(0, 220)
        : fb.narration;

    const rawMove = typeof s.cameraMove === 'string' ? s.cameraMove.trim().toLowerCase() : '';
    const cameraMove = VALID_CAMERA_MOVES.includes(rawMove as CameraMove)
      ? (rawMove as CameraMove)
      : fb.cameraMove;

    const rawIcon = typeof s.moodIcon === 'string' ? s.moodIcon.trim().toLowerCase() : '';
    const moodIcon = VALID_MOOD_ICONS.includes(rawIcon as MoodIcon)
      ? (rawIcon as MoodIcon)
      : fb.moodIcon;

    const rawPalette = Array.isArray(s.palette) ? s.palette : [];
    const palette: [string, string, string] = [
      normalizeHexColor(rawPalette[0], fb.palette[0]),
      normalizeHexColor(rawPalette[1], fb.palette[1]),
      normalizeHexColor(rawPalette[2], fb.palette[2]),
    ];

    return {
      index: i,
      durationSec,
      headline,
      caption,
      visualPrompt,
      cameraMove,
      moodIcon,
      palette,
      narration,
    };
  });

  return {
    title,
    tagline,
    style,
    aspectRatio: fallback.aspectRatio,
    scenes,
  };
}

async function callGeminiJsonWithKey(
  apiKey: string,
  userContent: string,
  systemPrompt: string,
  maxTokens = 2800
): Promise<{ text: string; provider: string; model: string } | null> {
  if (!apiKey) return null;
  const candidates = [
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-flash-latest',
    'gemini-2.5-flash',
  ];
  for (const model of candidates) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: userContent }] }],
          systemInstruction: { parts: [{ text: systemPrompt }] },
          generationConfig: {
            temperature: 0.65,
            maxOutputTokens: maxTokens,
            responseMimeType: 'application/json',
          },
        }),
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = (data?.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || '')
        .join('')
        .trim();
      if (text) return { text, provider: 'gemini', model };
    } catch {
      // Try next candidate
    }
  }
  return null;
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

    const parsed = VideoRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid video storyboard request' },
        { status: 400 }
      );
    }

    const {
      prompt,
      style,
      aspectRatio,
      sceneCount,
      regenerateSceneOnly,
      visualPrompt,
      sceneIndex,
      provider,
      model,
    } = parsed.data;

    const geminiKey = resolveServerKey(req, 'x-gemini-api-key', 'GEMINI_API_KEY');
    const hfKey = resolveServerKey(req, 'x-hf-api-key', 'HF_API_KEY');
    const safeStyle = style?.trim() || 'Cinematic Motion';

    // Fast path: regenerate a single scene's real AI visual on demand
    if (regenerateSceneOnly) {
      const targetVisualPrompt = (visualPrompt || prompt || '').trim();
      if (!targetVisualPrompt) {
        return NextResponse.json(
          { error: 'visualPrompt is required to regenerate a scene image.' },
          { status: 400 }
        );
      }

      const seed = Math.floor(Math.random() * 900_000_000) + 100_000;
      const generated = await generateSceneImage({
        visualPrompt: targetVisualPrompt,
        style: safeStyle,
        aspectRatio,
        overallSubject: prompt.trim() || undefined,
        seed,
        geminiKey,
        hfKey,
      });

      if (!generated) {
        return NextResponse.json(
          { error: 'Scene image regeneration failed across all image providers. Please try again.' },
          { status: 502 }
        );
      }

      return NextResponse.json({
        imageDataUrl: generated.imageDataUrl,
        imageEngine: generated.imageEngine,
        sceneIndex,
        visualPrompt: targetVisualPrompt,
        latencyMs: Date.now() - started,
      });
    }

    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      return NextResponse.json({ error: 'Prompt is required' }, { status: 400 });
    }

    const safeSceneCount = clampInt(Number(sceneCount) || 4, 3, 6);

    const fallback = buildFallbackStoryboard(
      cleanPrompt,
      safeStyle,
      aspectRatio,
      safeSceneCount
    );

    const userPrompt = `Direct a complete ${safeSceneCount}-scene motion video storyboard for:
Concept: "${cleanPrompt}"
Visual Style: "${safeStyle}"
Aspect Ratio: "${aspectRatio}"

Return ONLY valid JSON matching this exact schema:
{
  "title": "Punchy Video Title directly about the Concept",
  "tagline": "Short 1-sentence hook specifically about the Concept",
  "style": "${safeStyle}",
  "aspectRatio": "${aspectRatio}",
  "scenes": [
    {
      "index": 0,
      "durationSec": 4,
      "headline": "Short 2-5 word on-screen title directly tied to this scene",
      "caption": "Concise 1-sentence subtitle describing what happens in this scene",
      "visualPrompt": "Concrete, vivid AI image-generation description of this exact frame (subject, pose/action, setting, lighting, camera angle, ${safeStyle} look, no text)",
      "cameraMove": "zoom-in",
      "moodIcon": "spark",
      "palette": ["#0F172A", "#6366F1", "#38BDF8"],
      "narration": "1-2 short voiceover sentences specifically narrating this scene"
    }
  ]
}

Strict Accuracy & Formatting Rules:
- STRICT PROMPT FIDELITY: Every single scene's "visualPrompt", "headline", "caption", and "narration" MUST concretely and accurately depict the user's exact subject ("${cleanPrompt}"). NEVER write generic filler or abstract buzzwords.
- Each "visualPrompt" will be sent directly to an AI image generator to render that scene's frame: make it visually specific, faithful to "${cleanPrompt}", consistent across scenes, and free of on-screen text or watermarks.
- Return exactly ${safeSceneCount} scenes with "index" from 0 to ${safeSceneCount - 1}.
- "durationSec" MUST be an integer from 3 to 5.
- "cameraMove" MUST be one of: "zoom-in", "zoom-out", "pan-left", "pan-right", "orbit".
- "moodIcon" MUST be one of: "spark", "wave", "grid", "stars", "pulse", "horizon".
- "palette" MUST be an array of 3 valid 6-digit hex color strings (e.g. "#0F172A", "#6366F1", "#38BDF8") starting with a dark/rich background tone and two harmonious luminous accents.
- Vary camera angles, camera moves, icons, and palettes across scenes for strong cinematic pacing.
- Output ONLY raw JSON.`;

    let storyboard = fallback;
    let usedProvider = 'fallback-director';
    let usedModel = 'storyboard-studio';
    const headerGeminiKey = (req.headers.get('x-gemini-api-key') || '').trim();
    const directorSystemPrompt =
      'You are an Emmy-winning creative director and motion storyboard artist. Follow the user subject with strict visual fidelity and zero generic filler. Output strictly valid JSON with zero extra commentary.';

    try {
      const directByok = headerGeminiKey
        ? await callGeminiJsonWithKey(headerGeminiKey, userPrompt, directorSystemPrompt, 2800)
        : null;
      const result =
        directByok ??
        (await generateText({
          messages: [{ role: 'user', content: userPrompt }],
          systemPrompt: directorSystemPrompt,
          provider: provider as ProviderId | undefined,
          model,
          temperature: 0.65,
          jsonMode: true,
          maxTokens: 2800,
        }));

      const extracted = extractJsonFromText<unknown>(result.text);
      storyboard = sanitizeStoryboard(extracted, fallback, safeSceneCount);
      usedProvider = result.provider;
      usedModel = result.model;
    } catch {
      // Deterministic subject-faithful storyboard fallback already prepared
    }

    // Generate a REAL AI image for EVERY scene in parallel
    const baseSeed = Math.floor(Math.random() * 900_000_000) + 100_000;
    const scenesWithImages = await Promise.all(
      storyboard.scenes.map(async (scene, idx): Promise<StoryboardScene> => {
        const img = await generateSceneImage({
          visualPrompt: scene.visualPrompt,
          style: storyboard.style || safeStyle,
          aspectRatio: storyboard.aspectRatio,
          overallSubject: cleanPrompt,
          seed: baseSeed + idx * 7919,
          geminiKey,
          hfKey,
        });

        if (!img) return scene;
        return {
          ...scene,
          imageDataUrl: img.imageDataUrl,
          imageEngine: img.imageEngine,
        };
      })
    );

    storyboard = {
      ...storyboard,
      scenes: scenesWithImages,
    };

    const renderedImageCount = scenesWithImages.filter((s) => Boolean(s.imageDataUrl)).length;

    return NextResponse.json({
      storyboard,
      renderedImageCount,
      provider: usedProvider,
      model: usedModel,
      latencyMs: Date.now() - started,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Video storyboard generation failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

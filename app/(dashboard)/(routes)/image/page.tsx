'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Cpu,
  Download,
  Expand,
  History,
  ImageIcon,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wand2,
  X,
  ZoomIn,
} from 'lucide-react';

import { useAIWorkspace } from '@/components/theme-provider';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { getByokHeaders } from '@/lib/byok';
import { recordUsageEvent, uid } from '@/lib/storage';
import { cn } from '@/lib/utils';

type AspectRatio = '1:1' | '16:9' | '9:16' | '4:3';
type BatchCount = 1 | 2 | 4;

interface GeneratedImageItem {
  dataUrl: string;
  seed: number;
  width: number;
  height: number;
  engine: string;
}

interface ImageEnhanceResponse {
  enhancedPrompt: string;
  provider?: string;
  model?: string;
  latencyMs?: number;
  error?: string;
}

interface ImageGenerateResponse {
  images: GeneratedImageItem[];
  finalPrompt: string;
  latencyMs?: number;
  provider?: string;
  model?: string;
  error?: string;
}

interface SavedGalleryItem {
  id: string;
  dataUrl: string;
  prompt: string;
  finalPrompt: string;
  negativePrompt?: string;
  style: string;
  aspectRatio: AspectRatio;
  seed: number;
  width: number;
  height: number;
  engine: string;
  createdAt: number;
}

interface LightboxEntry {
  id: string;
  dataUrl: string;
  prompt: string;
  finalPrompt: string;
  negativePrompt?: string;
  style: string;
  aspectRatio: AspectRatio;
  seed: number;
  width: number;
  height: number;
  engine: string;
  createdAt: number;
}

const GALLERY_STORAGE_KEY = 'aisuite2_image_gallery';
const GALLERY_MAX_ITEMS = 12;

interface StylePreset {
  id: string;
  label: string;
  accent: string;
  swatch: string;
  hint: string;
}

const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'None (Exact Prompt)',
    label: 'None (Exact Prompt)',
    accent: 'from-slate-500 to-zinc-600',
    swatch: 'bg-gradient-to-br from-slate-400 to-zinc-600',
    hint: 'Faithfully follows your exact prompt with no added style overrides',
  },
  {
    id: 'Photorealistic',
    label: 'Photorealistic',
    accent: 'from-amber-500 to-orange-500',
    swatch: 'bg-gradient-to-br from-amber-400 to-orange-600',
    hint: '85mm lens, natural lighting, ultra-detailed',
  },
  {
    id: 'Cyberpunk Neon',
    label: 'Cyberpunk Neon',
    accent: 'from-fuchsia-500 to-cyan-500',
    swatch: 'bg-gradient-to-br from-fuchsia-500 to-cyan-400',
    hint: 'Rain-slick streets, magenta & cyan glow',
  },
  {
    id: 'Anime Studio',
    label: 'Anime Studio',
    accent: 'from-pink-500 to-rose-500',
    swatch: 'bg-gradient-to-br from-pink-400 to-indigo-500',
    hint: 'Hand-painted cel shading, luminous skies',
  },
  {
    id: '3D Isometric',
    label: '3D Isometric',
    accent: 'from-violet-500 to-indigo-500',
    swatch: 'bg-gradient-to-br from-violet-400 to-blue-600',
    hint: 'Octane render, tactile miniature diorama',
  },
  {
    id: 'Minimalist Vector',
    label: 'Minimalist Vector',
    accent: 'from-emerald-500 to-teal-500',
    swatch: 'bg-gradient-to-br from-emerald-400 to-teal-600',
    hint: 'Clean geometric shapes, editorial palette',
  },
  {
    id: 'Cinematic Oil',
    label: 'Cinematic Oil',
    accent: 'from-yellow-500 to-red-500',
    swatch: 'bg-gradient-to-br from-yellow-500 to-red-600',
    hint: 'Dramatic chiaroscuro brushwork, gallery grade',
  },
];

const ASPECT_RATIOS: {
  value: AspectRatio;
  label: string;
  desc: string;
  boxClass: string;
}[] = [
  { value: '1:1', label: '1:1', desc: 'Square', boxClass: 'w-4 h-4' },
  { value: '16:9', label: '16:9', desc: 'Wide', boxClass: 'w-5 h-3' },
  { value: '9:16', label: '9:16', desc: 'Portrait', boxClass: 'w-3 h-5' },
  { value: '4:3', label: '4:3', desc: 'Classic', boxClass: 'w-4 h-3' },
];

const BATCH_COUNTS: BatchCount[] = [1, 2, 4];

const QUICK_STARTERS: {
  title: string;
  prompt: string;
  style: string;
  aspectRatio: AspectRatio;
}[] = [
  {
    title: 'Neon Tokyo Rooftop',
    prompt:
      'A lone explorer on a rain-drenched Neo-Tokyo rooftop overlooking holographic skyscrapers and flying traffic, moody volumetric fog, reflections on wet concrete',
    style: 'Cyberpunk Neon',
    aspectRatio: '16:9',
  },
  {
    title: 'Swiss Alps Cabin',
    prompt:
      'A warm timber A-frame cabin nestled beside an emerald alpine lake in the Swiss Alps at golden hour, snow-dusted peaks mirrored in crystal water, crisp photography',
    style: 'Photorealistic',
    aspectRatio: '4:3',
  },
  {
    title: 'Isometric AI Lab',
    prompt:
      'A cozy futuristic AI robotics workshop diorama with glowing holographic monitors, tiny potted plants, warm desk lamps, and sleek glass servers',
    style: '3D Isometric',
    aspectRatio: '1:1',
  },
  {
    title: 'Floating Sky Island',
    prompt:
      'A lush floating island with a windmill, cascading waterfalls into cotton clouds, and a small airship anchored by a wooden dock under a pastel sunset',
    style: 'Anime Studio',
    aspectRatio: '16:9',
  },
  {
    title: 'Minimalist Mountain Poster',
    prompt:
      'Geometric midnight mountain range beneath a glowing crescent moon and layered teal auroras, bold Swiss poster aesthetic, crisp vector curves',
    style: 'Minimalist Vector',
    aspectRatio: '9:16',
  },
];

const NEGATIVE_SUGGESTIONS = [
  'blurry',
  'low quality',
  'watermark',
  'distorted anatomy',
  'oversaturated',
  'text artifacts',
];

function getEngineBadgeStyle(engine: string): {
  label: string;
  className: string;
} {
  const lower = (engine || '').toLowerCase();
  if (lower === 'nano-banana-pro' || lower.includes('nano-banana-pro')) {
    return {
      label: 'Nano Banana Pro',
      className:
        'bg-amber-500/20 text-amber-600 dark:text-amber-300 border-amber-500/40',
    };
  }
  if (lower === 'nano-banana-3' || lower.includes('nano-banana-3')) {
    return {
      label: 'Nano Banana 3',
      className:
        'bg-yellow-500/20 text-yellow-700 dark:text-yellow-300 border-yellow-500/40',
    };
  }
  if (lower === 'nano-banana-2' || lower.includes('nano-banana-2')) {
    return {
      label: 'Nano Banana 2',
      className:
        'bg-lime-500/15 text-lime-700 dark:text-lime-300 border-lime-500/35',
    };
  }
  if (lower === 'gemini-image' || lower.includes('gemini') || lower.includes('imagen')) {
    return {
      label: 'Gemini Image',
      className:
        'bg-blue-500/15 text-blue-600 dark:text-blue-300 border-blue-500/30',
    };
  }
  if (lower === 'openai-image' || lower.includes('openai') || lower.includes('dall') || lower.includes('gpt')) {
    return {
      label: 'OpenAI Image',
      className:
        'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
    };
  }
  if (lower === 'hf-flux' || lower.includes('hf-flux')) {
    return {
      label: 'HF FLUX',
      className:
        'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-500/30',
    };
  }
  if (lower === 'pollinations' || lower.includes('pollinations') || lower.includes('flux')) {
    return {
      label: 'Pollinations FLUX (Free)',
      className:
        'bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-300 border-fuchsia-500/30',
    };
  }
  if (lower === 'svg-studio' || lower.includes('svg')) {
    return {
      label: 'SVG Fallback',
      className:
        'bg-orange-500/15 text-orange-600 dark:text-orange-300 border-orange-500/30',
    };
  }
  return {
    label: engine || 'AI Studio',
    className:
      'bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/30',
  };
}

function getAspectClass(ratio: AspectRatio): string {
  switch (ratio) {
    case '16:9':
      return 'aspect-video';
    case '9:16':
      return 'aspect-[9/16]';
    case '4:3':
      return 'aspect-[4/3]';
    default:
      return 'aspect-square';
  }
}

function getExtensionFromDataUrl(dataUrl: string): string {
  if (dataUrl.startsWith('data:image/svg+xml')) return 'svg';
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) return 'jpg';
  if (dataUrl.startsWith('data:image/webp')) return 'webp';
  return 'png';
}

function triggerImageDownload(dataUrl: string, baseName: string, seed: number): void {
  const ext = getExtensionFromDataUrl(dataUrl);
  const slug =
    baseName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 36) || 'image-studio';
  const filename = `${slug}-${seed}.${ext}`;

  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function loadGallerySafe(): SavedGalleryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GALLERY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, GALLERY_MAX_ITEMS) as SavedGalleryItem[];
  } catch {
    return [];
  }
}

function saveGallerySafe(items: SavedGalleryItem[]): SavedGalleryItem[] {
  const capped = items.slice(0, GALLERY_MAX_ITEMS);
  if (typeof window === 'undefined') return capped;

  let candidate = capped;
  while (candidate.length >= 0) {
    try {
      window.localStorage.setItem(GALLERY_STORAGE_KEY, JSON.stringify(candidate));
      return candidate;
    } catch {
      if (candidate.length === 0) {
        return [];
      }
      // Drop oldest entry to stay safely within localStorage quota
      candidate = candidate.slice(0, candidate.length - 1);
    }
  }
  return [];
}

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString();
}

export default function ImageStudioPage() {
  const { selectedModel } = useAIWorkspace();

  const [prompt, setPrompt] = useState('');
  const [previousPrompt, setPreviousPrompt] = useState<string | null>(null);
  const [style, setStyle] = useState<string>('None (Exact Prompt)');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('1:1');
  const [count, setCount] = useState<BatchCount>(2);
  const [autoEnhance, setAutoEnhance] = useState<boolean>(false);
  const [showNegative, setShowNegative] = useState<boolean>(false);
  const [negativePrompt, setNegativePrompt] = useState<string>('');

  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [enhanceNotice, setEnhanceNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [currentBatch, setCurrentBatch] = useState<LightboxEntry[]>([]);
  const [lastFinalPrompt, setLastFinalPrompt] = useState<string>('');
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [gallery, setGallery] = useState<SavedGalleryItem[]>([]);
  const [lightboxState, setLightboxState] = useState<{
    items: LightboxEntry[];
    index: number;
  } | null>(null);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    setGallery(loadGallerySafe());
  }, []);

  const activeLightboxItem = useMemo(() => {
    if (!lightboxState) return null;
    return lightboxState.items[lightboxState.index] ?? null;
  }, [lightboxState]);

  useEffect(() => {
    if (!lightboxState) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxState(null);
        setZoomed(false);
      } else if (e.key === 'ArrowRight') {
        setLightboxState((prev) =>
          prev
            ? {
                ...prev,
                index: (prev.index + 1) % prev.items.length,
              }
            : null
        );
        setZoomed(false);
      } else if (e.key === 'ArrowLeft') {
        setLightboxState((prev) =>
          prev
            ? {
                ...prev,
                index: (prev.index - 1 + prev.items.length) % prev.items.length,
              }
            : null
        );
        setZoomed(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxState]);

  const handleCopy = useCallback(async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // ignore clipboard restriction
    }
  }, []);

  const handleEnhancePrompt = useCallback(async () => {
    const trimmed = prompt.trim();
    if (!trimmed || isEnhancing || isGenerating) return;

    setError(null);
    setEnhanceNotice(null);
    setIsEnhancing(true);
    const started = performance.now();

    try {
      const res = await fetch('/api/v2/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getByokHeaders() },
        body: JSON.stringify({
          prompt: trimmed,
          style,
          enhanceOnly: true,
          provider: selectedModel.provider,
          model: selectedModel.model,
        }),
      });

      const data = (await res.json()) as ImageEnhanceResponse;
      if (!res.ok || data.error) {
        throw new Error(data.error || `Prompt enhancement failed (${res.status})`);
      }

      const enhanced = (data.enhancedPrompt || '').trim();
      if (!enhanced) {
        throw new Error('The enhancer returned an empty prompt. Please try again.');
      }

      const latencyMs = Math.round(data.latencyMs ?? performance.now() - started);
      setPreviousPrompt(trimmed);
      setPrompt(enhanced);
      setEnhanceNotice(`Prompt enriched in ${latencyMs}ms via ${data.model || selectedModel.label}`);

      recordUsageEvent({
        tool: 'image-enhance',
        provider: data.provider || selectedModel.provider,
        model: data.model || selectedModel.model,
        latencyMs,
        promptChars: trimmed.length,
        responseChars: enhanced.length,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to enhance prompt.');
    } finally {
      setIsEnhancing(false);
    }
  }, [prompt, style, isEnhancing, isGenerating, selectedModel]);

  const handleGenerate = useCallback(
    async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      const trimmed = prompt.trim();
      if (!trimmed || isGenerating) return;

      setError(null);
      setEnhanceNotice(null);
      setIsGenerating(true);
      const started = performance.now();

      try {
        const res = await fetch('/api/v2/image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getByokHeaders() },
          body: JSON.stringify({
            prompt: trimmed,
            style,
            aspectRatio,
            negativePrompt: negativePrompt.trim() || undefined,
            count,
            enhancePrompt: autoEnhance,
            provider: selectedModel.provider,
            model: selectedModel.model,
          }),
        });

        const data = (await res.json()) as ImageGenerateResponse;
        if (!res.ok || data.error) {
          throw new Error(data.error || `Image generation failed (${res.status})`);
        }

        const rawImages = Array.isArray(data.images) ? data.images : [];
        if (rawImages.length === 0) {
          throw new Error('No images were returned. Please adjust your prompt and retry.');
        }

        const latencyMs = Math.round(data.latencyMs ?? performance.now() - started);
        const finalPrompt = data.finalPrompt || trimmed;
        const now = Date.now();

        const entries: SavedGalleryItem[] = rawImages.map((img, idx) => ({
          id: uid(`img${idx}`),
          dataUrl: img.dataUrl,
          prompt: trimmed,
          finalPrompt,
          negativePrompt: negativePrompt.trim() || undefined,
          style,
          aspectRatio,
          seed: img.seed ?? Math.floor(Math.random() * 999999),
          width: img.width ?? 1024,
          height: img.height ?? 1024,
          engine: img.engine || 'AI Studio',
          createdAt: now + idx,
        }));

        setCurrentBatch(entries);
        setLastFinalPrompt(finalPrompt);
        setLastLatencyMs(latencyMs);

        setGallery((prev) => {
          const merged = [...entries, ...prev];
          return saveGallerySafe(merged);
        });

        const primaryEngine = rawImages[0]?.engine || selectedModel.provider;
        recordUsageEvent({
          tool: 'image',
          provider: data.provider || primaryEngine,
          model: data.model || selectedModel.model,
          latencyMs,
          promptChars: trimmed.length,
          responseChars: finalPrompt.length + rawImages.length * 256,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unexpected error while generating images.');
      } finally {
        setIsGenerating(false);
      }
    },
    [
      prompt,
      style,
      aspectRatio,
      negativePrompt,
      count,
      autoEnhance,
      isGenerating,
      selectedModel,
    ]
  );

  const handleDeleteGalleryItem = useCallback((id: string) => {
    setGallery((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveGallerySafe(next);
      return next;
    });
    setLightboxState((prev) => {
      if (!prev) return null;
      const filtered = prev.items.filter((i) => i.id !== id);
      if (filtered.length === 0) return null;
      return {
        items: filtered,
        index: Math.min(prev.index, filtered.length - 1),
      };
    });
  }, []);

  const handleClearGallery = useCallback(() => {
    setGallery([]);
    saveGallerySafe([]);
  }, []);

  const handleReuseItem = useCallback((item: LightboxEntry) => {
    setPrompt(item.prompt);
    setPreviousPrompt(null);
    setStyle(item.style);
    setAspectRatio(item.aspectRatio);
    if (item.negativePrompt) {
      setNegativePrompt(item.negativePrompt);
      setShowNegative(true);
    }
    setLightboxState(null);
    setZoomed(false);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const appendNegativeChip = useCallback((chip: string) => {
    setNegativePrompt((prev) => {
      const parts = prev
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.some((p) => p.toLowerCase() === chip.toLowerCase())) {
        return parts.filter((p) => p.toLowerCase() !== chip.toLowerCase()).join(', ');
      }
      return [...parts, chip].join(', ');
    });
  }, []);

  const activeStyleMeta = useMemo(
    () => STYLE_PRESETS.find((s) => s.id === style) || STYLE_PRESETS[0],
    [style]
  );

  return (
    <div className="space-y-6 pb-12">
      {/* Studio Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500/20 via-fuchsia-500/20 to-violet-500/20 border border-pink-500/30 shadow-sm">
            <ImageIcon className="h-6 w-6 text-pink-500" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                Image Studio 2.0
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-pink-500 via-fuchsia-500 to-violet-600 px-2.5 py-0.5 text-[11px] font-bold tracking-wider text-white shadow-sm">
                <Sparkles className="h-3 w-3" />
                BETA 2.0
              </span>
            </div>
            <p className="text-sm text-muted-foreground mt-1">
              Multi-engine visual creation with AI prompt enhancement, style presets, batch rendering, and persistent gallery.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground">
            <Cpu className="h-3.5 w-3.5 text-pink-500" />
            <span className="text-foreground font-semibold">{selectedModel.label}</span>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground">
            <History className="h-3.5 w-3.5 text-violet-500" />
            <span>{gallery.length} / {GALLERY_MAX_ITEMS} saved</span>
          </div>
        </div>
      </div>

      {/* Main Studio Composer Card */}
      <Card className="border-border/80 bg-card/90 backdrop-blur-sm shadow-sm overflow-hidden">
        <CardHeader className="pb-4 border-b border-border/60 bg-gradient-to-r from-pink-500/5 via-fuchsia-500/5 to-violet-500/5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <Wand2 className="h-4 w-4 text-pink-500" />
                Prompt Studio &amp; Art Direction
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                Describe your scene, enhance with one click, and render up to 4 variations at once.
              </CardDescription>
            </div>
            <span className="text-xs text-muted-foreground">
              Style hint: <span className="text-foreground font-medium">{activeStyleMeta.hint}</span>
            </span>
          </div>
        </CardHeader>

        <CardContent className="pt-5 space-y-5">
          <form onSubmit={handleGenerate} className="space-y-5">
            {/* Prompt Input Box */}
            <div className="space-y-2">
              <div className="relative rounded-xl border border-input bg-background/80 focus-within:ring-2 focus-within:ring-pink-500/40 focus-within:border-pink-500/60 transition-all">
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      void handleGenerate();
                    }
                  }}
                  rows={3}
                  disabled={isGenerating}
                  placeholder="Describe what you want to create... e.g., A luminous crystal observatory perched above clouds at twilight, golden light beams, ultra-detailed"
                  className="w-full resize-none bg-transparent px-4 pt-3.5 pb-12 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
                />

                {/* Bottom Action Bar Inside Prompt Box */}
                <div className="absolute bottom-2.5 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={!prompt.trim() || isEnhancing || isGenerating}
                      onClick={() => void handleEnhancePrompt()}
                      className="h-8 gap-1.5 rounded-lg border border-fuchsia-500/30 bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-300 hover:bg-fuchsia-500/20"
                    >
                      {isEnhancing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="h-3.5 w-3.5" />
                      )}
                      {isEnhancing ? 'Enhancing...' : 'Enhance Prompt'}
                    </Button>

                    {previousPrompt !== null && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setPrompt(previousPrompt);
                          setPreviousPrompt(null);
                          setEnhanceNotice(null);
                        }}
                        className="h-8 gap-1 text-xs text-muted-foreground hover:text-foreground"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Undo
                      </Button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <span>{prompt.length} chars</span>
                    <span className="hidden sm:inline opacity-60">• Ctrl+Enter to render</span>
                  </div>
                </div>
              </div>

              {/* Enhance Feedback */}
              <AnimatePresence>
                {enhanceNotice && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    className="flex items-center gap-2 rounded-lg border border-fuchsia-500/30 bg-fuchsia-500/10 px-3 py-2 text-xs text-fuchsia-700 dark:text-fuchsia-300"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    <span>{enhanceNotice}</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Quick Starter Prompts */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-pink-500" />
                Quick Starter Prompts
              </div>
              <div className="flex flex-wrap gap-2">
                {QUICK_STARTERS.map((starter) => (
                  <button
                    key={starter.title}
                    type="button"
                    disabled={isGenerating}
                    onClick={() => {
                      setPrompt(starter.prompt);
                      setStyle(starter.style);
                      setAspectRatio(starter.aspectRatio);
                      setPreviousPrompt(null);
                      setEnhanceNotice(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-3 py-1 text-xs font-medium text-foreground hover:border-pink-500/40 hover:bg-pink-500/10 transition-colors"
                  >
                    <span>{starter.title}</span>
                    <span className="text-[10px] text-muted-foreground">
                      {starter.aspectRatio}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Style Presets */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-muted-foreground">Style Preset</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2">
                {STYLE_PRESETS.map((preset) => {
                  const active = style === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => setStyle(preset.id)}
                      className={cn(
                        'group flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-all',
                        active
                          ? 'border-pink-500/60 bg-pink-500/10 text-foreground shadow-sm ring-1 ring-pink-500/30'
                          : 'border-border bg-background/60 text-muted-foreground hover:border-border/90 hover:bg-muted/60 hover:text-foreground'
                      )}
                    >
                      <span
                        className={cn(
                          'h-3.5 w-3.5 shrink-0 rounded-full shadow-inner',
                          preset.swatch
                        )}
                      />
                      <span className="truncate">{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Aspect Ratio, Batch Count, Auto-Enhance & Generate Row */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end pt-1">
              {/* Aspect Ratio */}
              <div className="lg:col-span-4 space-y-2">
                <div className="text-xs font-medium text-muted-foreground">Aspect Ratio</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {ASPECT_RATIOS.map((ar) => {
                    const active = aspectRatio === ar.value;
                    return (
                      <button
                        key={ar.value}
                        type="button"
                        disabled={isGenerating}
                        onClick={() => setAspectRatio(ar.value)}
                        className={cn(
                          'flex flex-col items-center justify-center gap-1 rounded-lg border py-2 px-1 text-xs transition-all',
                          active
                            ? 'border-pink-500/60 bg-pink-500/10 text-foreground font-semibold'
                            : 'border-border bg-background/60 text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                        )}
                      >
                        <div className="flex h-5 items-center justify-center">
                          <span
                            className={cn(
                              'rounded-[2px] border',
                              ar.boxClass,
                              active
                                ? 'border-pink-500 bg-pink-500/25'
                                : 'border-muted-foreground/60'
                            )}
                          />
                        </div>
                        <span className="leading-none">{ar.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Batch Count */}
              <div className="lg:col-span-3 space-y-2">
                <div className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5" />
                  Batch Count
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {BATCH_COUNTS.map((num) => {
                    const active = count === num;
                    return (
                      <button
                        key={num}
                        type="button"
                        disabled={isGenerating}
                        onClick={() => setCount(num)}
                        className={cn(
                          'h-[50px] rounded-lg border text-xs font-semibold transition-all flex flex-col items-center justify-center',
                          active
                            ? 'border-violet-500/60 bg-violet-500/10 text-foreground'
                            : 'border-border bg-background/60 text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                        )}
                      >
                        <span className="text-sm leading-tight">{num}</span>
                        <span className="text-[10px] font-normal opacity-80">
                          {num === 1 ? 'image' : 'images'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Auto-Enhance Toggle */}
              <div className="lg:col-span-2 space-y-2">
                <div className="text-xs font-medium text-muted-foreground">Auto-Enhance</div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoEnhance}
                  disabled={isGenerating}
                  onClick={() => setAutoEnhance((prev) => !prev)}
                  className={cn(
                    'w-full h-[50px] rounded-lg border px-3 flex items-center justify-between transition-all text-xs font-medium',
                    autoEnhance
                      ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-border bg-background/60 text-muted-foreground hover:bg-muted/60'
                  )}
                >
                  <span>{autoEnhance ? 'On' : 'Off'}</span>
                  <span
                    className={cn(
                      'inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors',
                      autoEnhance ? 'bg-emerald-500' : 'bg-muted-foreground/30'
                    )}
                  >
                    <span
                      className={cn(
                        'h-4 w-4 rounded-full bg-white shadow transition-transform',
                        autoEnhance ? 'translate-x-4' : 'translate-x-0'
                      )}
                    />
                  </span>
                </button>
              </div>

              {/* Generate CTA */}
              <div className="lg:col-span-3">
                <Button
                  type="submit"
                  disabled={!prompt.trim() || isGenerating}
                  className="w-full h-[50px] rounded-xl bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 hover:from-pink-600 hover:via-fuchsia-700 hover:to-violet-700 text-white font-semibold shadow-md shadow-pink-500/20 border-0 gap-2"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Rendering {count} {count === 1 ? 'Image' : 'Images'}...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Generate {count} {count === 1 ? 'Image' : 'Images'}
                    </>
                  )}
                </Button>
              </div>
            </div>

            {/* Collapsible Negative Prompt */}
            <div className="border-t border-border/60 pt-3">
              <button
                type="button"
                onClick={() => setShowNegative((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Negative Prompt
                {negativePrompt.trim() && (
                  <span className="rounded-full bg-pink-500/15 px-2 py-0.5 text-[10px] text-pink-600 dark:text-pink-300">
                    Active
                  </span>
                )}
                {showNegative ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              <AnimatePresence initial={false}>
                {showNegative && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="pt-3 space-y-2.5">
                      <input
                        type="text"
                        value={negativePrompt}
                        onChange={(e) => setNegativePrompt(e.target.value)}
                        disabled={isGenerating}
                        placeholder="Elements to exclude (e.g., blurry, watermark, low-res, distorted hands, extra fingers)"
                        className="w-full rounded-lg border border-input bg-background px-3.5 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-pink-500/30"
                      />
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-muted-foreground mr-1">Quick exclude:</span>
                        {NEGATIVE_SUGGESTIONS.map((chip) => {
                          const included = negativePrompt
                            .toLowerCase()
                            .includes(chip.toLowerCase());
                          return (
                            <button
                              key={chip}
                              type="button"
                              onClick={() => appendNegativeChip(chip)}
                              className={cn(
                                'rounded-full border px-2.5 py-0.5 text-[11px] transition-colors',
                                included
                                  ? 'border-rose-500/50 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                                  : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                              )}
                            >
                              {included ? `− ${chip}` : `+ ${chip}`}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </form>

          {/* Error Banner */}
          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="flex-1">{error}</div>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  className="opacity-70 hover:opacity-100"
                  aria-label="Dismiss error"
                >
                  <X className="h-4 w-4" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </CardContent>
      </Card>

      {/* Active Render Output Section */}
      {(isGenerating || currentBatch.length > 0) && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight">Latest Render</h2>
              {lastLatencyMs !== null && !isGenerating && (
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-xs text-muted-foreground">
                  <Clock className="h-3 w-3" />
                  {(lastLatencyMs / 1000).toFixed(2)}s
                </span>
              )}
            </div>

            {lastFinalPrompt && !isGenerating && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleCopy(lastFinalPrompt, 'final-prompt')}
                className="h-8 gap-1.5 text-xs"
              >
                {copiedKey === 'final-prompt' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                    Copied Final Prompt
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Final Prompt
                  </>
                )}
              </Button>
            )}
          </div>

          {lastFinalPrompt && !isGenerating && (
            <div className="rounded-xl border border-border/70 bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground mr-1.5">Final Prompt:</span>
              <span>{lastFinalPrompt}</span>
            </div>
          )}

          {isGenerating ? (
            <div
              className={cn(
                'grid gap-4',
                count === 1
                  ? 'grid-cols-1 max-w-xl'
                  : count === 2
                    ? 'grid-cols-1 sm:grid-cols-2'
                    : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'
              )}
            >
              {Array.from({ length: count }).map((_, idx) => (
                <Card key={idx} className="overflow-hidden border-border/70">
                  <div
                    className={cn(
                      'relative w-full animate-pulse bg-gradient-to-br from-pink-500/10 via-fuchsia-500/10 to-violet-500/15 flex flex-col items-center justify-center gap-2',
                      getAspectClass(aspectRatio)
                    )}
                  >
                    <Loader2 className="h-7 w-7 animate-spin text-pink-500" />
                    <span className="text-xs font-medium text-muted-foreground">
                      Synthesizing variation #{idx + 1}...
                    </span>
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <div
              className={cn(
                'grid gap-4',
                currentBatch.length === 1
                  ? 'grid-cols-1 max-w-2xl'
                  : currentBatch.length === 2
                    ? 'grid-cols-1 sm:grid-cols-2'
                    : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'
              )}
            >
              {currentBatch.map((item, idx) => {
                const badge = getEngineBadgeStyle(item.engine);
                return (
                  <motion.div
                    key={item.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.06 }}
                  >
                    <Card className="group overflow-hidden border-border/80 bg-card hover:border-pink-500/40 transition-all shadow-sm">
                      <div
                        onClick={() => {
                          setLightboxState({ items: currentBatch, index: idx });
                          setZoomed(false);
                        }}
                        className={cn(
                          'relative w-full overflow-hidden bg-muted cursor-zoom-in',
                          getAspectClass(item.aspectRatio)
                        )}
                      >
                        <img
                          src={item.dataUrl}
                          alt={item.prompt}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />

                        {/* Engine Badge */}
                        <span
                          className={cn(
                            'absolute top-2.5 left-2.5 inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-md',
                            badge.className
                          )}
                        >
                          {badge.label}
                        </span>

                        {/* Hover Zoom Overlay */}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between p-3">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
                            <ZoomIn className="h-3.5 w-3.5" />
                            Inspect
                          </span>
                          <span className="rounded-lg bg-black/60 px-2 py-1 text-[11px] font-mono text-white/90 backdrop-blur-sm">
                            {item.width}×{item.height}
                          </span>
                        </div>
                      </div>

                      <CardContent className="p-3 space-y-2.5">
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono">
                          <span>
                            {item.width}×{item.height} • {item.aspectRatio}
                          </span>
                          <span>Seed #{item.seed}</span>
                        </div>

                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              triggerImageDownload(item.dataUrl, item.prompt, item.seed)
                            }
                            className="flex-1 h-8 gap-1.5 text-xs"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Download
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setLightboxState({ items: currentBatch, index: idx });
                              setZoomed(false);
                            }}
                            className="h-8 px-2.5"
                            title="Open Lightbox"
                          >
                            <Expand className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  </motion.div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Persistent Creation Gallery */}
      <section className="space-y-4 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-tight flex items-center gap-2">
              <History className="h-4 w-4 text-violet-500" />
              Creation Gallery
            </h2>
            <p className="text-xs text-muted-foreground">
              Automatically saved locally (up to {GALLERY_MAX_ITEMS} recent creations). Click any artwork to inspect, download, or reuse its prompt.
            </p>
          </div>
          {gallery.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClearGallery}
              className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Gallery
            </Button>
          )}
        </div>

        {gallery.length === 0 ? (
          <Card className="border-dashed border-border/80 bg-muted/20">
            <CardContent className="py-12 flex flex-col items-center justify-center text-center gap-2">
              <div className="h-12 w-12 rounded-2xl bg-pink-500/10 border border-pink-500/20 flex items-center justify-center">
                <ImageIcon className="h-6 w-6 text-pink-500/80" />
              </div>
              <p className="text-sm font-medium text-foreground">Your gallery is empty</p>
              <p className="text-xs text-muted-foreground max-w-md">
                Pick a starter prompt above or write your own vision to generate images. Every render is stored here for instant preview and prompt reuse.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {gallery.map((item, idx) => {
              const badge = getEngineBadgeStyle(item.engine);
              return (
                <Card
                  key={item.id}
                  className="group overflow-hidden border-border/70 bg-card hover:border-violet-500/40 transition-all"
                >
                  <div
                    onClick={() => {
                      setLightboxState({ items: gallery, index: idx });
                      setZoomed(false);
                    }}
                    className="relative aspect-[4/3] w-full overflow-hidden bg-muted cursor-zoom-in"
                  >
                    <img
                      src={item.dataUrl}
                      alt={item.prompt}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <span
                      className={cn(
                        'absolute top-2 left-2 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold backdrop-blur-md',
                        badge.className
                      )}
                    >
                      {badge.label}
                    </span>
                    <span className="absolute top-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
                      {item.style}
                    </span>
                  </div>

                  <CardContent className="p-3 space-y-2.5">
                    <p className="text-xs text-foreground line-clamp-2 min-h-[2rem]">
                      {item.prompt}
                    </p>

                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span className="font-mono">
                        {item.width}×{item.height} • #{item.seed}
                      </span>
                      <span>{formatRelativeTime(item.createdAt)}</span>
                    </div>

                    <div className="flex items-center gap-1.5 pt-0.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => handleReuseItem(item)}
                        className="flex-1 h-7 gap-1 text-[11px]"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Reuse Prompt
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          triggerImageDownload(item.dataUrl, item.prompt, item.seed)
                        }
                        className="h-7 px-2"
                        title="Download"
                      >
                        <Download className="h-3 w-3" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDeleteGalleryItem(item.id)}
                        className="h-7 px-2 text-muted-foreground hover:text-destructive"
                        title="Delete"
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Lightbox Zoom Modal */}
      <AnimatePresence>
        {lightboxState && activeLightboxItem && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              setLightboxState(null);
              setZoomed(false);
            }}
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-6xl max-h-[92vh] rounded-2xl border border-white/15 bg-card text-foreground shadow-2xl overflow-hidden flex flex-col lg:flex-row"
            >
              {/* Image Canvas */}
              <div className="relative flex-1 bg-black/90 flex items-center justify-center overflow-auto min-h-[300px] max-h-[60vh] lg:max-h-[92vh]">
                <img
                  src={activeLightboxItem.dataUrl}
                  alt={activeLightboxItem.prompt}
                  onClick={() => setZoomed((z) => !z)}
                  className={cn(
                    'transition-all duration-200 select-none',
                    zoomed
                      ? 'max-w-none w-[140%] cursor-zoom-out'
                      : 'max-h-[58vh] lg:max-h-[86vh] max-w-full object-contain cursor-zoom-in'
                  )}
                />

                {/* Top Floating Toolbar */}
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none">
                  <span className="pointer-events-auto rounded-full bg-black/65 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm">
                    {lightboxState.index + 1} / {lightboxState.items.length}
                  </span>
                  <div className="pointer-events-auto flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setZoomed((z) => !z)}
                      className="h-8 gap-1.5 bg-black/65 text-white hover:bg-black/80 border border-white/15"
                    >
                      {zoomed ? (
                        <>
                          <Minimize2 className="h-3.5 w-3.5" />
                          Fit
                        </>
                      ) : (
                        <>
                          <Maximize2 className="h-3.5 w-3.5" />
                          Zoom
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setLightboxState(null);
                        setZoomed(false);
                      }}
                      className="h-8 w-8 p-0 bg-black/65 text-white hover:bg-black/80 border border-white/15"
                      aria-label="Close lightbox"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {/* Prev / Next Navigation */}
                {lightboxState.items.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setLightboxState((prev) =>
                          prev
                            ? {
                                ...prev,
                                index:
                                  (prev.index - 1 + prev.items.length) % prev.items.length,
                              }
                            : null
                        );
                        setZoomed(false);
                      }}
                      className="absolute left-3 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-black/65 text-white border border-white/15 flex items-center justify-center hover:bg-black/85 transition-colors"
                      aria-label="Previous image"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLightboxState((prev) =>
                          prev
                            ? {
                                ...prev,
                                index: (prev.index + 1) % prev.items.length,
                              }
                            : null
                        );
                        setZoomed(false);
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-black/65 text-white border border-white/15 flex items-center justify-center hover:bg-black/85 transition-colors"
                      aria-label="Next image"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  </>
                )}
              </div>

              {/* Details Sidebar */}
              <div className="w-full lg:w-88 shrink-0 border-t lg:border-t-0 lg:border-l border-border p-5 flex flex-col justify-between gap-4 overflow-y-auto">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                        getEngineBadgeStyle(activeLightboxItem.engine).className
                      )}
                    >
                      {getEngineBadgeStyle(activeLightboxItem.engine).label}
                    </span>
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">
                      {activeLightboxItem.style}
                    </span>
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-mono">
                      {activeLightboxItem.aspectRatio}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg border border-border bg-muted/40 p-2.5">
                      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        Dimensions
                      </div>
                      <div className="font-mono font-semibold mt-0.5">
                        {activeLightboxItem.width} × {activeLightboxItem.height}
                      </div>
                    </div>
                    <div className="rounded-lg border border-border bg-muted/40 p-2.5">
                      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        Seed
                      </div>
                      <div className="font-mono font-semibold mt-0.5">
                        #{activeLightboxItem.seed}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-foreground">Final Prompt</div>
                    <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground max-h-44 overflow-y-auto">
                      {activeLightboxItem.finalPrompt}
                    </div>
                  </div>

                  {activeLightboxItem.negativePrompt && (
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-foreground">Negative Prompt</div>
                      <div className="rounded-lg border border-border bg-muted/30 p-2.5 text-xs text-muted-foreground">
                        {activeLightboxItem.negativePrompt}
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-border">
                  <Button
                    type="button"
                    onClick={() =>
                      void handleCopy(activeLightboxItem.finalPrompt, 'modal-copy')
                    }
                    variant="outline"
                    className="w-full gap-2"
                  >
                    {copiedKey === 'modal-copy' ? (
                      <>
                        <Check className="h-4 w-4 text-emerald-500" />
                        Copied Final Prompt
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        Copy Final Prompt
                      </>
                    )}
                  </Button>

                  <Button
                    type="button"
                    onClick={() => handleReuseItem(activeLightboxItem)}
                    variant="secondary"
                    className="w-full gap-2"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Reuse Prompt in Studio
                  </Button>

                  <Button
                    type="button"
                    onClick={() =>
                      triggerImageDownload(
                        activeLightboxItem.dataUrl,
                        activeLightboxItem.prompt,
                        activeLightboxItem.seed
                      )
                    }
                    className="w-full gap-2 bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 text-white border-0 hover:opacity-95"
                  >
                    <Download className="h-4 w-4" />
                    Download Artwork
                  </Button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

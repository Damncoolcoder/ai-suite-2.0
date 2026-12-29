'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  Captions,
  Check,
  Clapperboard,
  Clock,
  Copy,
  Cpu,
  Download,
  Film,
  FolderClock,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Video,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAIWorkspace } from '@/components/theme-provider';
import { recordUsageEvent, uid } from '@/lib/storage';
import { getByokHeaders } from '@/lib/byok';
import { Button } from '@/components/ui/button';

type AspectRatio = '16:9' | '9:16' | '1:1';
type CameraMove = 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right' | 'orbit';
type MoodIcon = 'spark' | 'wave' | 'grid' | 'stars' | 'pulse' | 'horizon';
type VisualStyle =
  | 'Cinematic Sci-Fi'
  | 'Product Launch'
  | 'Minimalist Tech'
  | 'Neon Cyberpunk'
  | 'Nature Documentary'
  | 'Social Reel';

interface StoryboardScene {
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

interface VideoStoryboard {
  title: string;
  tagline: string;
  style: string;
  aspectRatio: AspectRatio;
  scenes: StoryboardScene[];
}

interface VideoApiResponse {
  storyboard: VideoStoryboard;
  provider: string;
  model: string;
  latencyMs: number;
  error?: string;
}

interface RegenerateSceneApiResponse {
  imageDataUrl: string | null;
  imageEngine?: string;
  error?: string;
}

interface SavedVideoProject {
  id: string;
  prompt: string;
  storyboard: VideoStoryboard;
  provider: string;
  model: string;
  latencyMs: number;
  createdAt: number;
  updatedAt: number;
}

interface SceneTiming {
  scene: StoryboardScene;
  index: number;
  start: number;
  end: number;
  duration: number;
}

const STORAGE_KEY = 'aisuite2_video_projects';
const MAX_SAVED_PROJECTS = 15;

const VISUAL_STYLES: VisualStyle[] = [
  'Cinematic Sci-Fi',
  'Product Launch',
  'Minimalist Tech',
  'Neon Cyberpunk',
  'Nature Documentary',
  'Social Reel',
];

const ASPECT_RATIOS: { value: AspectRatio; label: string; sub: string }[] = [
  { value: '16:9', label: '16:9', sub: 'Widescreen' },
  { value: '9:16', label: '9:16', sub: 'Vertical Reel' },
  { value: '1:1', label: '1:1', sub: 'Square' },
];

const SCENE_COUNTS = [3, 4, 5, 6] as const;

const QUICK_STARTERS: {
  label: string;
  style: VisualStyle;
  aspectRatio: AspectRatio;
  sceneCount: number;
  prompt: string;
}[] = [
  {
    label: 'AI Wearable Launch',
    style: 'Product Launch',
    aspectRatio: '16:9',
    sceneCount: 4,
    prompt:
      'A sleek keynote launch trailer for Aura Glass, an ultralight AI spatial eyewear with real-time holographic translation and all-day battery life.',
  },
  {
    label: 'Orbital Colony 2099',
    style: 'Cinematic Sci-Fi',
    aspectRatio: '16:9',
    sceneCount: 5,
    prompt:
      'A dramatic sci-fi teaser following humanity’s first solar-sail ring station orbiting Saturn as dawn breaks across icy rings.',
  },
  {
    label: 'Cyber Tokyo Midnight',
    style: 'Neon Cyberpunk',
    aspectRatio: '9:16',
    sceneCount: 4,
    prompt:
      'A fast-paced vertical reel cruising through rain-soaked neon rooftops and holographic arcades in Neo-Tokyo at 2 AM.',
  },
  {
    label: 'Deep Ocean Bioluminescence',
    style: 'Nature Documentary',
    aspectRatio: '16:9',
    sceneCount: 4,
    prompt:
      'A serene nature documentary sequence descending into the midnight zone where glowing jellyfish illuminate volcanic hydrothermal vents.',
  },
  {
    label: 'Dev Framework Teaser',
    style: 'Minimalist Tech',
    aspectRatio: '1:1',
    sceneCount: 3,
    prompt:
      'A crisp minimalist product promo announcing Velocity 4.0, a zero-config edge runtime that deploys full-stack AI apps in 40 milliseconds.',
  },
];

const VALID_CAMERAS: CameraMove[] = ['zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'orbit'];
const VALID_MOODS: MoodIcon[] = ['spark', 'wave', 'grid', 'stars', 'pulse', 'horizon'];
const FALLBACK_PALETTES: [string, string, string][] = [
  ['#0f172a', '#6366f1', '#f97316'],
  ['#090d16', '#ec4899', '#38bdf8'],
  ['#052e16', '#10b981', '#fbbf24'],
  ['#1e1b4b', '#8b5cf6', '#f43f5e'],
];

function getCanvasDimensions(ratio: AspectRatio): { width: number; height: number } {
  switch (ratio) {
    case '9:16':
      return { width: 720, height: 1280 };
    case '1:1':
      return { width: 900, height: 900 };
    default:
      return { width: 1280, height: 720 };
  }
}

function slugify(input: string): string {
  const clean = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || 'ai-suite-video';
}

function formatTime(sec: number): string {
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const rem = clamped % 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenths}`;
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

function parseHexToRgb(color: string, fallback: [number, number, number]): [number, number, number] {
  if (typeof color !== 'string') return fallback;
  const trimmed = color.trim();
  const shortMatch = trimmed.match(/^#([0-9a-f]{3})$/i);
  if (shortMatch) {
    const h = shortMatch[1];
    return [
      parseInt(h[0] + h[0], 16),
      parseInt(h[1] + h[1], 16),
      parseInt(h[2] + h[2], 16),
    ];
  }
  const longMatch = trimmed.match(/^#([0-9a-f]{6})$/i);
  if (longMatch) {
    const h = longMatch[1];
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
    ];
  }
  return fallback;
}

function rgba(color: string, alpha: number, fallback: [number, number, number] = [99, 102, 241]): string {
  const [r, g, b] = parseHexToRgb(color, fallback);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

function normalizeColor(color: unknown, fallback: string): string {
  if (typeof color === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color.trim())) {
    return color.trim();
  }
  return fallback;
}

function normalizeStoryboard(raw: VideoStoryboard, fallbackRatio: AspectRatio, fallbackStyle: string): VideoStoryboard {
  const aspectRatio: AspectRatio =
    raw.aspectRatio === '16:9' || raw.aspectRatio === '9:16' || raw.aspectRatio === '1:1'
      ? raw.aspectRatio
      : fallbackRatio;

  const scenes: StoryboardScene[] = (Array.isArray(raw.scenes) ? raw.scenes : []).map((s, idx) => {
    const fb = FALLBACK_PALETTES[idx % FALLBACK_PALETTES.length];
    const p = Array.isArray(s.palette) ? s.palette : fb;
    const dur = Number(s.durationSec);
    return {
      index: idx,
      durationSec: Number.isFinite(dur) ? Math.max(2, Math.min(12, dur)) : 4,
      headline: (s.headline || `Scene ${idx + 1}`).toString(),
      caption: (s.caption || '').toString(),
      visualPrompt: (s.visualPrompt || '').toString(),
      cameraMove: VALID_CAMERAS.includes(s.cameraMove) ? s.cameraMove : VALID_CAMERAS[idx % VALID_CAMERAS.length],
      moodIcon: VALID_MOODS.includes(s.moodIcon) ? s.moodIcon : VALID_MOODS[idx % VALID_MOODS.length],
      palette: [
        normalizeColor(p[0], fb[0]),
        normalizeColor(p[1], fb[1]),
        normalizeColor(p[2], fb[2]),
      ],
      narration: (s.narration || s.caption || s.headline || '').toString(),
      imageDataUrl:
        typeof s.imageDataUrl === 'string' && s.imageDataUrl.trim().length > 0
          ? s.imageDataUrl.trim()
          : undefined,
      imageEngine:
        typeof s.imageEngine === 'string' && s.imageEngine.trim().length > 0
          ? s.imageEngine.trim()
          : undefined,
    };
  });

  return {
    title: raw.title || 'Untitled Storyboard',
    tagline: raw.tagline || 'Directed by AI Suite 2.0',
    style: raw.style || fallbackStyle,
    aspectRatio,
    scenes,
  };
}

function loadSavedProjects(): SavedVideoProject[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedVideoProject[];
    return Array.isArray(parsed)
      ? parsed.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt))
      : [];
  } catch {
    return [];
  }
}

function stripImagesForStorage(projects: SavedVideoProject[]): SavedVideoProject[] {
  return projects.slice(0, MAX_SAVED_PROJECTS).map((project) => ({
    ...project,
    storyboard: {
      ...project.storyboard,
      scenes: project.storyboard.scenes.map((scene) => {
        const { imageDataUrl: _omittedImage, ...rest } = scene;
        void _omittedImage;
        return rest;
      }),
    },
  }));
}

function persistSavedProjects(projects: SavedVideoProject[]): void {
  if (typeof window === 'undefined') return;
  try {
    const quotaSafe = stripImagesForStorage(projects);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(quotaSafe));
  } catch {
    // ignore storage quota errors
  }
}

function seededRandom(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function easeOutCubic(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return 1 - Math.pow(1 - c, 3);
}

function smoothstep(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = words.slice(i).join(' ');
        let trimmed = rest;
        while (trimmed.length > 3 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
          trimmed = trimmed.slice(0, -1).trimEnd();
        }
        lines.push(ctx.measureText(rest).width > maxWidth ? `${trimmed}…` : rest);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawMoodVisual(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: StoryboardScene,
  localTime: number,
  progress: number
): void {
  const [, c2, c3] = scene.palette;
  const rand = seededRandom((scene.index + 1) * 9187 + 1337);

  ctx.save();

  switch (scene.moodIcon) {
    case 'stars': {
      // Nebula cloud
      const neb = ctx.createRadialGradient(
        w * (0.35 + 0.25 * Math.sin(progress * Math.PI)),
        h * 0.42,
        w * 0.04,
        w * 0.5,
        h * 0.45,
        w * 0.55
      );
      neb.addColorStop(0, rgba(c3, 0.28));
      neb.addColorStop(0.5, rgba(c2, 0.14));
      neb.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = neb;
      ctx.fillRect(0, 0, w, h);

      // Multi-layer starfield
      for (let i = 0; i < 120; i++) {
        const depth = 0.3 + rand() * 0.9;
        const bx = rand() * w;
        const by = rand() * h;
        const x = ((bx - localTime * 18 * depth) % w + w) % w;
        const y = ((by + localTime * 5 * depth) % h + h) % h;
        const radius = (0.8 + rand() * 2.1) * depth;
        const twinkle = 0.45 + 0.55 * Math.sin(localTime * (2.2 + rand() * 4) + i);
        ctx.fillStyle = i % 5 === 0 ? rgba(c3, 0.85 * twinkle) : `rgba(255,255,255,${0.85 * twinkle})`;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Subtle shooting streak
      const streakPhase = (localTime * 0.45) % 1;
      const sx = w * (0.85 - streakPhase * 0.65);
      const sy = h * (0.14 + streakPhase * 0.26);
      const streakGrad = ctx.createLinearGradient(sx, sy, sx + w * 0.12, sy - h * 0.05);
      streakGrad.addColorStop(0, 'rgba(255,255,255,0.85)');
      streakGrad.addColorStop(0.4, rgba(c3, 0.45));
      streakGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = streakGrad;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + w * 0.12, sy - h * 0.05);
      ctx.stroke();
      break;
    }

    case 'wave': {
      // Animated sine ribbons
      const ribbonCount = 6;
      for (let r = 0; r < ribbonCount; r++) {
        const ratio = r / (ribbonCount - 1);
        const baseY = h * (0.28 + ratio * 0.48);
        const amp = h * (0.045 + 0.025 * Math.sin(r + localTime * 0.7));
        const freq = 0.0045 + r * 0.0012;
        const speed = 1.4 + r * 0.35;

        ctx.beginPath();
        for (let x = -20; x <= w + 20; x += 24) {
          const y =
            baseY +
            Math.sin(x * freq + localTime * speed + r * 1.1) * amp +
            Math.cos(x * freq * 0.55 - localTime * speed * 0.7) * (amp * 0.45);
          if (x === -20) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        const strokeGrad = ctx.createLinearGradient(0, baseY - amp, w, baseY + amp);
        strokeGrad.addColorStop(0, rgba(c2, 0.25 + ratio * 0.45));
        strokeGrad.addColorStop(0.5, rgba(c3, 0.75));
        strokeGrad.addColorStop(1, rgba(c2, 0.25 + ratio * 0.45));
        ctx.strokeStyle = strokeGrad;
        ctx.lineWidth = 2.2 + ratio * 2;
        ctx.stroke();

        // Soft fill below ribbon
        ctx.lineTo(w + 20, h + 20);
        ctx.lineTo(-20, h + 20);
        ctx.closePath();
        ctx.fillStyle = r % 2 === 0 ? rgba(c2, 0.065) : rgba(c3, 0.05);
        ctx.fill();
      }
      break;
    }

    case 'grid': {
      // 3D perspective synth grid
      const horizonY = h * 0.54;

      // Horizon bloom
      const glow = ctx.createRadialGradient(w * 0.5, horizonY, 10, w * 0.5, horizonY, w * 0.55);
      glow.addColorStop(0, rgba(c3, 0.45));
      glow.addColorStop(0.5, rgba(c2, 0.16));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, horizonY - h * 0.35, w, h * 0.7);

      // Horizontal perspective lines scrolling toward viewer
      const rows = 14;
      const scroll = (localTime * 0.9) % 1;
      for (let i = 0; i < rows; i++) {
        const t = (i + scroll) / rows;
        const y = horizonY + Math.pow(t, 2.15) * (h - horizonY + 30);
        ctx.strokeStyle = rgba(c3, 0.15 + t * 0.65);
        ctx.lineWidth = 1 + t * 1.8;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Radiating vertical perspective lines
      const cols = 16;
      const vanishX = w * 0.5 + Math.sin(localTime * 0.6) * w * 0.04;
      for (let c = -cols; c <= cols; c++) {
        const bottomX = vanishX + (c / cols) * w * 1.45;
        ctx.strokeStyle = rgba(c2, 0.4);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(vanishX, horizonY);
        ctx.lineTo(bottomX, h + 20);
        ctx.stroke();
      }

      // Horizon razor line
      ctx.strokeStyle = rgba(c3, 0.9);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(w, horizonY);
      ctx.stroke();
      break;
    }

    case 'pulse': {
      // Concentric radiating energy rings
      const cx = w * 0.5;
      const cy = h * 0.46;
      const maxR = Math.max(w, h) * 0.56;

      // Central core bloom
      const corePulse = 1 + 0.12 * Math.sin(localTime * 3.8);
      const core = ctx.createRadialGradient(cx, cy, 4, cx, cy, maxR * 0.28 * corePulse);
      core.addColorStop(0, rgba(c3, 0.65));
      core.addColorStop(0.45, rgba(c2, 0.25));
      core.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * 0.32 * corePulse, 0, Math.PI * 2);
      ctx.fill();

      const ringCount = 7;
      for (let i = 0; i < ringCount; i++) {
        const phase = (i / ringCount + localTime * 0.28) % 1;
        const r = 24 + phase * maxR;
        const fade = Math.sin(phase * Math.PI);
        ctx.strokeStyle = i % 2 === 0 ? rgba(c3, fade * 0.65) : rgba(c2, fade * 0.55);
        ctx.lineWidth = 1.5 + (1 - phase) * 3;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Orbiting nodes
      for (let n = 0; n < 10; n++) {
        const orbitR = maxR * (0.18 + (n % 3) * 0.14);
        const angle = localTime * (0.55 + (n % 4) * 0.18) + (n * Math.PI * 2) / 10;
        const nx = cx + Math.cos(angle) * orbitR;
        const ny = cy + Math.sin(angle) * orbitR * 0.72;
        ctx.fillStyle = n % 2 === 0 ? rgba(c3, 0.9) : 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.arc(nx, ny, 3.2 + (n % 3), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'spark': {
      // Rising luminous sparks + soft bokeh + subtle constellation lines
      const pts: { x: number; y: number; r: number; a: number; useC3: boolean }[] = [];
      for (let i = 0; i < 52; i++) {
        const bx = rand() * w;
        const by = rand() * h;
        const speed = 26 + rand() * 55;
        const sway = Math.sin(localTime * (1.2 + rand() * 2) + i) * (16 + rand() * 26);
        const x = ((bx + sway) % w + w) % w;
        const y = ((by - localTime * speed) % h + h) % h;
        const r = 2 + rand() * 7.5;
        const a = 0.25 + 0.65 * Math.abs(Math.sin(localTime * 1.8 + i));
        pts.push({ x, y, r, a, useC3: i % 2 === 0 });
      }

      // Subtle connecting lines
      ctx.lineWidth = 1;
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const dx = pts[i].x - pts[j].x;
          const dy = pts[i].y - pts[j].y;
          const dist = Math.hypot(dx, dy);
          if (dist < Math.min(w, h) * 0.16) {
            ctx.strokeStyle = rgba(c3, (1 - dist / (Math.min(w, h) * 0.16)) * 0.22);
            ctx.beginPath();
            ctx.moveTo(pts[i].x, pts[i].y);
            ctx.lineTo(pts[j].x, pts[j].y);
            ctx.stroke();
          }
        }
      }

      // Bokeh / spark dots
      for (const p of pts) {
        const halo = ctx.createRadialGradient(p.x, p.y, 0.5, p.x, p.y, p.r * 3.4);
        halo.addColorStop(0, p.useC3 ? rgba(c3, p.a) : 'rgba(255,255,255,0.9)');
        halo.addColorStop(0.4, p.useC3 ? rgba(c3, p.a * 0.35) : rgba(c2, p.a * 0.35));
        halo.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'horizon': {
      // Glowing sun + parallax ridges + shimmering reflections
      const horizonY = h * 0.58;
      const sunR = Math.min(w, h) * 0.19;
      const sunX = w * 0.5;
      const sunY = horizonY - sunR * (0.28 + 0.18 * Math.sin(progress * Math.PI));

      // Sun halo
      const halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.2, sunX, sunY, sunR * 2.5);
      halo.addColorStop(0, rgba(c3, 0.65));
      halo.addColorStop(0.45, rgba(c2, 0.25));
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR * 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Sun disc
      const sunGrad = ctx.createLinearGradient(sunX, sunY - sunR, sunX, sunY + sunR);
      sunGrad.addColorStop(0, '#fff7ed');
      sunGrad.addColorStop(0.55, c3);
      sunGrad.addColorStop(1, c2);
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
      ctx.fill();

      // 2 parallax ridge layers
      for (let layer = 0; layer < 2; layer++) {
        ctx.beginPath();
        ctx.moveTo(0, horizonY);
        const step = w / 12;
        const drift = localTime * (10 + layer * 14);
        for (let x = 0; x <= w + step; x += step) {
          const ridgeH =
            (0.06 + layer * 0.04) *
            h *
            (0.5 + 0.5 * Math.sin((x + drift) * (0.006 + layer * 0.003) + layer * 2.1));
          ctx.lineTo(x, horizonY - ridgeH);
        }
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        ctx.fillStyle = layer === 0 ? rgba(scene.palette[0], 0.68) : rgba(scene.palette[0], 0.9);
        ctx.fill();
      }

      // Shimmering reflection bars below horizon
      for (let b = 0; b < 11; b++) {
        const ratio = b / 10;
        const ry = horizonY + 18 + Math.pow(ratio, 1.55) * (h - horizonY - 36);
        const rw = sunR * (1.85 - ratio * 1.1) * (0.88 + 0.14 * Math.sin(localTime * 3 + b * 1.3));
        ctx.fillStyle = rgba(c3, 0.55 * (1 - ratio * 0.65));
        ctx.fillRect(sunX - rw / 2, ry, rw, 3 + ratio * 2.5);
      }
      break;
    }
  }

  ctx.restore();
}

function drawSceneBase(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: StoryboardScene,
  localTime: number,
  sceneDur: number,
  storyboard: VideoStoryboard,
  sceneIndex: number,
  totalScenes: number,
  sceneImage: HTMLImageElement | null,
  showCaptions: boolean
): void {
  const progress = Math.max(0, Math.min(1, localTime / Math.max(0.1, sceneDur)));
  const [c1, c2, c3] = scene.palette;
  const hasLoadedImage = Boolean(
    sceneImage &&
      sceneImage.complete &&
      sceneImage.naturalWidth > 0 &&
      sceneImage.naturalHeight > 0
  );

  // 1. Background / Real AI Scene Image under smooth Ken Burns camera motion
  ctx.save();
  ctx.translate(w / 2, h / 2);

  let scale = 1;
  let tx = 0;
  let ty = 0;
  let rot = 0;

  switch (scene.cameraMove) {
    case 'zoom-in':
      scale = 1.0 + 0.14 * progress;
      break;
    case 'zoom-out':
      scale = 1.14 - 0.14 * progress;
      break;
    case 'pan-left':
      scale = 1.12;
      tx = (0.045 - 0.09 * progress) * w;
      break;
    case 'pan-right':
      scale = 1.12;
      tx = (-0.045 + 0.09 * progress) * w;
      break;
    case 'orbit':
      scale = 1.12 + 0.03 * Math.sin(progress * Math.PI);
      tx = Math.cos(progress * Math.PI * 2) * 0.025 * w;
      ty = Math.sin(progress * Math.PI * 2) * 0.02 * h;
      rot = Math.sin(progress * Math.PI * 2) * 0.014;
      break;
  }

  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.translate(-w / 2 + tx, -h / 2 + ty);

  if (hasLoadedImage && sceneImage) {
    // Deep base fill behind cover-fitted image
    ctx.fillStyle = c1;
    ctx.fillRect(-w * 0.2, -h * 0.2, w * 1.4, h * 1.4);

    // Cover-fit AI generated scene image (Math.max(cw/iw, ch/ih))
    const iw = sceneImage.naturalWidth;
    const ih = sceneImage.naturalHeight;
    const coverScale = Math.max(w / iw, h / ih);
    const drawW = iw * coverScale;
    const drawH = ih * coverScale;
    const drawX = (w - drawW) / 2;
    const drawY = (h - drawH) / 2;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sceneImage, drawX, drawY, drawW, drawH);
  } else {
    // Graceful procedural gradient + motif fallback if scene has no AI image
    const angle = 0.65 + progress * 0.7;
    const gx = Math.cos(angle) * w * 0.6;
    const gy = Math.sin(angle) * h * 0.6;
    const bgGrad = ctx.createLinearGradient(w / 2 - gx, h / 2 - gy, w / 2 + gx, h / 2 + gy);
    bgGrad.addColorStop(0, c1);
    bgGrad.addColorStop(0.55, rgba(c2, 0.82));
    bgGrad.addColorStop(1, c1);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(-w * 0.2, -h * 0.2, w * 1.4, h * 1.4);

    const orb1X = w * (0.24 + 0.22 * Math.sin(localTime * 0.65));
    const orb1Y = h * (0.3 + 0.16 * Math.cos(localTime * 0.5));
    const orb1 = ctx.createRadialGradient(orb1X, orb1Y, 10, orb1X, orb1Y, Math.max(w, h) * 0.55);
    orb1.addColorStop(0, rgba(c2, 0.42));
    orb1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = orb1;
    ctx.fillRect(-w * 0.2, -h * 0.2, w * 1.4, h * 1.4);

    const orb2X = w * (0.76 - 0.2 * Math.cos(localTime * 0.55));
    const orb2Y = h * (0.68 - 0.18 * Math.sin(localTime * 0.6));
    const orb2 = ctx.createRadialGradient(orb2X, orb2Y, 10, orb2X, orb2Y, Math.max(w, h) * 0.5);
    orb2.addColorStop(0, rgba(c3, 0.36));
    orb2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = orb2;
    ctx.fillRect(-w * 0.2, -h * 0.2, w * 1.4, h * 1.4);

    drawMoodVisual(ctx, w, h, scene, localTime, progress);
  }

  ctx.restore();

  // 2. Subtle Cinematic Vignette & Bottom Gradient Scrim (keeps artwork clear!)
  if (hasLoadedImage) {
    // Light edge vignette so real AI artwork stays bright & vivid
    const vig = ctx.createRadialGradient(
      w / 2,
      h / 2,
      Math.min(w, h) * 0.36,
      w / 2,
      h / 2,
      Math.max(w, h) * 0.82
    );
    vig.addColorStop(0, 'rgba(2, 6, 23, 0)');
    vig.addColorStop(0.75, 'rgba(2, 6, 23, 0.14)');
    vig.addColorStop(1, 'rgba(2, 6, 23, 0.46)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    // Smooth bottom gradient vignette for subtitle legibility without cluttering center art
    const scrimStart = showCaptions ? h * 0.62 : h * 0.8;
    const bottomScrim = ctx.createLinearGradient(0, scrimStart, 0, h);
    bottomScrim.addColorStop(0, 'rgba(2, 6, 23, 0)');
    bottomScrim.addColorStop(0.55, showCaptions ? 'rgba(2, 6, 23, 0.45)' : 'rgba(2, 6, 23, 0.18)');
    bottomScrim.addColorStop(1, showCaptions ? 'rgba(2, 6, 23, 0.82)' : 'rgba(2, 6, 23, 0.45)');
    ctx.fillStyle = bottomScrim;
    ctx.fillRect(0, scrimStart, w, h - scrimStart);
  } else {
    const vig = ctx.createRadialGradient(
      w / 2,
      h / 2,
      Math.min(w, h) * 0.25,
      w / 2,
      h / 2,
      Math.max(w, h) * 0.78
    );
    vig.addColorStop(0, 'rgba(2, 6, 23, 0.05)');
    vig.addColorStop(0.7, 'rgba(2, 6, 23, 0.32)');
    vig.addColorStop(1, 'rgba(2, 6, 23, 0.72)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    const bottomScrim = ctx.createLinearGradient(0, h * 0.48, 0, h);
    bottomScrim.addColorStop(0, 'rgba(2, 6, 23, 0)');
    bottomScrim.addColorStop(0.55, 'rgba(2, 6, 23, 0.42)');
    bottomScrim.addColorStop(1, 'rgba(2, 6, 23, 0.82)');
    ctx.fillStyle = bottomScrim;
    ctx.fillRect(0, h * 0.48, w, h * 0.52);
  }

  // 3. Captions Overlay (optional; clean minimal bottom subtitle bar over real AI art!)
  if (!showCaptions) {
    void totalScenes;
    return;
  }

  const isVertical = h > w;
  const enterTitle = easeOutCubic(Math.min(1, localTime / 0.55));
  const enterCaption = easeOutCubic(Math.max(0, Math.min(1, (localTime - 0.14) / 0.55)));
  const exitAlpha =
    localTime > sceneDur - 0.35 ? Math.max(0, (sceneDur - localTime) / 0.35) : 1;

  if (hasLoadedImage) {
    // Clean minimal cinematic bottom subtitle bar (leaves 80%+ of scene image unobstructed)
    const padX = Math.round(w * (isVertical ? 0.06 : 0.048));
    const barMaxW = Math.min(w - padX * 2, isVertical ? w - padX * 2 : w * 0.78);
    const titleSize = Math.round(isVertical ? w * 0.042 : Math.min(w, h) * 0.036);
    const subSize = Math.round(isVertical ? w * 0.029 : Math.min(w, h) * 0.024);
    const innerPadX = Math.round(isVertical ? 18 : 22);
    const innerPadY = Math.round(isVertical ? 13 : 14);
    const textMaxW = barMaxW - innerPadX * 2 - 12;

    ctx.save();
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    ctx.font = `700 ${titleSize}px Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
    const titleLines = wrapTextLines(ctx, scene.headline, textMaxW, 1);

    ctx.font = `500 ${subSize}px Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
    const subLines = wrapTextLines(ctx, scene.caption, textMaxW, 2);

    if (titleLines.length === 0 && subLines.length === 0) {
      ctx.restore();
      void totalScenes;
      return;
    }

    const titleLineH = titleSize * 1.18;
    const subLineH = subSize * 1.35;
    const gapBetween = subLines.length > 0 ? 5 : 0;
    const textBlockH =
      titleLines.length * titleLineH + gapBetween + subLines.length * subLineH;

    const measuredTitleW =
      titleLines.length > 0
        ? Math.max(...titleLines.map((l) => {
            ctx.font = `700 ${titleSize}px Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
            return ctx.measureText(l).width;
          }))
        : 0;
    const measuredSubW =
      subLines.length > 0
        ? Math.max(...subLines.map((l) => {
            ctx.font = `500 ${subSize}px Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
            return ctx.measureText(l).width;
          }))
        : 0;

    const boxW = Math.min(
      barMaxW,
      Math.max(measuredTitleW, measuredSubW) + innerPadX * 2 + 14
    );
    const boxH = textBlockH + innerPadY * 2;
    const bottomMargin = Math.round(isVertical ? h * 0.052 : h * 0.068);
    const slideY = (1 - enterTitle) * 14;
    const boxX = padX;
    const boxY = h - bottomMargin - boxH + slideY;

    ctx.globalAlpha = enterTitle * exitAlpha;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.62)';
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Vertical accent indicator bar on left edge of subtitle pill
    ctx.fillStyle = c3;
    drawRoundedRect(ctx, boxX + 12, boxY + innerPadY, 4, Math.max(16, textBlockH - 2), 2);
    ctx.fill();

    // Compact headline
    const textX = boxX + 26;
    ctx.font = `700 ${titleSize}px Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillStyle = '#ffffff';
    titleLines.forEach((line, idx) => {
      ctx.fillText(line, textX, boxY + innerPadY + idx * titleLineH);
    });

    // Minimal subtitle caption
    if (subLines.length > 0) {
      ctx.globalAlpha = enterCaption * exitAlpha;
      ctx.font = `500 ${subSize}px Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.fillStyle = 'rgba(226, 232, 240, 0.94)';
      const subStartY = boxY + innerPadY + titleLines.length * titleLineH + gapBetween;
      subLines.forEach((line, idx) => {
        ctx.fillText(line, textX, subStartY + idx * subLineH);
      });
    }

    ctx.restore();
    void totalScenes;
    return;
  }

  // Fallback procedural kinetic typography
  const padX = Math.round(w * (isVertical ? 0.08 : 0.065));
  const contentMaxW = w - padX * 2;

  const headlineFontSize = Math.round(isVertical ? w * 0.072 : Math.min(w, h) * 0.082);
  const captionFontSize = Math.round(isVertical ? w * 0.036 : Math.min(w, h) * 0.035);
  const eyebrowFontSize = Math.round(isVertical ? w * 0.025 : Math.min(w, h) * 0.022);

  ctx.save();
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  ctx.font = `800 ${headlineFontSize}px Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  const headlineLines = wrapTextLines(ctx, scene.headline, contentMaxW, 3);

  ctx.font = `500 ${captionFontSize}px Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  const captionLines = wrapTextLines(ctx, scene.caption, contentMaxW * 0.94, 3);

  const headlineLineH = headlineFontSize * 1.12;
  const captionLineH = captionFontSize * 1.38;
  const totalTextBlockH =
    eyebrowFontSize +
    18 +
    headlineLines.length * headlineLineH +
    16 +
    captionLines.length * captionLineH;

  const blockStartY = Math.max(
    h * 0.22,
    h - (isVertical ? h * 0.13 : h * 0.14) - totalTextBlockH
  );

  // Accent bar + eyebrow
  ctx.globalAlpha = enterTitle * exitAlpha;
  const slideTitleY = (1 - enterTitle) * 26;

  ctx.fillStyle = c3;
  drawRoundedRect(ctx, padX, blockStartY + slideTitleY, 44 * enterTitle + 4, 4, 2);
  ctx.fill();

  const eyebrowText =
    sceneIndex === 0 && storyboard.tagline
      ? storyboard.tagline.toUpperCase()
      : `${storyboard.style.toUpperCase()}  •  ${scene.cameraMove.toUpperCase()}`;
  ctx.font = `700 ${eyebrowFontSize}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = rgba(c3, 0.95);
  ctx.fillText(eyebrowText, padX + 58, blockStartY - eyebrowFontSize * 0.25 + slideTitleY);

  // Headline
  ctx.font = `800 ${headlineFontSize}px Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.shadowColor = 'rgba(2, 6, 23, 0.72)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#ffffff';

  const headlineY = blockStartY + eyebrowFontSize + 18 + slideTitleY;
  headlineLines.forEach((line, idx) => {
    ctx.fillText(line, padX, headlineY + idx * headlineLineH);
  });

  // Caption with subtle backdrop pill
  if (captionLines.length > 0) {
    ctx.globalAlpha = enterCaption * exitAlpha;
    const slideCapY = (1 - enterCaption) * 20;
    const capY = headlineY + headlineLines.length * headlineLineH + 16 + slideCapY;

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    ctx.font = `500 ${captionFontSize}px Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
    const maxLineW = Math.max(...captionLines.map((l) => ctx.measureText(l).width));
    const pillPadX = 16;
    const pillPadY = 10;
    const pillW = Math.min(contentMaxW, maxLineW + pillPadX * 2);
    const pillH = captionLines.length * captionLineH + pillPadY * 2 - (captionLineH - captionFontSize);

    ctx.fillStyle = 'rgba(2, 6, 23, 0.48)';
    drawRoundedRect(ctx, padX - 4, capY - pillPadY * 0.7, pillW, pillH, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = 'rgba(241, 245, 249, 0.96)';
    captionLines.forEach((line, idx) => {
      ctx.fillText(line, padX + pillPadX - 4, capY + idx * captionLineH);
    });
  }

  ctx.restore();

  // Suppress unused variable lint if needed
  void totalScenes;
}

function drawChromeOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  storyboard: VideoStoryboard,
  timings: SceneTiming[],
  activeSceneIdx: number,
  currentTime: number,
  totalDuration: number
): void {
  const isVertical = h > w;
  const padX = Math.round(w * (isVertical ? 0.06 : 0.045));
  const padY = Math.round(h * (isVertical ? 0.035 : 0.045));
  const pillFont = Math.round(isVertical ? w * 0.025 : Math.min(w, h) * 0.021);
  const activeScene = timings[activeSceneIdx]?.scene;
  const accent = activeScene?.palette[2] || '#f97316';

  ctx.save();
  ctx.textBaseline = 'middle';

  // Top-left title pill
  ctx.font = `700 ${pillFont}px Inter, system-ui, sans-serif`;
  const titleText =
    storyboard.title.length > 34 ? `${storyboard.title.slice(0, 32)}…` : storyboard.title;
  const titleW = ctx.measureText(titleText).width + 38;
  const pillH = Math.round(pillFont * 2.1);

  ctx.fillStyle = 'rgba(2, 6, 23, 0.56)';
  drawRoundedRect(ctx, padX, padY, titleW, pillH, pillH / 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Glowing live dot
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(padX + 16, padY + pillH / 2, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.textAlign = 'left';
  ctx.fillText(titleText, padX + 28, padY + pillH / 2 + 0.5);

  // Top-right scene counter + timecode pill
  const counterLabel = `SCENE ${String(activeSceneIdx + 1).padStart(2, '0')}/${String(
    timings.length
  ).padStart(2, '0')}  •  ${formatTime(currentTime)}`;
  const counterW = ctx.measureText(counterLabel).width + 28;
  const rightX = w - padX - counterW;

  ctx.fillStyle = 'rgba(2, 6, 23, 0.56)';
  drawRoundedRect(ctx, rightX, padY, counterW, pillH, pillH / 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.stroke();

  ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
  ctx.textAlign = 'center';
  ctx.fillText(counterLabel, rightX + counterW / 2, padY + pillH / 2 + 0.5);

  // Subtle bottom-right watermark
  const wmFont = Math.round(isVertical ? w * 0.02 : Math.min(w, h) * 0.017);
  ctx.font = `600 ${wmFont}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.textAlign = 'right';
  ctx.fillText('AI SUITE 2.0 • VIDEO STUDIO', w - padX, h - Math.max(22, padY * 0.68));

  // Bottom progress bar with scene dividers
  const barH = 5;
  const barY = h - barH;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(0, barY, w, barH);

  const pct = totalDuration > 0 ? Math.max(0, Math.min(1, currentTime / totalDuration)) : 0;
  const progGrad = ctx.createLinearGradient(0, barY, w * Math.max(0.05, pct), barY);
  progGrad.addColorStop(0, activeScene?.palette[1] || '#6366f1');
  progGrad.addColorStop(1, accent);
  ctx.fillStyle = progGrad;
  ctx.fillRect(0, barY, w * pct, barH);

  // Scene markers on bottom progress bar
  ctx.fillStyle = 'rgba(2, 6, 23, 0.8)';
  for (let i = 1; i < timings.length; i++) {
    const markerX = (timings[i].start / Math.max(0.1, totalDuration)) * w;
    ctx.fillRect(markerX - 1, barY, 2, barH);
  }

  ctx.restore();
}

export default function VideoStudioPage() {
  const { selectedModel } = useAIWorkspace();

  // Generator controls
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState<VisualStyle>('Cinematic Sci-Fi');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [sceneCount, setSceneCount] = useState<number>(4);

  // API & storyboard state
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [storyboard, setStoryboard] = useState<VideoStoryboard | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ provider: string; model: string; latencyMs: number } | null>(
    null
  );
  const [savedProjects, setSavedProjects] = useState<SavedVideoProject[]>([]);

  // Player state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [narrationEnabled, setNarrationEnabled] = useState(false);
  const [showCaptions, setShowCaptions] = useState(true);
  const [copiedSceneIdx, setCopiedSceneIdx] = useState<number | null>(null);
  const [regeneratingScenes, setRegeneratingScenes] = useState<Record<number, boolean>>({});
  const [loadedImagesVersion, setLoadedImagesVersion] = useState(0);

  // Export state
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  // Refs for smooth 30 FPS canvas + preloaded scene images + clean unmount cancellation
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const crossfadeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const rafRef = useRef<number | null>(null);
  const lastFrameTsRef = useRef<number>(0);
  const lastUiSyncRef = useRef<number>(0);
  const currentTimeRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);
  const isExportingRef = useRef<boolean>(false);
  const narrationEnabledRef = useRef<boolean>(false);
  const lastSpokenSceneRef = useRef<number>(-1);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const exportCancelledRef = useRef<boolean>(false);
  const exportFinishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load saved projects on mount
  useEffect(() => {
    setSavedProjects(loadSavedProjects());
  }, []);

  // Keep refs synced with state
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    isExportingRef.current = isExporting;
  }, [isExporting]);

  useEffect(() => {
    narrationEnabledRef.current = narrationEnabled;
    if (!narrationEnabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      lastSpokenSceneRef.current = -1;
    }
  }, [narrationEnabled]);

  // Compute scene timings
  const timings = useMemo<SceneTiming[]>(() => {
    if (!storyboard) return [];
    let cursor = 0;
    return storyboard.scenes.map((scene, index) => {
      const duration = Math.max(2, Number(scene.durationSec) || 4);
      const item: SceneTiming = {
        scene,
        index,
        start: cursor,
        end: cursor + duration,
        duration,
      };
      cursor += duration;
      return item;
    });
  }, [storyboard]);

  const totalDuration = useMemo(
    () => (timings.length > 0 ? timings[timings.length - 1].end : 0),
    [timings]
  );

  const getSceneIndexAtTime = useCallback(
    (t: number): number => {
      if (timings.length === 0) return 0;
      for (let i = 0; i < timings.length; i++) {
        if (t < timings[i].end) return i;
      }
      return timings.length - 1;
    },
    [timings]
  );

  const activeSceneIdx = useMemo(
    () => getSceneIndexAtTime(currentTime),
    [currentTime, getSceneIndexAtTime]
  );

  const cancelSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore speech synthesis cancellation errors
      }
    }
    lastSpokenSceneRef.current = -1;
  }, []);

  const speakSceneNarration = useCallback((scene: StoryboardScene, sceneIdx: number) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (!narrationEnabledRef.current || isExportingRef.current) return;
    const text = scene.narration?.trim();
    if (!text) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.02;
      utterance.pitch = 1.0;
      lastSpokenSceneRef.current = sceneIdx;
      window.speechSynthesis.speak(utterance);
    } catch {
      // ignore unavailable voice errors
    }
  }, []);

  // Preload every scene's real AI imageDataUrl into HTMLImageElement objects in sceneImagesRef
  useEffect(() => {
    if (!storyboard || typeof window === 'undefined') return;
    let cancelled = false;
    const cache = sceneImagesRef.current;

    storyboard.scenes.forEach((scene) => {
      const src = scene.imageDataUrl;
      if (!src) return;
      const existing = cache.get(src);
      if (existing) {
        if (existing.complete && existing.naturalWidth > 0) {
          return;
        }
        return;
      }

      const img = new window.Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (!cancelled) {
          setLoadedImagesVersion((v) => v + 1);
        }
      };
      img.onerror = () => {
        cache.delete(src);
        if (!cancelled) {
          setLoadedImagesVersion((v) => v + 1);
        }
      };
      cache.set(src, img);
      img.src = src;
    });

    // Keep memory tidy while retaining current storyboard scenes
    if (cache.size > 32) {
      const activeSrcs = new Set(
        storyboard.scenes
          .map((s) => s.imageDataUrl)
          .filter((v): v is string => Boolean(v))
      );
      for (const key of Array.from(cache.keys())) {
        if (!activeSrcs.has(key) && cache.size > 24) {
          cache.delete(key);
        }
      }
    }

    return () => {
      cancelled = true;
    };
  }, [storyboard]);

  const getLoadedSceneImage = useCallback((scene: StoryboardScene): HTMLImageElement | null => {
    if (!scene.imageDataUrl) return null;
    const img = sceneImagesRef.current.get(scene.imageDataUrl);
    if (!img || !img.complete || img.naturalWidth === 0 || img.naturalHeight === 0) {
      return null;
    }
    return img;
  }, []);

  // Core Canvas frame renderer (supports smooth alpha crossfade between real AI scene images)
  const renderFrame = useCallback(
    (t: number) => {
      const canvas = canvasRef.current;
      if (!canvas || !storyboard || timings.length === 0) return;

      const dims = getCanvasDimensions(storyboard.aspectRatio);
      if (canvas.width !== dims.width || canvas.height !== dims.height) {
        canvas.width = dims.width;
        canvas.height = dims.height;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const clampedT = Math.max(0, Math.min(totalDuration, t));
      const idx = getSceneIndexAtTime(clampedT);
      const currentTiming = timings[idx];
      const localT = Math.max(0, clampedT - currentTiming.start);

      // Draw primary scene (real AI image + Ken Burns motion, or procedural fallback)
      drawSceneBase(
        ctx,
        dims.width,
        dims.height,
        currentTiming.scene,
        localT,
        currentTiming.duration,
        storyboard,
        idx,
        timings.length,
        getLoadedSceneImage(currentTiming.scene),
        showCaptions
      );

      // Smooth alpha crossfade into next scene during final 0.6s
      const fadeDur = Math.min(0.6, currentTiming.duration * 0.25);
      const timeRemaining = currentTiming.end - clampedT;
      if (idx < timings.length - 1 && timeRemaining < fadeDur && timeRemaining >= 0) {
        const nextTiming = timings[idx + 1];
        const fadeProgress = smoothstep(1 - timeRemaining / fadeDur);

        if (!crossfadeCanvasRef.current) {
          crossfadeCanvasRef.current = document.createElement('canvas');
        }
        const off = crossfadeCanvasRef.current;
        if (off.width !== dims.width || off.height !== dims.height) {
          off.width = dims.width;
          off.height = dims.height;
        }
        const offCtx = off.getContext('2d');
        if (offCtx) {
          drawSceneBase(
            offCtx,
            dims.width,
            dims.height,
            nextTiming.scene,
            fadeDur - timeRemaining,
            nextTiming.duration,
            storyboard,
            idx + 1,
            timings.length,
            getLoadedSceneImage(nextTiming.scene),
            showCaptions
          );
          ctx.save();
          ctx.globalAlpha = fadeProgress;
          ctx.drawImage(off, 0, 0);
          ctx.restore();
        }
      }

      // Draw crisp HUD overlay (title pill, scene counter, progress bar, watermark)
      drawChromeOverlay(
        ctx,
        dims.width,
        dims.height,
        storyboard,
        timings,
        idx,
        clampedT,
        totalDuration
      );
    },
    [storyboard, timings, totalDuration, getSceneIndexAtTime, getLoadedSceneImage, showCaptions]
  );

  // Re-render current frame whenever storyboard, edits, captions toggle, or loaded images change
  useEffect(() => {
    if (storyboard && timings.length > 0) {
      renderFrame(currentTimeRef.current);
    }
  }, [storyboard, timings, renderFrame, loadedImagesVersion]);

  // Stop MediaRecorder helper
  const stopActiveRecorder = useCallback((cancelled: boolean) => {
    exportCancelledRef.current = cancelled;
    if (exportFinishTimerRef.current) {
      clearTimeout(exportFinishTimerRef.current);
      exportFinishTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore stop errors
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
  }, []);

  // Main 30 FPS requestAnimationFrame playback / export loop
  useEffect(() => {
    if ((!isPlaying && !isExporting) || !storyboard || timings.length === 0) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    lastFrameTsRef.current = performance.now();
    lastUiSyncRef.current = performance.now();

    // Trigger narration immediately for current scene when playback starts
    if (isPlaying && !isExporting && narrationEnabledRef.current) {
      const idx = getSceneIndexAtTime(currentTimeRef.current);
      if (idx !== lastSpokenSceneRef.current && timings[idx]) {
        speakSceneNarration(timings[idx].scene, idx);
      }
    }

    const tick = (now: number) => {
      const elapsedMs = now - lastFrameTsRef.current;
      // Target smooth 30 FPS pacing (render every ~33ms or faster if display is 60Hz)
      if (elapsedMs >= 16) {
        const dt = Math.min(0.1, elapsedMs / 1000);
        lastFrameTsRef.current = now;
        const nextTime = Math.min(totalDuration, currentTimeRef.current + dt);
        currentTimeRef.current = nextTime;

        renderFrame(nextTime);

        const idx = getSceneIndexAtTime(nextTime);
        if (
          isPlayingRef.current &&
          !isExportingRef.current &&
          narrationEnabledRef.current &&
          idx !== lastSpokenSceneRef.current &&
          timings[idx]
        ) {
          speakSceneNarration(timings[idx].scene, idx);
        }

        if (now - lastUiSyncRef.current >= 50 || nextTime >= totalDuration) {
          lastUiSyncRef.current = now;
          setCurrentTime(nextTime);
          if (isExportingRef.current && totalDuration > 0) {
            setExportProgress(Math.min(100, Math.round((nextTime / totalDuration) * 100)));
          }
        }

        if (nextTime >= totalDuration) {
          if (isExportingRef.current) {
            setExportProgress(100);
            exportFinishTimerRef.current = setTimeout(() => {
              stopActiveRecorder(false);
            }, 140);
            return;
          } else {
            setIsPlaying(false);
            isPlayingRef.current = false;
            return;
          }
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [
    isPlaying,
    isExporting,
    storyboard,
    timings,
    totalDuration,
    renderFrame,
    getSceneIndexAtTime,
    speakSceneNarration,
    stopActiveRecorder,
  ]);

  // Cleanly cancel RAF, speechSynthesis, and MediaRecorder on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      cancelSpeech();
      stopActiveRecorder(true);
    };
  }, [cancelSpeech, stopActiveRecorder]);

  // Generate storyboard via POST /api/v2/video
  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || isGenerating) return;

    setError(null);
    setExportStatus(null);
    setIsGenerating(true);
    setIsPlaying(false);
    cancelSpeech();
    if (isExporting) stopActiveRecorder(true);

    try {
      const res = await fetch('/api/v2/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getByokHeaders() },
        body: JSON.stringify({
          prompt: trimmed,
          style,
          aspectRatio,
          sceneCount,
          provider: selectedModel.provider,
          model: selectedModel.model,
        }),
      });

      const data = (await res.json()) as VideoApiResponse;
      if (!res.ok || !data.storyboard || !Array.isArray(data.storyboard.scenes)) {
        throw new Error(data.error || 'Failed to generate video storyboard.');
      }

      const normalized = normalizeStoryboard(data.storyboard, aspectRatio, style);
      if (normalized.scenes.length === 0) {
        throw new Error('Storyboard returned zero scenes. Please try again.');
      }

      const projectId = uid('vid');
      const now = Date.now();
      const project: SavedVideoProject = {
        id: projectId,
        prompt: trimmed,
        storyboard: normalized,
        provider: data.provider || selectedModel.provider,
        model: data.model || selectedModel.model,
        latencyMs: data.latencyMs || 0,
        createdAt: now,
        updatedAt: now,
      };

      const nextProjects = [project, ...savedProjects].slice(0, MAX_SAVED_PROJECTS);
      setSavedProjects(nextProjects);
      persistSavedProjects(nextProjects);

      setStoryboard(normalized);
      setActiveProjectId(projectId);
      setMeta({
        provider: project.provider,
        model: project.model,
        latencyMs: project.latencyMs,
      });

      currentTimeRef.current = 0;
      setCurrentTime(0);
      lastSpokenSceneRef.current = -1;
      setIsPlaying(true);

      const textOnlyStoryboard = {
        ...normalized,
        scenes: normalized.scenes.map(({ imageDataUrl: _img, ...rest }) => {
          void _img;
          return rest;
        }),
      };

      recordUsageEvent({
        tool: 'video',
        provider: project.provider,
        model: project.model,
        latencyMs: project.latencyMs,
        promptChars: trimmed.length,
        responseChars: JSON.stringify(textOnlyStoryboard).length,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error generating video storyboard.');
    } finally {
      setIsGenerating(false);
    }
  };

  // Transport actions
  const handleTogglePlay = () => {
    if (!storyboard || isExporting) return;
    if (isPlaying) {
      setIsPlaying(false);
      cancelSpeech();
    } else {
      if (currentTimeRef.current >= totalDuration - 0.05) {
        currentTimeRef.current = 0;
        setCurrentTime(0);
      }
      lastSpokenSceneRef.current = -1;
      setIsPlaying(true);
    }
  };

  const handleRestart = () => {
    if (!storyboard || isExporting) return;
    cancelSpeech();
    currentTimeRef.current = 0;
    setCurrentTime(0);
    renderFrame(0);
    lastSpokenSceneRef.current = -1;
    setIsPlaying(true);
  };

  const handleSeek = (targetTime: number) => {
    if (!storyboard || isExporting) return;
    const clamped = Math.max(0, Math.min(totalDuration, targetTime));
    currentTimeRef.current = clamped;
    setCurrentTime(clamped);
    renderFrame(clamped);
    if (isPlaying && narrationEnabled) {
      const idx = getSceneIndexAtTime(clamped);
      if (timings[idx]) speakSceneNarration(timings[idx].scene, idx);
    } else {
      cancelSpeech();
    }
  };

  const handleJumpToScene = (sceneIdx: number, forEditing = false) => {
    const timing = timings[sceneIdx];
    if (!timing || isExporting) return;
    if (forEditing) {
      // If already showing this scene with typography fully visible, keep playhead steady
      if (
        currentTimeRef.current >= timing.start + 0.7 &&
        currentTimeRef.current <= timing.end - 0.4
      ) {
        return;
      }
      handleSeek(timing.start + Math.min(0.85, timing.duration * 0.35));
      return;
    }
    const target = isPlaying
      ? timing.start
      : timing.start + Math.min(0.85, timing.duration * 0.35);
    handleSeek(target);
  };

  // Live edit a scene field (headline, caption, narration, visualPrompt)
  const handleSceneEdit = (
    sceneIdx: number,
    field: 'headline' | 'caption' | 'narration' | 'visualPrompt',
    value: string
  ) => {
    if (!storyboard) return;
    const updatedScenes = storyboard.scenes.map((sc, idx) =>
      idx === sceneIdx ? { ...sc, [field]: value } : sc
    );
    const updatedStoryboard: VideoStoryboard = { ...storyboard, scenes: updatedScenes };
    setStoryboard(updatedStoryboard);

    if (activeProjectId) {
      const nextProjects = savedProjects.map((p) =>
        p.id === activeProjectId
          ? { ...p, storyboard: updatedStoryboard, updatedAt: Date.now() }
          : p
      );
      setSavedProjects(nextProjects);
      persistSavedProjects(nextProjects);
    }
  };

  // Regenerate a single scene's real AI visual via POST /api/v2/video
  const handleRegenerateSceneVisual = async (sceneIdx: number) => {
    if (!storyboard || regeneratingScenes[sceneIdx] || isExporting) return;
    const targetScene = storyboard.scenes[sceneIdx];
    if (!targetScene) return;

    setError(null);
    setRegeneratingScenes((prev) => ({ ...prev, [sceneIdx]: true }));

    try {
      const visualPromptToUse =
        targetScene.visualPrompt.trim() ||
        `${targetScene.headline}. ${targetScene.caption}`.trim();

      const res = await fetch('/api/v2/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getByokHeaders() },
        body: JSON.stringify({
          regenerateSceneOnly: true,
          visualPrompt: visualPromptToUse,
          style: storyboard.style,
          aspectRatio: storyboard.aspectRatio,
        }),
      });

      const data = (await res.json()) as RegenerateSceneApiResponse;
      if (!res.ok) {
        throw new Error(data.error || `Failed to regenerate visual for Scene ${sceneIdx + 1}.`);
      }

      if (!data.imageDataUrl) {
        throw new Error(
          data.error ||
            `Could not generate a new image for Scene ${sceneIdx + 1}. Try adding a custom API key via the key icon in the top bar.`
        );
      }

      const nextImageUrl = data.imageDataUrl;
      const nextEngine = data.imageEngine;

      setStoryboard((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          scenes: prev.scenes.map((sc, idx) =>
            idx === sceneIdx
              ? {
                  ...sc,
                  imageDataUrl: nextImageUrl || sc.imageDataUrl,
                  imageEngine: nextEngine || sc.imageEngine,
                }
              : sc
          ),
        };
      });

      if (activeProjectId) {
        setSavedProjects((prevProjects) => {
          const nextProjects = prevProjects.map((p) =>
            p.id === activeProjectId
              ? {
                  ...p,
                  updatedAt: Date.now(),
                  storyboard: {
                    ...p.storyboard,
                    scenes: p.storyboard.scenes.map((sc, idx) =>
                      idx === sceneIdx
                        ? {
                            ...sc,
                            imageDataUrl: nextImageUrl || sc.imageDataUrl,
                            imageEngine: nextEngine || sc.imageEngine,
                          }
                        : sc
                    ),
                  },
                }
              : p
          );
          persistSavedProjects(nextProjects);
          return nextProjects;
        });
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Unexpected error regenerating Scene ${sceneIdx + 1} visual.`
      );
    } finally {
      setRegeneratingScenes((prev) => ({ ...prev, [sceneIdx]: false }));
    }
  };

  const handleCopyPrompt = async (visualPrompt: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(visualPrompt);
      setCopiedSceneIdx(idx);
      setTimeout(() => setCopiedSceneIdx((prev) => (prev === idx ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  // 1-Click Export .WebM Video
  const handleExportWebM = () => {
    if (!storyboard || !canvasRef.current || isExporting) return;
    if (typeof MediaRecorder === 'undefined' || !canvasRef.current.captureStream) {
      setError('WebM video export requires a browser supporting HTMLCanvasElement.captureStream and MediaRecorder.');
      return;
    }

    setError(null);
    setExportStatus(null);
    setIsPlaying(false);
    cancelSpeech();

    try {
      const canvas = canvasRef.current;
      currentTimeRef.current = 0;
      setCurrentTime(0);
      renderFrame(0);

      const stream = canvas.captureStream(30);
      streamRef.current = stream;

      const preferredCodecs = [
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
      ];
      const supportedMime = preferredCodecs.find((mime) => {
        try {
          return MediaRecorder.isTypeSupported(mime);
        } catch {
          return false;
        }
      });

      const recorder = supportedMime
        ? new MediaRecorder(stream, {
            mimeType: supportedMime,
            videoBitsPerSecond: 4_500_000,
          })
        : new MediaRecorder(stream);

      const chunks: BlobPart[] = [];
      exportCancelledRef.current = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };

      recorder.onstop = () => {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((tr) => tr.stop());
          streamRef.current = null;
        }
        recorderRef.current = null;
        setIsExporting(false);
        isExportingRef.current = false;

        if (!exportCancelledRef.current && chunks.length > 0) {
          const blob = new Blob(chunks, { type: supportedMime || 'video/webm' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${slugify(storyboard.title)}.webm`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          setExportStatus(`Exported ${slugify(storyboard.title)}.webm (${(blob.size / (1024 * 1024)).toFixed(2)} MB)`);
        } else if (exportCancelledRef.current) {
          setExportStatus('Export cancelled.');
        }
      };

      recorder.onerror = () => {
        setError('MediaRecorder encountered an error while exporting WebM.');
        stopActiveRecorder(true);
        setIsExporting(false);
      };

      recorderRef.current = recorder;
      setExportProgress(0);
      setIsExporting(true);
      isExportingRef.current = true;
      recorder.start(250);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start WebM recording.');
      stopActiveRecorder(true);
      setIsExporting(false);
    }
  };

  // Saved projects management
  const handleLoadProject = (project: SavedVideoProject) => {
    if (isExporting) stopActiveRecorder(true);
    cancelSpeech();
    setIsPlaying(false);
    setPrompt(project.prompt);
    setStyle(
      VISUAL_STYLES.includes(project.storyboard.style as VisualStyle)
        ? (project.storyboard.style as VisualStyle)
        : 'Cinematic Sci-Fi'
    );
    setAspectRatio(project.storyboard.aspectRatio);
    setSceneCount(Math.max(3, Math.min(6, project.storyboard.scenes.length)));
    setStoryboard(project.storyboard);
    setActiveProjectId(project.id);
    setMeta({
      provider: project.provider,
      model: project.model,
      latencyMs: project.latencyMs,
    });
    const firstDur = Math.max(2, Number(project.storyboard.scenes[0]?.durationSec) || 4);
    const previewT = Math.min(0.85, firstDur * 0.35);
    currentTimeRef.current = previewT;
    setCurrentTime(previewT);
    setExportStatus(null);
    setError(null);
  };

  const handleDeleteProject = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = savedProjects.filter((p) => p.id !== id);
    setSavedProjects(next);
    persistSavedProjects(next);
    if (activeProjectId === id) {
      setActiveProjectId(null);
    }
  };

  const canvasPreviewClass =
    storyboard?.aspectRatio === '9:16'
      ? 'max-w-[340px] aspect-[9/16]'
      : storyboard?.aspectRatio === '1:1'
      ? 'max-w-[540px] aspect-square'
      : 'w-full aspect-video';

  return (
    <div className="space-y-6 pb-10">
      {/* Studio Header */}
      <section className="relative overflow-hidden rounded-3xl border border-border/80 bg-gradient-to-br from-orange-500/12 via-amber-500/[0.06] to-background p-6 shadow-sm">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 h-56 w-56 rounded-full bg-orange-500/15 blur-3xl"
        />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500/20 to-pink-500/20 ring-1 ring-orange-500/30">
              <Video className="h-6 w-6 text-orange-400" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                  Video Studio 2.0
                </h1>
                <span className="inline-flex items-center rounded-full bg-gradient-to-r from-orange-500 via-pink-500 to-indigo-500 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-white shadow-sm shadow-orange-500/25">
                  BETA 2.0
                </span>
              </div>
              <p className="text-sm text-muted-foreground max-w-2xl">
                AI Storyboard Director + Real AI-Generated Scene Visuals + 30 FPS Ken Burns Motion Canvas + Synced Voiceover + 1-Click WebM Exporter.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center rounded-xl border border-border/80 bg-background/80 px-3 py-2 text-xs">
            <Cpu className="h-3.5 w-3.5 text-orange-400" />
            <span className="text-muted-foreground">Director:</span>
            <span className="font-semibold text-foreground">{selectedModel.label}</span>
          </div>
        </div>
      </section>

      {/* Main Director Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Column: Prompt & Director Controls + Saved Projects */}
        <div className="xl:col-span-5 space-y-6">
          <form
            onSubmit={handleGenerate}
            className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-5"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clapperboard className="h-4 w-4 text-orange-400" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                  Director Brief
                </h2>
              </div>
              <span className="text-[11px] text-muted-foreground">POST /api/v2/video</span>
            </div>

            {/* Prompt textarea */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-muted-foreground">
                Video Concept / Script Idea
              </label>
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void handleGenerate();
                  }
                }}
                disabled={isGenerating}
                placeholder="Describe the story, product, mood, or message you want directed into a multi-scene motion video..."
                className="w-full rounded-xl border border-border bg-background/90 px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-orange-500/60 focus:ring-2 focus:ring-orange-500/20 transition-all resize-none"
              />
            </div>

            {/* Visual Style Pills */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-muted-foreground">Visual Style</label>
              <div className="flex flex-wrap gap-2">
                {VISUAL_STYLES.map((s) => {
                  const active = style === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => setStyle(s)}
                      className={cn(
                        'rounded-full border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer',
                        active
                          ? 'border-orange-500/60 bg-orange-500/15 text-orange-600 dark:text-orange-300 shadow-xs'
                          : 'border-border/80 bg-background/60 text-muted-foreground hover:bg-accent hover:text-foreground'
                      )}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Aspect Ratio & Scene Count */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-semibold text-muted-foreground">Aspect Ratio</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {ASPECT_RATIOS.map((ar) => {
                    const active = aspectRatio === ar.value;
                    return (
                      <button
                        key={ar.value}
                        type="button"
                        disabled={isGenerating}
                        onClick={() => setAspectRatio(ar.value)}
                        className={cn(
                          'flex flex-col items-center rounded-xl border px-2 py-2 text-center transition-all cursor-pointer',
                          active
                            ? 'border-orange-500/60 bg-orange-500/15 text-foreground'
                            : 'border-border/80 bg-background/60 text-muted-foreground hover:bg-accent hover:text-foreground'
                        )}
                      >
                        <span className="text-xs font-bold">{ar.label}</span>
                        <span className="text-[10px] opacity-75">{ar.sub}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-muted-foreground">Scene Count</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {SCENE_COUNTS.map((cnt) => {
                    const active = sceneCount === cnt;
                    return (
                      <button
                        key={cnt}
                        type="button"
                        disabled={isGenerating}
                        onClick={() => setSceneCount(cnt)}
                        className={cn(
                          'flex flex-col items-center justify-center rounded-xl border py-2 transition-all cursor-pointer',
                          active
                            ? 'border-orange-500/60 bg-orange-500/15 text-foreground'
                            : 'border-border/80 bg-background/60 text-muted-foreground hover:bg-accent hover:text-foreground'
                        )}
                      >
                        <span className="text-sm font-bold">{cnt}</span>
                        <span className="text-[10px] opacity-75">scenes</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Quick Starter Ideas */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                <span>Quick Starter Ideas</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_STARTERS.map((idea) => (
                  <button
                    key={idea.label}
                    type="button"
                    disabled={isGenerating}
                    onClick={() => {
                      setPrompt(idea.prompt);
                      setStyle(idea.style);
                      setAspectRatio(idea.aspectRatio);
                      setSceneCount(idea.sceneCount);
                    }}
                    className="rounded-lg border border-border/70 bg-muted/40 hover:bg-accent px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  >
                    {idea.label}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <Button
              type="submit"
              disabled={isGenerating || !prompt.trim()}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-orange-500 via-pink-500 to-indigo-500 text-white font-semibold shadow-md shadow-orange-500/20 hover:opacity-95 transition-opacity cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Directing &amp; Illustrating {sceneCount} Scenes...
                </>
              ) : (
                <>
                  <Wand2 className="h-4 w-4 mr-2" />
                  Generate AI Illustrated Motion Video
                </>
              )}
            </Button>
          </form>

          {/* Saved Video Projects */}
          <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderClock className="h-4 w-4 text-indigo-400" />
                <h2 className="text-sm font-bold text-foreground">Saved Video Projects</h2>
              </div>
              <span className="text-[11px] text-muted-foreground">
                {savedProjects.length}/{MAX_SAVED_PROJECTS}
              </span>
            </div>

            {savedProjects.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 py-7 px-4 text-center">
                <Film className="h-7 w-7 mx-auto text-muted-foreground/50 mb-2" />
                <p className="text-xs font-medium text-foreground">No saved projects yet</p>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Generated storyboards are automatically saved locally for quick re-editing &amp; WebM export.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                {savedProjects.map((proj) => {
                  const isCurrent = proj.id === activeProjectId;
                  const firstPalette = proj.storyboard.scenes[0]?.palette || ['#0f172a', '#6366f1', '#f97316'];
                  return (
                    <div
                      key={proj.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleLoadProject(proj)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleLoadProject(proj);
                        }
                      }}
                      className={cn(
                        'group flex items-center justify-between gap-3 rounded-xl border p-3 transition-all cursor-pointer',
                        isCurrent
                          ? 'border-orange-500/50 bg-orange-500/10'
                          : 'border-border/70 bg-background/60 hover:bg-accent/60 hover:border-border'
                      )}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <div className="flex -space-x-1 shrink-0">
                            {firstPalette.map((hex, i) => (
                              <span
                                key={`${proj.id}-${i}`}
                                className="h-3 w-3 rounded-full ring-1 ring-black/20"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          <p className="truncate text-xs font-semibold text-foreground">
                            {proj.storyboard.title}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                          <span>{proj.storyboard.style}</span>
                          <span>•</span>
                          <span>{proj.storyboard.aspectRatio}</span>
                          <span>•</span>
                          <span>{proj.storyboard.scenes.length} scenes</span>
                          <span>•</span>
                          <span>{formatRelativeTime(proj.updatedAt || proj.createdAt)}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteProject(proj.id, e)}
                        title="Delete saved project"
                        className="rounded-lg p-1.5 text-muted-foreground opacity-70 hover:opacity-100 hover:bg-rose-500/15 hover:text-rose-500 transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Live 30 FPS Motion Canvas Player */}
        <div className="xl:col-span-7 space-y-4">
          <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-4">
            {/* Player Header */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="inline-block h-2 w-2 rounded-full bg-orange-500 shadow-[0_0_8px_rgba(249,115,22,0.85)]" />
                  <h2 className="truncate text-base font-bold text-foreground">
                    {storyboard ? storyboard.title : 'Live 30 FPS Motion Canvas'}
                  </h2>
                </div>
                <p className="truncate text-xs text-muted-foreground mt-0.5">
                  {storyboard
                    ? `${storyboard.tagline} • ${storyboard.scenes.length} scenes • ${totalDuration.toFixed(1)}s total`
                    : 'Generate a storyboard to preview kinetic typography, Ken Burns motion & export .WebM'}
                </p>
              </div>

              {meta && (
                <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                  <span className="rounded-md border border-border/80 bg-muted/60 px-2 py-0.5 font-medium capitalize">
                    {meta.provider}
                  </span>
                  {meta.latencyMs > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-muted/60 px-2 py-0.5">
                      <Clock className="h-3 w-3" />
                      {meta.latencyMs}ms
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Canvas Viewport */}
            <div className="relative flex items-center justify-center rounded-2xl border border-border/80 bg-slate-950/95 p-3 sm:p-4 overflow-hidden min-h-[300px]">
              {!storyboard ? (
                <div className="flex flex-col items-center justify-center text-center py-14 px-6 max-w-md">
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500/20 via-pink-500/15 to-indigo-500/20 ring-1 ring-orange-500/30 mb-4">
                    <Film className="h-8 w-8 text-orange-400" />
                  </div>
                  <h3 className="text-base font-semibold text-white">
                    Ready to Direct Your Motion Video
                  </h3>
                  <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                    Pick a quick starter idea or enter your concept on the left. AI Suite 2.0 will craft a multi-scene storyboard with animated palettes, camera moves, kinetic captions, voiceover narration, and WebM export.
                  </p>
                </div>
              ) : (
                <div className={cn('relative mx-auto overflow-hidden rounded-xl shadow-2xl ring-1 ring-white/10', canvasPreviewClass)}>
                  <canvas
                    ref={canvasRef}
                    onClick={handleTogglePlay}
                    className="h-full w-full block cursor-pointer bg-slate-950"
                  />

                  {/* Subtle center play button when paused and not exporting */}
                  <AnimatePresence>
                    {!isPlaying && !isExporting && (
                      <motion.button
                        key="center-play"
                        type="button"
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.9 }}
                        onClick={handleTogglePlay}
                        aria-label="Play video"
                        className="absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full bg-slate-950/65 text-white backdrop-blur-md ring-1 ring-white/25 hover:bg-orange-500/90 transition-colors cursor-pointer"
                      >
                        <Play className="h-7 w-7 ml-1" />
                      </motion.button>
                    )}
                  </AnimatePresence>

                  {/* Exporting Live Overlay */}
                  {isExporting && (
                    <div className="absolute inset-x-4 bottom-4 rounded-xl border border-white/15 bg-slate-950/85 backdrop-blur-md p-3 text-white space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-2 font-semibold">
                          <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                          Recording 30 FPS .WebM Video...
                        </span>
                        <span className="font-mono font-bold text-orange-400">
                          {exportProgress}%
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-white/15 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-orange-500 via-pink-500 to-indigo-500 transition-all duration-100"
                          style={{ width: `${exportProgress}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Interactive Timeline Scrubber with Scene Markers */}
            {storyboard && timings.length > 0 && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground">
                    <span>{formatTime(currentTime)}</span>
                    <span className="font-sans font-medium text-foreground">
                      Scene {activeSceneIdx + 1} of {timings.length}:{' '}
                      <span className="text-orange-500">
                        {timings[activeSceneIdx]?.scene.headline}
                      </span>
                    </span>
                    <span>{formatTime(totalDuration)}</span>
                  </div>

                  {/* Multi-segment visual scene bar + range scrubber */}
                  <div className="relative h-7 flex items-center">
                    <div className="w-full h-3 rounded-full bg-muted overflow-hidden flex ring-1 ring-border/70">
                      {timings.map((t, idx) => {
                        const widthPct = totalDuration > 0 ? (t.duration / totalDuration) * 100 : 0;
                        const active = idx === activeSceneIdx;
                        return (
                          <div
                            key={t.index}
                            style={{
                              width: `${widthPct}%`,
                              backgroundColor: active ? t.scene.palette[2] : t.scene.palette[1],
                              opacity: active ? 0.95 : 0.42,
                            }}
                            className="h-full border-r border-background/80 last:border-r-0 transition-opacity"
                            title={`Scene ${idx + 1}: ${t.scene.headline} (${t.duration}s)`}
                          />
                        );
                      })}
                    </div>

                    {/* Playhead indicator */}
                    <div
                      className="pointer-events-none absolute top-1/2 -translate-y-1/2 h-5 w-1.5 rounded-full bg-white shadow-[0_0_8px_rgba(0,0,0,0.6)] ring-2 ring-orange-500"
                      style={{
                        left: `calc(${
                          totalDuration > 0 ? (currentTime / totalDuration) * 100 : 0
                        }% - 3px)`,
                      }}
                    />

                    {/* Accessible transparent range input */}
                    <input
                      type="range"
                      min={0}
                      max={totalDuration}
                      step={0.05}
                      value={currentTime}
                      disabled={isExporting}
                      onChange={(e) => handleSeek(parseFloat(e.target.value))}
                      aria-label="Timeline scrubber"
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
                    />
                  </div>
                </div>

                {/* Transport Controls + Export Button */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleTogglePlay}
                      disabled={isExporting}
                      className="rounded-xl bg-foreground text-background hover:opacity-90 cursor-pointer"
                    >
                      {isPlaying ? (
                        <>
                          <Pause className="h-4 w-4 mr-1.5" />
                          Pause
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4 mr-1.5" />
                          Play
                        </>
                      )}
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleRestart}
                      disabled={isExporting}
                      className="rounded-xl cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                      Restart
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant={narrationEnabled ? 'default' : 'outline'}
                      onClick={() => setNarrationEnabled((v) => !v)}
                      disabled={isExporting}
                      className={cn(
                        'rounded-xl cursor-pointer',
                        narrationEnabled &&
                          'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-500'
                      )}
                    >
                      {narrationEnabled ? (
                        <>
                          <Volume2 className="h-3.5 w-3.5 mr-1.5" />
                          Voiceover On
                        </>
                      ) : (
                        <>
                          <VolumeX className="h-3.5 w-3.5 mr-1.5" />
                          Voiceover Off
                        </>
                      )}
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant={showCaptions ? 'default' : 'outline'}
                      onClick={() => setShowCaptions((v) => !v)}
                      disabled={isExporting}
                      className={cn(
                        'rounded-xl cursor-pointer',
                        showCaptions &&
                          'bg-orange-500/90 hover:bg-orange-500 text-white border-orange-500'
                      )}
                    >
                      <Captions className="h-3.5 w-3.5 mr-1.5" />
                      {showCaptions ? 'Captions On' : 'Captions Off'}
                    </Button>
                  </div>

                  {/* Export .WebM Video */}
                  <div className="flex items-center gap-2">
                    {isExporting ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() => stopActiveRecorder(true)}
                        className="rounded-xl cursor-pointer"
                      >
                        <Square className="h-3.5 w-3.5 mr-1.5" />
                        Cancel Export ({exportProgress}%)
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleExportWebM}
                        className="rounded-xl bg-gradient-to-r from-orange-500 via-amber-500 to-pink-500 text-white font-semibold hover:opacity-95 shadow-sm cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5 mr-1.5" />
                        Export .WebM Video
                      </Button>
                    )}
                  </div>
                </div>

                {exportStatus && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-600 dark:text-emerald-300">
                    <Check className="h-4 w-4 shrink-0" />
                    <span>{exportStatus}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Editable Storyboard Timeline Cards */}
      {storyboard && timings.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="h-5 w-5 text-orange-400" />
              <div>
                <h2 className="text-lg font-bold text-foreground">
                  Editable Storyboard Timeline
                </h2>
                <p className="text-xs text-muted-foreground">
                  Click any scene card to jump the playhead. Edit headline, caption, or voiceover narration live — updates render instantly on canvas.
                </p>
              </div>
            </div>
            <span className="rounded-full border border-border bg-muted/60 px-3 py-1 text-xs font-medium text-muted-foreground">
              {timings.length} Scenes • {totalDuration.toFixed(1)}s • {storyboard.aspectRatio}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {timings.map((t) => {
              const { scene, index } = t;
              const isActive = index === activeSceneIdx;
              const copied = copiedSceneIdx === index;
              const isRegenerating = Boolean(regeneratingScenes[index]);

              return (
                <motion.div
                  key={`scene-card-${index}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: index * 0.03 }}
                  className={cn(
                    'flex flex-col justify-between rounded-2xl border bg-card p-4 shadow-xs transition-all space-y-3',
                    isActive
                      ? 'border-orange-500/60 ring-2 ring-orange-500/20 shadow-md shadow-orange-500/5'
                      : 'border-border/80 hover:border-border'
                  )}
                >
                  {/* Card Top Bar + Real AI Scene Thumbnail */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleJumpToScene(index)}
                        className="flex items-center gap-2 text-left group cursor-pointer"
                      >
                        <span
                          className={cn(
                            'inline-flex h-6 w-6 items-center justify-center rounded-lg text-xs font-bold',
                            isActive
                              ? 'bg-orange-500 text-white'
                              : 'bg-muted text-muted-foreground group-hover:bg-orange-500/20 group-hover:text-orange-500'
                          )}
                        >
                          {index + 1}
                        </span>
                        <div>
                          <div className="text-xs font-bold text-foreground group-hover:text-orange-500 transition-colors">
                            Scene {index + 1} • {t.duration}s
                          </div>
                          <div className="text-[10px] font-mono text-muted-foreground">
                            {formatTime(t.start)} – {formatTime(t.end)}
                          </div>
                        </div>
                      </button>

                      {/* Palette swatches */}
                      <div className="flex items-center gap-1.5">
                        <div className="flex -space-x-1">
                          {scene.palette.map((hex, i) => (
                            <span
                              key={`${index}-pal-${i}`}
                              className="h-3.5 w-3.5 rounded-full ring-1 ring-black/25"
                              style={{ backgroundColor: hex }}
                              title={hex}
                            />
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Real AI Scene Visual Thumbnail + Engine Badge */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => handleJumpToScene(index)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleJumpToScene(index);
                        }
                      }}
                      className="group relative aspect-video w-full overflow-hidden rounded-xl border border-border/70 bg-slate-950 cursor-pointer"
                    >
                      {scene.imageDataUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={scene.imageDataUrl}
                          alt={scene.headline || `Scene ${index + 1} visual`}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div
                          className="flex h-full w-full flex-col items-center justify-center p-3 text-center"
                          style={{
                            background: `linear-gradient(135deg, ${scene.palette[0]} 0%, ${scene.palette[1]} 60%, ${scene.palette[2]} 100%)`,
                          }}
                        >
                          <ImageIcon className="h-5 w-5 text-white/75 mb-1" />
                          <span className="text-[10px] font-medium text-white/85">
                            Procedural fallback • Click Regenerate for AI visual
                          </span>
                        </div>
                      )}

                      {/* Engine Badge */}
                      <div className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md border border-white/15 bg-slate-950/75 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
                        <Sparkles className="h-2.5 w-2.5 text-orange-400" />
                        <span>
                          {scene.imageDataUrl
                            ? scene.imageEngine || 'AI Scene Visual'
                            : 'Procedural Canvas'}
                        </span>
                      </div>

                      {/* Regenerating Spinner Overlay */}
                      {isRegenerating && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-slate-950/75 backdrop-blur-xs text-white">
                          <Loader2 className="h-5 w-5 animate-spin text-orange-400" />
                          <span className="text-[11px] font-semibold">
                            Regenerating Visual...
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-semibold uppercase tracking-wider">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md border border-border/80 bg-muted/60 px-2 py-0.5 text-muted-foreground">
                          Cam: {scene.cameraMove}
                        </span>
                        <span className="rounded-md border border-border/80 bg-muted/60 px-2 py-0.5 text-muted-foreground">
                          Mood: {scene.moodIcon}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={isRegenerating || isExporting}
                        onClick={() => void handleRegenerateSceneVisual(index)}
                        className="inline-flex items-center gap-1 rounded-md border border-orange-500/40 bg-orange-500/10 hover:bg-orange-500/20 px-2 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-orange-600 dark:text-orange-300 transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw
                          className={cn('h-3 w-3', isRegenerating && 'animate-spin')}
                        />
                        {isRegenerating ? 'Regenerating...' : 'Regenerate Scene Visual'}
                      </button>
                    </div>

                    {/* Live Editable Fields */}
                    <div className="space-y-2.5">
                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Headline
                        </label>
                        <input
                          type="text"
                          value={scene.headline}
                          onFocus={() => handleJumpToScene(index, true)}
                          onChange={(e) => handleSceneEdit(index, 'headline', e.target.value)}
                          className="w-full rounded-lg border border-border/80 bg-background/80 px-2.5 py-1.5 text-xs font-semibold text-foreground outline-none focus:border-orange-500/60"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Caption
                        </label>
                        <textarea
                          rows={2}
                          value={scene.caption}
                          onFocus={() => handleJumpToScene(index, true)}
                          onChange={(e) => handleSceneEdit(index, 'caption', e.target.value)}
                          className="w-full rounded-lg border border-border/80 bg-background/80 px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-orange-500/60 resize-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Voiceover Narration
                        </label>
                        <textarea
                          rows={2}
                          value={scene.narration}
                          onFocus={() => handleJumpToScene(index, true)}
                          onChange={(e) => handleSceneEdit(index, 'narration', e.target.value)}
                          className="w-full rounded-lg border border-border/80 bg-background/80 px-2.5 py-1.5 text-xs text-muted-foreground focus:text-foreground outline-none focus:border-orange-500/60 resize-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Editable Visual Prompt Footer + Copy Button */}
                  <div className="pt-2.5 border-t border-border/60 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Visual Prompt
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyPrompt(scene.visualPrompt, index)}
                        className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-muted/50 hover:bg-accent px-2 py-0.5 text-[10px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                      >
                        {copied ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-500" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copy Prompt
                          </>
                        )}
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={scene.visualPrompt}
                      onFocus={() => handleJumpToScene(index, true)}
                      onChange={(e) => handleSceneEdit(index, 'visualPrompt', e.target.value)}
                      placeholder="Describe the exact visual scene to illustrate..."
                      className="w-full rounded-lg border border-border/70 bg-background/70 px-2.5 py-1.5 text-[11px] leading-relaxed text-muted-foreground focus:text-foreground outline-none focus:border-orange-500/60 resize-none"
                    />
                  </div>
                </motion.div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

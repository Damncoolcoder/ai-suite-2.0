'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import {
  Bot,
  Bug,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  EyeOff,
  Gauge,
  ImagePlus,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Square,
  TestTube2,
  Trash2,
  User,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useAIWorkspace } from '@/components/theme-provider';
import { getByokHeaders } from '@/lib/byok';
import {
  deleteThread,
  loadThreads,
  recordUsageEvent,
  saveThread,
  uid,
} from '@/lib/storage';
import type { ChatMessage, ChatThread } from '@/lib/types';

type CodeLanguage =
  | 'Auto'
  | 'HTML/CSS/JS Live App'
  | 'TypeScript / React'
  | 'Python'
  | 'Java / Spring Boot'
  | 'SQL'
  | 'C++';

const LANGUAGES: CodeLanguage[] = [
  'Auto',
  'HTML/CSS/JS Live App',
  'TypeScript / React',
  'Python',
  'Java / Spring Boot',
  'SQL',
  'C++',
];

const CODE_ACTION_CHIPS = [
  {
    label: 'Explain',
    icon: Sparkles,
    instruction:
      'Explain how the latest code works step-by-step, highlighting architecture decisions and tricky edge cases.',
  },
  {
    label: 'Refactor',
    icon: Wand2,
    instruction:
      'Refactor the latest code for production readability, modularity, strong typing, and clean error handling. Return the full improved code.',
  },
  {
    label: 'Find Bugs',
    icon: Bug,
    instruction:
      'Audit the latest code for subtle bugs, security vulnerabilities, race conditions, and edge-case failures, then provide the fixed version.',
  },
  {
    label: 'Write Unit Tests',
    icon: TestTube2,
    instruction:
      'Write a comprehensive unit test suite covering happy paths, boundary conditions, and failure modes for the latest code.',
  },
  {
    label: 'Optimize Big-O',
    icon: Gauge,
    instruction:
      'Analyze the time and space complexity (Big-O) of the latest code, identify bottlenecks, and provide an optimized implementation.',
  },
];

const STARTER_BUILDS = [
  {
    title: 'Interactive Pomodoro Focus App',
    lang: 'HTML/CSS/JS Live App' as CodeLanguage,
    badge: 'LIVE SANDBOX',
    prompt:
      'Build a sleek dark-mode Pomodoro Focus Timer with an animated SVG progress ring, session presets (25/5/15m), task checklist, and Web Audio chime in a single self-contained ```html file.',
  },
  {
    title: 'Interactive Sorting Visualizer',
    lang: 'HTML/CSS/JS Live App' as CodeLanguage,
    badge: 'LIVE SANDBOX',
    prompt:
      'Create an interactive Sorting Algorithm Visualizer (QuickSort, MergeSort, BubbleSort) with speed slider, array size control, and glowing bar animations in a single complete ```html document.',
  },
  {
    title: 'TypeScript Token Bucket Limiter',
    lang: 'TypeScript / React' as CodeLanguage,
    badge: 'TYPESCRIPT',
    prompt:
      'Implement a production-grade TypeScript Token Bucket rate limiter with per-key state, TTL cleanup, Express/Next.js middleware wrapper, and Big-O complexity notes.',
  },
  {
    title: 'Spring Boot Async Job Queue',
    lang: 'Java / Spring Boot' as CodeLanguage,
    badge: 'JAVA',
    prompt:
      'Write a clean Java Spring Boot service demonstrating an idempotent async job processor with retry backoff, status endpoint, and PostgreSQL schema.',
  },
];

function extractTextFromNode(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractTextFromNode).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractTextFromNode(node.props.children);
  }
  return '';
}

function guessExtension(lang: string): string {
  const map: Record<string, string> = {
    html: 'html',
    htm: 'html',
    tsx: 'tsx',
    ts: 'ts',
    typescript: 'ts',
    jsx: 'jsx',
    js: 'js',
    javascript: 'js',
    py: 'py',
    python: 'py',
    java: 'java',
    sql: 'sql',
    cpp: 'cpp',
    'c++': 'cpp',
    c: 'c',
    css: 'css',
    json: 'json',
    bash: 'sh',
    sh: 'sh',
    yaml: 'yml',
    md: 'md',
  };
  return map[lang.toLowerCase()] || 'txt';
}

function extractLatestHtmlBlock(markdown: string): string | null {
  const regex = /```(?:html|htm)\s*\n([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  let latest: string | null = null;
  while ((match = regex.exec(markdown)) !== null) {
    if (match[1]?.trim()) {
      latest = match[1].trim();
    }
  }
  return latest;
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function buildSystemPromptForLanguage(lang: CodeLanguage): string {
  if (lang === 'HTML/CSS/JS Live App') {
    return 'You are a Principal Frontend Engineer. Output a single, complete, self-contained HTML5 file inside a ```html code block with inline <style> and <script> tags so it executes directly inside a sandboxed browser iframe with zero external dependencies. Make the UI modern, responsive, and immediately interactive.';
  }
  if (lang === 'Auto') {
    return 'You are a Staff Software Engineer. Write clean, production-grade code with explicit language-tagged fenced code blocks, brief architectural reasoning, and edge-case handling. If the user asks for an interactive web app, output a complete single-file ```html block.';
  }
  return `You are a Staff Software Engineer specializing in ${lang}. Write clean, idiomatic, production-ready ${lang} code inside properly language-tagged fenced code blocks, with concise explanations of design choices and complexity.`;
}

function StudioCodeBlock({
  children,
  onLaunchPreview,
}: {
  children?: React.ReactNode;
  onLaunchPreview: (html: string) => void;
}) {
  const [copied, setCopied] = useState(false);

  const info = useMemo(() => {
    let lang = 'code';
    if (React.isValidElement<{ className?: string; children?: React.ReactNode }>(children)) {
      const m = /language-([\w+-]+)/.exec(children.props.className || '');
      if (m) lang = m[1];
    }
    const raw = extractTextFromNode(children).replace(/\n$/, '');
    const isHtml =
      lang.toLowerCase() === 'html' ||
      lang.toLowerCase() === 'htm' ||
      raw.trimStart().toLowerCase().startsWith('<!doctype html') ||
      raw.trimStart().toLowerCase().startsWith('<html');
    return { lang, raw, isHtml };
  }, [children]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(info.raw);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleDownload = () => {
    const ext = guessExtension(info.lang);
    downloadTextFile(`snippet-${Date.now().toString(36)}.${ext}`, info.raw);
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-border bg-zinc-950 text-zinc-100 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-zinc-900/95 px-3.5 py-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
          <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-300">
            {info.lang}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {info.isHtml && (
            <button
              type="button"
              onClick={() => onLaunchPreview(info.raw)}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/30 cursor-pointer"
            >
              <Play className="h-3 w-3 fill-current" />
              Live Preview
            </button>
          )}

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white cursor-pointer"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy Code'}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Download
          </button>
        </div>
      </div>

      <div className="overflow-x-auto p-3.5 font-mono text-[13px] leading-relaxed">
        <pre className="m-0 bg-transparent p-0">{children}</pre>
      </div>
    </div>
  );
}

export default function CodeStudioPage() {
  const { selectedModel } = useAIWorkspace();

  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [language, setLanguage] = useState<CodeLanguage>('Auto');
  const [input, setInput] = useState<string>('');
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [attachedImageName, setAttachedImageName] = useState<string>('');
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Live HTML/CSS/JS Preview Sandbox state
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [previewFullWidth, setPreviewFullWidth] = useState<boolean>(false);
  const [previewHtml, setPreviewHtml] = useState<string>('');
  const [previewKey, setPreviewKey] = useState<number>(0);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const initialQueryHandledRef = useRef<boolean>(false);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? null,
    [threads, activeThreadId]
  );

  const messages = useMemo(() => activeThread?.messages ?? [], [activeThread]);

  const latestHtmlFromThread = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'assistant') {
        const html = extractLatestHtmlBlock(messages[i].content);
        if (html) return html;
      }
    }
    return null;
  }, [messages]);

  const hasAssistantOutput = useMemo(
    () => messages.some((m) => m.role === 'assistant' && m.content.trim().length > 0),
    [messages]
  );

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [threads, searchQuery]);

  useEffect(() => {
    const loaded = loadThreads('code');
    setThreads(loaded);
    if (loaded.length > 0) {
      setActiveThreadId(loaded[0].id);
    }
    if (typeof window !== 'undefined' && window.innerWidth < 1200) {
      setSidebarOpen(false);
    }
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isStreaming]);

  const persistThread = useCallback((updated: ChatThread) => {
    saveThread(updated);
    setThreads((prev) => {
      const exists = prev.some((t) => t.id === updated.id);
      const next = exists
        ? prev.map((t) => (t.id === updated.id ? updated : t))
        : [updated, ...prev];
      return [...next].sort((a, b) => b.updatedAt - a.updatedAt);
    });
  }, []);

  const openLivePreview = useCallback((html: string) => {
    setPreviewHtml(html);
    setPreviewOpen(true);
    setPreviewKey((k) => k + 1);
    setSidebarOpen(false);
  }, []);

  const processImageFile = useCallback((file: File) => {
    if (!file.type.startsWith('image/')) {
      setErrorBanner('Please attach a valid screenshot image (PNG, JPG, WEBP).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorBanner('Image exceeds 10 MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachedImage(reader.result);
        setAttachedImageName(file.name);
        setErrorBanner(null);
      }
    };
    reader.readAsDataURL(file);
  }, []);

  const handleNewSession = () => {
    if (isStreaming) abortRef.current?.abort();
    setActiveThreadId(null);
    setPreviewOpen(false);
    setPreviewFullWidth(false);
    setPreviewHtml('');
    setInput('');
    setAttachedImage(null);
    setAttachedImageName('');
    setErrorBanner(null);
  };

  const handleDeleteThread = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    deleteThread(id);
    setThreads((prev) => {
      const next = prev.filter((t) => t.id !== id);
      if (activeThreadId === id) {
        setActiveThreadId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const sendCodePrompt = useCallback(
    async (overridePrompt?: string, overrideLang?: CodeLanguage, forceNewThread?: boolean) => {
      const activeLang = overrideLang ?? language;
      if (overrideLang) setLanguage(overrideLang);

      const promptText = (overridePrompt ?? input).trim();
      const imagePayload = overridePrompt ? undefined : attachedImage || undefined;

      if ((!promptText && !imagePayload) || isStreaming) return;

      setErrorBanner(null);
      setInput('');
      setAttachedImage(null);
      setAttachedImageName('');

      const now = Date.now();
      const effectivePrompt =
        promptText ||
        'Convert this UI screenshot into clean, responsive HTML/CSS/JS code in a single ```html file.';

      const userMsg: ChatMessage = {
        id: uid('msg'),
        role: 'user',
        content: effectivePrompt,
        imageDataUrl: imagePayload,
        createdAt: now,
      };

      const assistantMsgId = uid('msg');
      const assistantPlaceholder: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        provider: selectedModel.provider,
        model: selectedModel.model,
        createdAt: now + 1,
      };

      const baseThread: ChatThread =
        !forceNewThread && activeThread
          ? activeThread
          : {
              id: uid('code'),
              title: effectivePrompt.slice(0, 56),
              tool: 'code',
              messages: [],
              updatedAt: now,
            };

      const priorMessages = baseThread.messages;
      const workingThread: ChatThread = {
        ...baseThread,
        title:
          baseThread.messages.length === 0 ? effectivePrompt.slice(0, 56) : baseThread.title,
        messages: [...priorMessages, userMsg, assistantPlaceholder],
        updatedAt: now,
      };

      setActiveThreadId(workingThread.id);
      persistThread(workingThread);

      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);

      const startedAt = performance.now();
      let accumulated = '';
      let finalProvider: string = selectedModel.provider;
      let finalModel: string = selectedModel.model;
      let finalLatencyMs = 0;

      const updateAssistant = (patch: Partial<ChatMessage>) => {
        setThreads((prev) =>
          prev.map((t) => {
            if (t.id !== workingThread.id) return t;
            return {
              ...t,
              updatedAt: Date.now(),
              messages: t.messages.map((m) =>
                m.id === assistantMsgId ? { ...m, ...patch } : m
              ),
            };
          })
        );
      };

      try {
        const apiMessages = [...priorMessages, userMsg].map((m) => ({
          role: m.role,
          content: m.content,
          ...(m.imageDataUrl ? { imageDataUrl: m.imageDataUrl } : {}),
        }));

        const res = await fetch('/api/v2/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getByokHeaders() },
          signal: controller.signal,
          body: JSON.stringify({
            messages: apiMessages,
            systemPrompt: buildSystemPromptForLanguage(activeLang),
            provider: selectedModel.provider,
            model: selectedModel.model,
            temperature: 0.25,
            stream: true,
            mode: 'code',
          }),
        });

        if (!res.ok) {
          let errText = `Code generation failed (${res.status})`;
          try {
            const errJson = (await res.json()) as { error?: string };
            if (errJson.error) errText = errJson.error;
          } catch {
            // keep fallback
          }
          throw new Error(errText);
        }

        const contentType = res.headers.get('content-type') || '';

        if (contentType.includes('application/json') || !res.body) {
          const data = (await res.json()) as {
            content?: string;
            text?: string;
            error?: string;
            provider?: string;
            model?: string;
            latencyMs?: number;
          };
          if (data.error) throw new Error(data.error);
          accumulated = data.content || data.text || '';
          finalProvider = data.provider || finalProvider;
          finalModel = data.model || finalModel;
          finalLatencyMs = data.latencyMs || Math.round(performance.now() - startedAt);
          updateAssistant({
            content: accumulated,
            provider: finalProvider,
            model: finalModel,
            latencyMs: finalLatencyMs,
          });
        } else {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';

            for (const rawLine of lines) {
              const line = rawLine.trim();
              if (!line || !line.startsWith('data:')) continue;
              const payload = line.slice(5).trim();
              if (!payload || payload === '[DONE]') continue;

              try {
                const parsed = JSON.parse(payload) as {
                  delta?: string;
                  done?: boolean;
                  error?: string;
                  provider?: string;
                  model?: string;
                  latencyMs?: number;
                };
                if (parsed.error) throw new Error(parsed.error);
                if (parsed.delta) {
                  accumulated += parsed.delta;
                  updateAssistant({ content: accumulated });
                }
                if (parsed.done) {
                  finalProvider = parsed.provider || finalProvider;
                  finalModel = parsed.model || finalModel;
                  finalLatencyMs =
                    parsed.latencyMs ?? Math.round(performance.now() - startedAt);
                }
              } catch (parseErr) {
                if (parseErr instanceof Error && parseErr.message !== 'Unexpected end of JSON input') {
                  if (!payload.startsWith('{')) continue;
                  throw parseErr;
                }
              }
            }
          }
        }

        if (!finalLatencyMs) {
          finalLatencyMs = Math.round(performance.now() - startedAt);
        }

        const finalAssistantMsg: ChatMessage = {
          ...assistantPlaceholder,
          content: accumulated || '_No code generated._',
          provider: finalProvider,
          model: finalModel,
          latencyMs: finalLatencyMs,
        };

        persistThread({
          ...workingThread,
          messages: [...priorMessages, userMsg, finalAssistantMsg],
          updatedAt: Date.now(),
        });

        // Auto-refresh sandbox if HTML was generated and preview is already open (or user chose HTML Live App)
        const extractedHtml = extractLatestHtmlBlock(finalAssistantMsg.content);
        if (extractedHtml && (previewOpen || activeLang === 'HTML/CSS/JS Live App')) {
          setPreviewHtml(extractedHtml);
          setPreviewOpen(true);
          setPreviewKey((k) => k + 1);
        }

        recordUsageEvent({
          tool: 'code',
          provider: finalProvider,
          model: finalModel,
          latencyMs: finalLatencyMs,
          promptChars: userMsg.content.length,
          responseChars: finalAssistantMsg.content.length,
        });
      } catch (err) {
        const isAbort =
          err instanceof Error && (err.name === 'AbortError' || err.message.includes('aborted'));

        if (isAbort) {
          persistThread({
            ...workingThread,
            messages: [
              ...priorMessages,
              userMsg,
              {
                ...assistantPlaceholder,
                content: accumulated ? `${accumulated}\n\n_(Stopped)_` : '_(Stopped)_',
                provider: finalProvider,
                model: finalModel,
                latencyMs: Math.round(performance.now() - startedAt),
              },
            ],
            updatedAt: Date.now(),
          });
        } else {
          const message = err instanceof Error ? err.message : 'Unable to reach /api/v2/chat';
          setErrorBanner(message);
          persistThread({
            ...workingThread,
            messages: [
              ...priorMessages,
              userMsg,
              {
                ...assistantPlaceholder,
                content: `**Code Studio Error:** ${message}`,
                provider: finalProvider,
                model: finalModel,
                latencyMs: Math.round(performance.now() - startedAt),
              },
            ],
            updatedAt: Date.now(),
          });
        }
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [language, input, attachedImage, isStreaming, selectedModel, activeThread, persistThread, previewOpen]
  );

  // Read ?q= query parameter safely without useSearchParams
  useEffect(() => {
    if (initialQueryHandledRef.current || typeof window === 'undefined') return;
    const q = new URLSearchParams(window.location.search).get('q')?.trim();
    if (q) {
      initialQueryHandledRef.current = true;
      window.history.replaceState({}, '', window.location.pathname);
      void sendCodePrompt(q, undefined, true);
    }
  }, [sendCodePrompt]);

  return (
    <div
      className="relative flex h-[calc(100vh-4rem)] w-full overflow-hidden border-t border-border bg-background"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file && file.type.startsWith('image/')) processImageFile(file);
      }}
    >
      {isDragging && (
        <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-emerald-500/15 backdrop-blur-xs">
          <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-emerald-500 bg-card/95 px-10 py-8 shadow-2xl">
            <ImagePlus className="h-10 w-10 text-emerald-500" />
            <p className="text-base font-semibold">Drop UI Screenshot for Screenshot-to-Code</p>
            <p className="text-xs text-muted-foreground">Generates clean responsive HTML/React</p>
          </div>
        </div>
      )}

      {/* Left Collapsible Coding Threads Sidebar */}
      <aside
        className={cn(
          'flex shrink-0 flex-col border-r border-border bg-card/50 transition-all duration-200',
          sidebarOpen && !previewFullWidth ? 'w-68' : 'w-0 overflow-hidden border-r-0'
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-border p-3">
          <Button
            onClick={handleNewSession}
            size="sm"
            className="flex-1 justify-start gap-2 bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Session
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setSidebarOpen(false)}
            className="h-8 w-8 cursor-pointer"
          >
            <PanelLeftClose className="h-4 w-4" />
          </Button>
        </div>

        <div className="p-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter coding sessions..."
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-1 scrollablerow">
          {filteredThreads.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-muted-foreground">
              No coding threads saved yet.
            </p>
          ) : (
            filteredThreads.map((t) => {
              const active = t.id === activeThreadId;
              return (
                <div
                  key={t.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setActiveThreadId(t.id);
                    const html = [...t.messages]
                      .reverse()
                      .map((m) => (m.role === 'assistant' ? extractLatestHtmlBlock(m.content) : null))
                      .find(Boolean);
                    if (html) setPreviewHtml(html);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setActiveThreadId(t.id);
                  }}
                  className={cn(
                    'group flex items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition cursor-pointer',
                    active
                      ? 'bg-emerald-500/15 text-foreground ring-1 ring-emerald-500/30'
                      : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-foreground">{t.title}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {t.messages.length} turns
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteThread(t.id, e)}
                    className="rounded p-1 text-muted-foreground opacity-0 transition hover:bg-destructive/15 hover:text-destructive group-hover:opacity-100 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Center + Right Split Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Studio Toolbar */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border bg-card/40 px-4 py-2.5 backdrop-blur-sm">
          <div className="flex items-center gap-2.5">
            {(!sidebarOpen || previewFullWidth) && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  setPreviewFullWidth(false);
                  setSidebarOpen(true);
                }}
                className="h-8 w-8 cursor-pointer"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </Button>
            )}
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500">
              <Code2 className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-semibold leading-tight">Interactive Code Studio 2.0</h1>
              <p className="text-[11px] text-muted-foreground">
                Live HTML/CSS/JS Sandbox · Screenshot-to-Code · 1-Click Refactoring
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as CodeLanguage)}
              className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs font-medium outline-none focus:border-emerald-500 cursor-pointer"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>

            {(latestHtmlFromThread || previewHtml) && (
              <Button
                type="button"
                size="sm"
                variant={previewOpen ? 'default' : 'outline'}
                onClick={() => {
                  if (!previewOpen && latestHtmlFromThread) {
                    setPreviewHtml(latestHtmlFromThread);
                    setPreviewKey((k) => k + 1);
                  }
                  setPreviewOpen((v) => !v);
                  if (previewOpen) setPreviewFullWidth(false);
                }}
                className={cn(
                  'h-8 gap-1.5 text-xs cursor-pointer',
                  previewOpen && 'bg-emerald-600 text-white hover:bg-emerald-500'
                )}
              >
                {previewOpen ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {previewOpen ? 'Hide Preview' : 'Live Preview'}
              </Button>
            )}

            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-300">
              <Zap className="h-3 w-3" />
              {selectedModel.label}
            </span>
          </div>
        </header>

        {errorBanner && (
          <div className="mx-4 mt-2.5 flex items-center justify-between rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2 text-xs text-destructive">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="rounded p-0.5 hover:bg-destructive/15 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Split Content Area: Chat + Live Sandbox Iframe */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Code Chat Pane */}
          {!previewFullWidth && (
            <div
              className={cn(
                'flex min-w-0 flex-col',
                previewOpen ? 'w-1/2 border-r border-border' : 'w-full'
              )}
            >
              <div className="flex-1 overflow-y-auto px-4 py-5 scrollablerow">
                <div className={cn('mx-auto flex flex-col gap-5', previewOpen ? 'max-w-full' : 'max-w-4xl')}>
                  {messages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-8 text-center">
                      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/25">
                        <Code2 className="h-7 w-7" />
                      </div>
                      <h2 className="text-2xl font-bold tracking-tight">
                        Build, audit, and preview code in real time
                      </h2>
                      <p className="mt-1.5 max-w-lg text-sm text-muted-foreground">
                        Generate full single-file HTML/CSS/JS apps with instant sandboxed preview,
                        or drop a UI screenshot to convert it into code.
                      </p>

                      <div className="mt-7 grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
                        {STARTER_BUILDS.map((starter) => (
                          <button
                            key={starter.title}
                            type="button"
                            onClick={() => void sendCodePrompt(starter.prompt, starter.lang)}
                            className="group rounded-xl border border-border bg-card p-4 text-left transition hover:border-emerald-500/50 hover:bg-emerald-500/5 cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold group-hover:text-emerald-500 transition">
                                {starter.title}
                              </span>
                              <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                {starter.badge}
                              </span>
                            </div>
                            <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground">
                              {starter.prompt}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    messages.map((msg, idx) => {
                      const isUser = msg.role === 'user';
                      const showCursor = isStreaming && !isUser && idx === messages.length - 1;

                      return (
                        <div
                          key={msg.id}
                          className={cn('flex gap-3', isUser ? 'flex-row-reverse' : 'flex-row')}
                        >
                          <div
                            className={cn(
                              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border shadow-xs',
                              isUser
                                ? 'border-emerald-500/30 bg-emerald-600 text-white'
                                : 'border-border bg-card text-emerald-500'
                            )}
                          >
                            {isUser ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                          </div>

                          <div
                            className={cn(
                              'min-w-0 max-w-[90%] rounded-2xl px-4 py-3 text-sm shadow-xs',
                              isUser
                                ? 'bg-emerald-600 text-white'
                                : 'border border-border bg-card text-card-foreground'
                            )}
                          >
                            {msg.imageDataUrl && (
                              <div className="mb-2.5 overflow-hidden rounded-xl border border-white/15">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={msg.imageDataUrl}
                                  alt="UI reference screenshot"
                                  className="max-h-56 w-auto object-contain"
                                />
                              </div>
                            )}

                            {isUser ? (
                              <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                            ) : (
                              <div className="space-y-2 leading-7 [&_h1]:text-lg [&_h1]:font-bold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:text-sm [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5">
                                <ReactMarkdown
                                  rehypePlugins={[rehypeHighlight]}
                                  components={{
                                    pre: ({ children }) => (
                                      <StudioCodeBlock onLaunchPreview={openLivePreview}>
                                        {children}
                                      </StudioCodeBlock>
                                    ),
                                    code: ({ className, children, ...props }) => {
                                      const isBlock = Boolean(
                                        className && className.includes('language-')
                                      );
                                      if (isBlock) {
                                        return (
                                          <code className={className} {...props}>
                                            {children}
                                          </code>
                                        );
                                      }
                                      return (
                                        <code
                                          className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[12.5px] text-emerald-600 dark:text-emerald-300"
                                          {...props}
                                        >
                                          {children}
                                        </code>
                                      );
                                    },
                                  }}
                                >
                                  {msg.content}
                                </ReactMarkdown>
                                {showCursor && (
                                  <span className="inline-block h-4 w-2 animate-pulse rounded-xs bg-emerald-500 align-middle" />
                                )}
                              </div>
                            )}

                            {!isUser && !showCursor && msg.content && (
                              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-2 text-[10px] font-mono text-muted-foreground">
                                {msg.provider && (
                                  <span className="rounded-full bg-muted px-2 py-0.5 uppercase">
                                    {msg.provider}
                                  </span>
                                )}
                                {msg.model && (
                                  <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-emerald-600 dark:text-emerald-300">
                                    {msg.model}
                                  </span>
                                )}
                                {typeof msg.latencyMs === 'number' && msg.latencyMs > 0 && (
                                  <span className="rounded-full bg-muted px-2 py-0.5">
                                    {(msg.latencyMs / 1000).toFixed(2)}s
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>
              </div>

              {/* 1-Click Code Action Chips + Input Composer */}
              <div className="border-t border-border bg-card/60 px-4 py-3 backdrop-blur-sm">
                <div className={cn('mx-auto', previewOpen ? 'max-w-full' : 'max-w-4xl')}>
                  {hasAssistantOutput && (
                    <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-[11px] font-medium text-muted-foreground">
                        Quick Actions:
                      </span>
                      {CODE_ACTION_CHIPS.map((chip) => {
                        const Icon = chip.icon;
                        return (
                          <button
                            key={chip.label}
                            type="button"
                            disabled={isStreaming}
                            onClick={() => void sendCodePrompt(chip.instruction)}
                            className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground transition hover:border-emerald-500/50 hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-300 disabled:opacity-50 cursor-pointer"
                          >
                            <Icon className="h-3 w-3" />
                            {chip.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {attachedImage && (
                    <div className="mb-2 flex items-center gap-3 rounded-xl border border-border bg-muted/60 p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={attachedImage}
                        alt="Screenshot preview"
                        className="h-11 w-11 rounded-lg object-cover border border-border"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium">
                          {attachedImageName || 'UI Screenshot'}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Screenshot-to-Code vision attached
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 cursor-pointer"
                        onClick={() => {
                          setAttachedImage(null);
                          setAttachedImageName('');
                        }}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  )}

                  <div className="flex items-end gap-2 rounded-2xl border border-border bg-background p-2 shadow-xs focus-within:border-emerald-500/60 focus-within:ring-2 focus-within:ring-emerald-500/15">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) processImageFile(f);
                        e.target.value = '';
                      }}
                    />

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={isStreaming}
                      title="Attach UI screenshot for Screenshot-to-Code"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-9 w-9 shrink-0 rounded-xl text-muted-foreground hover:text-emerald-500 cursor-pointer"
                    >
                      <ImagePlus className="h-4 w-4" />
                    </Button>

                    <textarea
                      rows={1}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onPaste={(e) => {
                        const items = e.clipboardData?.items;
                        if (!items) return;
                        for (let i = 0; i < items.length; i++) {
                          if (items[i].type.startsWith('image/')) {
                            const f = items[i].getAsFile();
                            if (f) {
                              processImageFile(f);
                              break;
                            }
                          }
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void sendCodePrompt();
                        }
                      }}
                      disabled={isStreaming}
                      placeholder={`Describe what to build in ${language}, or paste a UI screenshot...`}
                      className="max-h-40 min-h-[38px] flex-1 resize-none bg-transparent px-1.5 py-2 text-sm outline-none placeholder:text-muted-foreground"
                    />

                    {isStreaming ? (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => abortRef.current?.abort()}
                        className="h-9 gap-1.5 rounded-xl px-3.5 cursor-pointer"
                      >
                        <Square className="h-3.5 w-3.5 fill-current" />
                        Stop
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        disabled={!input.trim() && !attachedImage}
                        onClick={() => void sendCodePrompt()}
                        className="h-9 gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-white hover:bg-emerald-500 cursor-pointer"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Run
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Live HTML/CSS/JS Preview Sandbox Split Pane */}
          {previewOpen && (
            <div className={cn('flex flex-col bg-zinc-950', previewFullWidth ? 'w-full' : 'w-1/2')}>
              <div className="flex items-center justify-between border-b border-white/10 bg-zinc-900 px-3.5 py-2 text-xs text-zinc-200">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="font-semibold">Live HTML/CSS/JS Sandbox</span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                    sandbox=&quot;allow-scripts&quot;
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    title="Refresh Sandbox"
                    onClick={() => setPreviewKey((k) => k + 1)}
                    className="h-7 w-7 text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    title="Download HTML file"
                    onClick={() =>
                      downloadTextFile(
                        `live-preview-${Date.now().toString(36)}.html`,
                        previewHtml || latestHtmlFromThread || ''
                      )
                    }
                    className="h-7 w-7 text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    title={previewFullWidth ? 'Split view' : 'Full-width preview'}
                    onClick={() => setPreviewFullWidth((v) => !v)}
                    className="h-7 w-7 text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    {previewFullWidth ? (
                      <Minimize2 className="h-3.5 w-3.5" />
                    ) : (
                      <Maximize2 className="h-3.5 w-3.5" />
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    title="Close Preview"
                    onClick={() => {
                      setPreviewOpen(false);
                      setPreviewFullWidth(false);
                    }}
                    className="h-7 w-7 text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              <div className="relative flex-1 bg-white">
                <iframe
                  key={previewKey}
                  title="Live HTML Sandbox Preview"
                  sandbox="allow-scripts"
                  srcDoc={previewHtml || latestHtmlFromThread || ''}
                  className="h-full w-full border-0"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

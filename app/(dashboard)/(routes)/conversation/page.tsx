'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import {
  Bot,
  Check,
  Copy,
  Headphones,
  ImagePlus,
  MessageSquare,
  Mic,
  MicOff,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  User,
  Volume2,
  VolumeX,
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

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

const QUICK_PROMPTS = [
  {
    title: 'System Design Blueprint',
    tag: 'Architecture',
    prompt:
      'Design a fault-tolerant real-time notification system for 1M concurrent users. Cover API contracts, queue topology, database schema, and scaling bottlenecks.',
  },
  {
    title: 'RAG vs Fine-Tuning',
    tag: 'AI / ML',
    prompt:
      'Compare Retrieval-Augmented Generation (RAG), Fine-Tuning, and Long-Context prompting. Include when to use each, failure modes, and a concise decision matrix.',
  },
  {
    title: 'DSA 12-Week Roadmap',
    tag: 'Career',
    prompt:
      'Create a structured 12-week Data Structures & Algorithms interview prep roadmap with weekly milestones, key patterns, and must-solve problem categories.',
  },
  {
    title: 'Critique My Startup Idea',
    tag: 'Strategy',
    prompt:
      'Act as a YC partner. Ask me 5 razor-sharp questions and give a framework to validate an AI developer productivity tool before writing code.',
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

function formatRelativeTime(ts: number): string {
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function CodeBlockPre({ children }: { children?: React.ReactNode }) {
  const [copied, setCopied] = useState(false);

  const codeInfo = useMemo(() => {
    let lang = 'text';
    if (React.isValidElement<{ className?: string; children?: React.ReactNode }>(children)) {
      const match = /language-([\w-]+)/.exec(children.props.className || '');
      if (match) lang = match[1];
    }
    const raw = extractTextFromNode(children).replace(/\n$/, '');
    return { lang, raw };
  }, [children]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeInfo.raw);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard denial
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-border bg-zinc-950 text-zinc-100 shadow-sm">
      <div className="flex items-center justify-between border-b border-white/10 bg-zinc-900/90 px-3.5 py-1.5 text-xs text-zinc-400">
        <span className="font-mono uppercase tracking-wider text-[11px]">{codeInfo.lang}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white cursor-pointer"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="overflow-x-auto p-3.5 text-[13px] leading-relaxed font-mono">
        <pre className="m-0 bg-transparent p-0">{children}</pre>
      </div>
    </div>
  );
}

export default function ConversationStudioPage() {
  const { selectedModel } = useAIWorkspace();

  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [input, setInput] = useState<string>('');
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [attachedImageName, setAttachedImageName] = useState<string>('');
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const [systemPrompt, setSystemPrompt] = useState<string>('');
  const [temperature, setTemperature] = useState<number>(0.7);
  const [showSettings, setShowSettings] = useState<boolean>(false);

  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Voice Mode (Web Speech API)
  const [speechSupported, setSpeechSupported] = useState<boolean>(false);
  const [ttsSupported, setTtsSupported] = useState<boolean>(false);
  const [isListening, setIsListening] = useState<boolean>(false);
  const [handsFree, setHandsFree] = useState<boolean>(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const handsFreeRef = useRef<boolean>(false);
  const isListeningRef = useRef<boolean>(false);
  const suppressAutoSendRef = useRef<boolean>(false);
  const sendMessageRef = useRef<((overridePrompt?: string, forceNewThread?: boolean) => Promise<void>) | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const initialQueryHandledRef = useRef<boolean>(false);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? null,
    [threads, activeThreadId]
  );

  const messages = useMemo(() => activeThread?.messages ?? [], [activeThread]);

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [threads, searchQuery]);

  // Load persisted threads + detect Web Speech API support
  useEffect(() => {
    const loaded = loadThreads('conversation');
    setThreads(loaded);
    if (loaded.length > 0) {
      setActiveThreadId(loaded[0].id);
    }

    if (typeof window !== 'undefined') {
      const win = window as unknown as {
        SpeechRecognition?: SpeechRecognitionCtor;
        webkitSpeechRecognition?: SpeechRecognitionCtor;
      };
      setSpeechSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
      setTtsSupported('speechSynthesis' in window);
      if (window.innerWidth < 1024) {
        setSidebarOpen(false);
      }
    }

    return () => {
      suppressAutoSendRef.current = true;
      abortRef.current?.abort();
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    handsFreeRef.current = handsFree;
  }, [handsFree]);

  // Auto-scroll to latest message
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

  const handleNewChat = useCallback(() => {
    if (isStreaming) {
      abortRef.current?.abort();
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setSpeakingMessageId(null);
    }
    setActiveThreadId(null);
    setErrorBanner(null);
    setInput('');
    setAttachedImage(null);
    setAttachedImageName('');
  }, [isStreaming]);

  const handleDeleteThread = useCallback(
    (id: string, e: React.MouseEvent) => {
      e.stopPropagation();
      deleteThread(id);
      setThreads((prev) => {
        const next = prev.filter((t) => t.id !== id);
        if (activeThreadId === id) {
          setActiveThreadId(next[0]?.id ?? null);
        }
        return next;
      });
    },
    [activeThreadId]
  );

  const processImageFile = useCallback((file: File) => {
    if (!file.type.startsWith('image/')) {
      setErrorBanner('Please attach a valid image file (PNG, JPG, WEBP, GIF).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorBanner('Image is larger than 10 MB. Please choose a smaller file.');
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

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files?.[0];
      if (file && file.type.startsWith('image/')) {
        processImageFile(file);
      }
    },
    [processImageFile]
  );

  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            processImageFile(file);
            break;
          }
        }
      }
    },
    [processImageFile]
  );

  const toggleDictation = useCallback(() => {
    if (!speechSupported || typeof window === 'undefined') return;

    if (isListening) {
      recognitionRef.current?.stop();
      isListeningRef.current = false;
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) return;

    try {
      const recognition = new Ctor();
      recognition.continuous = !handsFreeRef.current;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      const baseText = input.trim();
      let capturedText = '';
      let hadError = false;
      suppressAutoSendRef.current = false;

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0]?.transcript || '';
        }
        const combined = baseText ? `${baseText} ${transcript.trim()}` : transcript.trim();
        capturedText = combined.trim();
        setInput(combined);
      };

      recognition.onerror = () => {
        hadError = true;
        isListeningRef.current = false;
        setIsListening(false);
      };

      recognition.onend = () => {
        isListeningRef.current = false;
        setIsListening(false);
        if (suppressAutoSendRef.current) {
          suppressAutoSendRef.current = false;
          return;
        }
        if (!hadError && handsFreeRef.current && capturedText) {
          void sendMessageRef.current?.(capturedText);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
      isListeningRef.current = true;
      setIsListening(true);
    } catch {
      isListeningRef.current = false;
      setIsListening(false);
    }
  }, [speechSupported, isListening, input]);

  const speakMessage = useCallback(
    (msgId: string, content: string) => {
      if (!ttsSupported || typeof window === 'undefined') return;
      const synth = window.speechSynthesis;
      synth.cancel();

      const plain = content
        .replace(/```[\s\S]*?```/g, ' code block omitted ')
        .replace(/[#*_`>[\]()]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (!plain) {
        setSpeakingMessageId(null);
        return;
      }

      const utterance = new SpeechSynthesisUtterance(plain);
      utterance.rate = 1.03;
      utterance.onend = () => setSpeakingMessageId(null);
      utterance.onerror = () => setSpeakingMessageId(null);
      setSpeakingMessageId(msgId);
      synth.speak(utterance);
    },
    [ttsSupported]
  );

  const toggleReadAloud = useCallback(
    (msg: ChatMessage) => {
      if (!ttsSupported || typeof window === 'undefined') return;
      const synth = window.speechSynthesis;

      if (speakingMessageId === msg.id) {
        synth.cancel();
        setSpeakingMessageId(null);
        return;
      }

      speakMessage(msg.id, msg.content);
    },
    [ttsSupported, speakingMessageId, speakMessage]
  );

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setSpeakingMessageId(null);
    }
  }, []);

  const sendMessage = useCallback(
    async (overridePrompt?: string, forceNewThread?: boolean) => {
      const promptText = (overridePrompt ?? input).trim();
      const imagePayload = overridePrompt ? undefined : attachedImage || undefined;

      if ((!promptText && !imagePayload) || isStreaming) return;

      if (isListeningRef.current) {
        suppressAutoSendRef.current = true;
        recognitionRef.current?.stop();
        isListeningRef.current = false;
        setIsListening(false);
      }

      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        setSpeakingMessageId(null);
      }

      setErrorBanner(null);
      setInput('');
      setAttachedImage(null);
      setAttachedImageName('');

      const now = Date.now();
      const userMsg: ChatMessage = {
        id: uid('msg'),
        role: 'user',
        content: promptText || 'Analyze this attached image in detail.',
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
              id: uid('thr'),
              title: (promptText || 'Image Analysis').slice(0, 56),
              tool: 'conversation',
              messages: [],
              updatedAt: now,
            };

      const priorMessages = baseThread.messages;
      const workingThread: ChatThread = {
        ...baseThread,
        title:
          baseThread.messages.length === 0
            ? (promptText || 'Image Analysis').slice(0, 56)
            : baseThread.title,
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
            systemPrompt: systemPrompt.trim() || undefined,
            provider: selectedModel.provider,
            model: selectedModel.model,
            temperature,
            stream: true,
            mode: 'conversation',
          }),
        });

        if (!res.ok) {
          let errText = `Request failed (${res.status})`;
          try {
            const errJson = (await res.json()) as { error?: string };
            if (errJson.error) errText = errJson.error;
          } catch {
            // keep default status text
          }
          throw new Error(errText);
        }

        const contentType = res.headers.get('content-type') || '';

        if (contentType.includes('application/json') || !res.body) {
          const data = (await res.json()) as {
            content?: string;
            text?: string;
            delta?: string;
            error?: string;
            provider?: string;
            model?: string;
            latencyMs?: number;
          };
          if (data.error) throw new Error(data.error);
          accumulated = data.content || data.text || data.delta || '';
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

                if (parsed.error) {
                  throw new Error(parsed.error);
                }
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
          content: accumulated || '_No response received from provider._',
          provider: finalProvider,
          model: finalModel,
          latencyMs: finalLatencyMs,
        };

        const finalizedThread: ChatThread = {
          ...workingThread,
          messages: [...priorMessages, userMsg, finalAssistantMsg],
          updatedAt: Date.now(),
        };
        persistThread(finalizedThread);

        if (handsFreeRef.current && ttsSupported && accumulated.trim()) {
          speakMessage(finalAssistantMsg.id, finalAssistantMsg.content);
        }

        recordUsageEvent({
          tool: 'conversation',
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
          const stoppedLatency = Math.round(performance.now() - startedAt);
          const partialMsg: ChatMessage = {
            ...assistantPlaceholder,
            content: accumulated ? `${accumulated}\n\n_(Generation stopped)_` : '_(Generation stopped)_',
            provider: finalProvider,
            model: finalModel,
            latencyMs: stoppedLatency,
          };
          persistThread({
            ...workingThread,
            messages: [...priorMessages, userMsg, partialMsg],
            updatedAt: Date.now(),
          });
        } else {
          const message = err instanceof Error ? err.message : 'Unable to reach /api/v2/chat';
          setErrorBanner(message);
          const errMsg: ChatMessage = {
            ...assistantPlaceholder,
            content: `**Provider Error:** ${message}`,
            provider: finalProvider,
            model: finalModel,
            latencyMs: Math.round(performance.now() - startedAt),
          };
          persistThread({
            ...workingThread,
            messages: [...priorMessages, userMsg, errMsg],
            updatedAt: Date.now(),
          });
        }
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [
      input,
      attachedImage,
      isStreaming,
      selectedModel,
      activeThread,
      systemPrompt,
      temperature,
      persistThread,
      ttsSupported,
      speakMessage,
    ]
  );

  useEffect(() => {
    sendMessageRef.current = sendMessage;
  }, [sendMessage]);

  // Handle ?q= URL parameter without useSearchParams()
  useEffect(() => {
    if (initialQueryHandledRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const q = params.get('q')?.trim();
    if (q) {
      initialQueryHandledRef.current = true;
      window.history.replaceState({}, '', window.location.pathname);
      void sendMessage(q, true);
    }
  }, [sendMessage]);

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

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
      onDrop={handleDrop}
    >
      {/* Drag-and-drop Vision Overlay */}
      {isDragging && (
        <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-violet-600/15 backdrop-blur-xs">
          <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-violet-500 bg-card/95 px-10 py-8 shadow-2xl">
            <ImagePlus className="h-10 w-10 text-violet-500" />
            <p className="text-base font-semibold">Drop image for Multimodal Vision</p>
            <p className="text-xs text-muted-foreground">PNG, JPG, WEBP up to 10 MB</p>
          </div>
        </div>
      )}

      {/* Collapsible Threads Sidebar */}
      <aside
        className={cn(
          'flex shrink-0 flex-col border-r border-border bg-card/50 transition-all duration-200',
          sidebarOpen ? 'w-72' : 'w-0 overflow-hidden border-r-0'
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-border p-3">
          <Button
            onClick={handleNewChat}
            size="sm"
            className="flex-1 justify-start gap-2 bg-violet-600 text-white hover:bg-violet-500 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Chat
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setSidebarOpen(false)}
            title="Collapse sidebar"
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
              placeholder="Search threads..."
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-1 scrollablerow">
          {filteredThreads.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-muted-foreground">
              {threads.length === 0 ? 'No saved conversations yet.' : 'No matching threads.'}
            </div>
          ) : (
            filteredThreads.map((thread) => {
              const isActive = thread.id === activeThreadId;
              return (
                <div
                  key={thread.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveThreadId(thread.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setActiveThreadId(thread.id);
                  }}
                  className={cn(
                    'group flex items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition cursor-pointer',
                    isActive
                      ? 'bg-violet-500/15 text-foreground ring-1 ring-violet-500/30'
                      : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-foreground">{thread.title}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {thread.messages.length} msgs · {formatRelativeTime(thread.updatedAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteThread(thread.id, e)}
                    title="Delete thread"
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

      {/* Main Conversation Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Studio Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card/40 px-4 py-2.5 backdrop-blur-sm">
          <div className="flex items-center gap-2.5">
            {!sidebarOpen && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSidebarOpen(true)}
                title="Open threads sidebar"
                className="h-8 w-8 cursor-pointer"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </Button>
            )}
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/15 text-violet-500">
              <MessageSquare className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-semibold leading-tight">Conversation Studio 2.0</h1>
              <p className="text-[11px] text-muted-foreground">
                Real-time SSE streaming · Multimodal Vision · Voice Mode
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-500/10 px-2.5 py-1 text-[11px] font-medium text-violet-600 dark:text-violet-300">
              <Zap className="h-3 w-3" />
              {selectedModel.label}
              <span className="rounded bg-violet-500/20 px-1 py-0.2 text-[10px]">
                {selectedModel.badge}
              </span>
            </span>

            <Button
              variant={showSettings ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setShowSettings((prev) => !prev)}
              className="h-8 gap-1.5 text-xs cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Tune
            </Button>
          </div>
        </header>

        {/* Optional System Prompt & Temperature Drawer */}
        {showSettings && (
          <div className="border-b border-border bg-muted/40 px-4 py-3">
            <div className="mx-auto grid max-w-4xl grid-cols-1 gap-3 md:grid-cols-12">
              <div className="md:col-span-9">
                <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                  Custom System Instructions (Optional)
                </label>
                <Input
                  value={systemPrompt}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                  placeholder="e.g., Answer like a Staff ML Engineer using concise bullet points..."
                  className="h-8 text-xs"
                />
              </div>
              <div className="md:col-span-3">
                <label className="mb-1 flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                  <span>Temperature</span>
                  <span className="font-mono text-foreground">{temperature.toFixed(1)}</span>
                </label>
                <input
                  type="range"
                  min={0}
                  max={1.4}
                  step={0.1}
                  value={temperature}
                  onChange={(e) => setTemperature(parseFloat(e.target.value))}
                  className="mt-1.5 w-full accent-violet-500 cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}

        {/* Error Banner */}
        {errorBanner && (
          <div className="mx-4 mt-3 flex items-center justify-between rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2 text-xs text-destructive">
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

        {/* Messages Viewport */}
        <div className="flex-1 overflow-y-auto px-4 py-6 scrollablerow">
          <div className="mx-auto flex max-w-4xl flex-col gap-5">
            {messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-lg shadow-violet-500/25">
                  <Sparkles className="h-7 w-7" />
                </div>
                <h2 className="text-2xl font-bold tracking-tight">
                  What are we thinking through today?
                </h2>
                <p className="mt-1.5 max-w-lg text-sm text-muted-foreground">
                  Stream tokens live across Gemini, OpenAI, or local Ollama. Drop an image for
                  multimodal vision or dictate with your microphone.
                </p>

                <div className="mt-8 grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
                  {QUICK_PROMPTS.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => void sendMessage(item.prompt)}
                      className="group rounded-xl border border-border bg-card p-4 text-left transition hover:border-violet-500/50 hover:bg-violet-500/5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold group-hover:text-violet-500 transition">
                          {item.title}
                        </span>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                          {item.tag}
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground">
                        {item.prompt}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const isLastAssistant = !isUser && idx === messages.length - 1;
                const showCursor = isStreaming && isLastAssistant;

                return (
                  <div
                    key={msg.id}
                    className={cn(
                      'flex gap-3.5',
                      isUser ? 'flex-row-reverse' : 'flex-row'
                    )}
                  >
                    <div
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border shadow-xs',
                        isUser
                          ? 'border-violet-500/30 bg-violet-600 text-white'
                          : 'border-border bg-card text-violet-500'
                      )}
                    >
                      {isUser ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                    </div>

                    <div
                      className={cn(
                        'min-w-0 max-w-[85%] rounded-2xl px-4 py-3 text-sm shadow-xs',
                        isUser
                          ? 'bg-violet-600 text-white'
                          : 'border border-border bg-card text-card-foreground'
                      )}
                    >
                      {msg.imageDataUrl && (
                        <div className="mb-2.5 overflow-hidden rounded-xl border border-white/15">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={msg.imageDataUrl}
                            alt="Attached vision input"
                            className="max-h-64 w-auto object-contain"
                          />
                        </div>
                      )}

                      {isUser ? (
                        <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                      ) : (
                        <div className="space-y-2 leading-7 [&_h1]:text-lg [&_h1]:font-bold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:text-sm [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:border-l-2 [&_blockquote]:border-violet-500 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-border [&_th]:bg-muted [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_td]:border [&_td]:border-border [&_td]:px-2.5 [&_td]:py-1.5 [&_a]:text-violet-500 [&_a]:underline">
                          <ReactMarkdown
                            rehypePlugins={[rehypeHighlight]}
                            components={{
                              pre: ({ children }) => <CodeBlockPre>{children}</CodeBlockPre>,
                              code: ({ className, children, ...props }) => {
                                const isBlock = Boolean(className && className.includes('language-'));
                                if (isBlock) {
                                  return (
                                    <code className={className} {...props}>
                                      {children}
                                    </code>
                                  );
                                }
                                return (
                                  <code
                                    className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[12.5px] text-violet-600 dark:text-violet-300"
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
                            <span className="inline-block h-4 w-2 animate-pulse rounded-xs bg-violet-500 align-middle" />
                          )}
                        </div>
                      )}

                      {/* Footer Metadata & Actions */}
                      {!isUser && !showCursor && msg.content && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2 text-[11px] text-muted-foreground">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {msg.provider && (
                              <span className="rounded-full bg-muted px-2 py-0.5 font-mono uppercase text-[10px]">
                                {msg.provider}
                              </span>
                            )}
                            {msg.model && (
                              <span className="rounded-full bg-violet-500/10 px-2 py-0.5 font-mono text-[10px] text-violet-600 dark:text-violet-300">
                                {msg.model}
                              </span>
                            )}
                            {typeof msg.latencyMs === 'number' && msg.latencyMs > 0 && (
                              <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                                {(msg.latencyMs / 1000).toFixed(2)}s
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(msg)}
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1 transition hover:bg-muted hover:text-foreground cursor-pointer"
                            >
                              {copiedId === msg.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              {copiedId === msg.id ? 'Copied' : 'Copy'}
                            </button>

                            {ttsSupported && (
                              <button
                                type="button"
                                onClick={() => toggleReadAloud(msg)}
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-md px-2 py-1 transition hover:bg-muted hover:text-foreground cursor-pointer',
                                  speakingMessageId === msg.id && 'bg-violet-500/15 text-violet-500'
                                )}
                              >
                                {speakingMessageId === msg.id ? (
                                  <VolumeX className="h-3.5 w-3.5" />
                                ) : (
                                  <Volume2 className="h-3.5 w-3.5" />
                                )}
                                {speakingMessageId === msg.id ? 'Stop' : 'Read'}
                              </button>
                            )}
                          </div>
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

        {/* Pinned Multimodal + Voice Composer */}
        <div className="border-t border-border bg-card/60 px-4 py-3 backdrop-blur-sm">
          <div className="mx-auto max-w-4xl">
            {attachedImage && (
              <div className="mb-2.5 flex items-center gap-3 rounded-xl border border-border bg-muted/60 p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={attachedImage}
                  alt="Preview"
                  className="h-12 w-12 rounded-lg object-cover border border-border"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium">{attachedImageName || 'Attached image'}</p>
                  <p className="text-[11px] text-muted-foreground">
                    Ready for multimodal vision analysis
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

            <div className="flex items-end gap-2 rounded-2xl border border-border bg-background p-2 shadow-xs focus-within:border-violet-500/60 focus-within:ring-2 focus-within:ring-violet-500/15">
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
                title="Attach image for Vision"
                disabled={isStreaming}
                onClick={() => fileInputRef.current?.click()}
                className="h-9 w-9 shrink-0 rounded-xl text-muted-foreground hover:text-violet-500 cursor-pointer"
              >
                <ImagePlus className="h-4 w-4" />
              </Button>

              {speechSupported && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  title={isListening ? 'Stop dictation' : 'Voice dictation'}
                  disabled={isStreaming}
                  onClick={toggleDictation}
                  className={cn(
                    'h-9 w-9 shrink-0 rounded-xl cursor-pointer',
                    isListening
                      ? 'bg-rose-500/15 text-rose-500 animate-pulse'
                      : 'text-muted-foreground hover:text-violet-500'
                  )}
                >
                  {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </Button>
              )}

              {(speechSupported || ttsSupported) && (
                <button
                  type="button"
                  title={
                    handsFree
                      ? 'Hands-Free Voice Mode ON (auto-send voice & auto-read replies)'
                      : 'Enable Hands-Free Voice Mode (auto-send voice & auto-read replies)'
                  }
                  onClick={() => {
                    setHandsFree((prev) => {
                      const next = !prev;
                      handsFreeRef.current = next;
                      if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                        window.speechSynthesis.cancel();
                        setSpeakingMessageId(null);
                      }
                      return next;
                    });
                  }}
                  className={cn(
                    'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition cursor-pointer',
                    handsFree
                      ? 'border-violet-500/50 bg-violet-500/15 text-violet-600 dark:text-violet-300 shadow-xs'
                      : 'border-border bg-muted/40 text-muted-foreground hover:border-violet-500/40 hover:text-foreground'
                  )}
                >
                  <Headphones className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Hands-Free</span>
                </button>
              )}

              <textarea
                rows={1}
                value={input}
                onPaste={handlePaste}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder={
                  isListening
                    ? 'Listening... speak your prompt'
                    : 'Ask anything, paste or drop an image... (Enter to send, Shift+Enter for newline)'
                }
                disabled={isStreaming}
                className="max-h-40 min-h-[38px] flex-1 resize-none bg-transparent px-1.5 py-2 text-sm outline-none placeholder:text-muted-foreground"
              />

              {isStreaming ? (
                <Button
                  type="button"
                  onClick={handleStop}
                  size="sm"
                  variant="destructive"
                  className="h-9 gap-1.5 rounded-xl px-3.5 cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  Stop
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={() => void sendMessage()}
                  disabled={!input.trim() && !attachedImage}
                  size="sm"
                  className="h-9 gap-1.5 rounded-xl bg-violet-600 px-3.5 text-white hover:bg-violet-500 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  Send
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

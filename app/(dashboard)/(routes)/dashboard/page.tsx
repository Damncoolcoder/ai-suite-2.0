'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useUser } from '@clerk/nextjs';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BrainCircuit,
  Clock,
  Code2,
  Cpu,
  FileSearch,
  FolderKanban,
  ImageIcon,
  MailPlus,
  MessageSquare,
  Music,
  Podcast,
  Send,
  Sparkles,
  Swords,
  Trophy,
  Video,
  Workflow,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAIWorkspace } from '@/components/theme-provider';
import {
  loadDocs,
  loadPromptTemplates,
  loadQuizRecords,
  loadThreads,
  loadUsageEvents,
} from '@/lib/storage';
import type {
  ChatThread,
  DocItem,
  PromptTemplate,
  QuizRecord,
  UsageEvent,
} from '@/lib/types';

type QuickLaunchTarget = 'conversation' | 'code' | 'agent';

interface ToolCardDef {
  label: string;
  description: string;
  href: string;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  bgColor: string;
  borderGlow: string;
}

const SUITE_TOOLS: ToolCardDef[] = [
  {
    label: 'Conversation 2.0',
    description:
      'SSE streaming multimodal chat with image vision, voice dictation, and saved threads.',
    href: '/conversation',
    badge: 'STREAMING',
    icon: MessageSquare,
    color: 'text-violet-500',
    bgColor: 'bg-violet-500/12',
    borderGlow: 'hover:border-violet-500/40',
  },
  {
    label: 'Code Studio',
    description:
      'Generate clean code and run interactive HTML/CSS/JS apps in a live sandbox preview.',
    href: '/code',
    badge: 'SANDBOX',
    icon: Code2,
    color: 'text-emerald-500',
    bgColor: 'bg-emerald-500/12',
    borderGlow: 'hover:border-emerald-500/40',
  },
  {
    label: 'Doc RAG',
    description:
      'Upload PDFs, markdown, or notes and ask grounded questions with inline citations.',
    href: '/docs',
    badge: 'RAG',
    icon: FileSearch,
    color: 'text-cyan-500',
    bgColor: 'bg-cyan-500/12',
    borderGlow: 'hover:border-cyan-500/40',
  },
  {
    label: 'Agent Workflows',
    description:
      'Execute multi-step autonomous pipelines from a single goal to finished deliverables.',
    href: '/agent',
    badge: 'AGENT',
    icon: Workflow,
    color: 'text-amber-500',
    bgColor: 'bg-amber-500/12',
    borderGlow: 'hover:border-amber-500/40',
  },
  {
    label: 'Model Arena',
    description:
      'Compare two models side-by-side on latency and quality, then record Elo votes.',
    href: '/arena',
    badge: 'ARENA',
    icon: Swords,
    color: 'text-rose-500',
    bgColor: 'bg-rose-500/12',
    borderGlow: 'hover:border-rose-500/40',
  },
  {
    label: 'Smart Quiz 2.0',
    description:
      'Adaptive topic quizzes with detailed answer explanations and accuracy telemetry.',
    href: '/quiz',
    badge: 'ADAPTIVE',
    icon: BrainCircuit,
    color: 'text-blue-500',
    bgColor: 'bg-blue-500/12',
    borderGlow: 'hover:border-blue-500/40',
  },
  {
    label: 'Podcast 2.0',
    description:
      'Distill episodes into executive briefs, timestamped chapters, quotes & action items.',
    href: '/podcast',
    badge: 'BRIEF',
    icon: Podcast,
    color: 'text-orange-500',
    bgColor: 'bg-orange-500/12',
    borderGlow: 'hover:border-orange-500/40',
  },
  {
    label: 'Email Composer',
    description:
      'Craft polished outreach, academic, and executive emails with tone controls.',
    href: '/email',
    badge: 'PRO',
    icon: MailPlus,
    color: 'text-red-400',
    bgColor: 'bg-red-500/12',
    borderGlow: 'hover:border-red-400/40',
  },
  {
    label: 'Image Studio 2.0',
    description:
      'AI Prompt Enhancer + Multi-Engine Gallery to craft, compare, and download high-impact visuals.',
    href: '/image',
    badge: 'BETA',
    icon: ImageIcon,
    color: 'text-pink-500',
    bgColor: 'bg-pink-500/12',
    borderGlow: 'hover:border-pink-500/40',
  },
  {
    label: 'Music Studio 2.0',
    description:
      'AI 4-Track Synth studio with multi-layer patterns, live playback, and 1-click WAV export.',
    href: '/music',
    badge: 'BETA',
    icon: Music,
    color: 'text-teal-500',
    bgColor: 'bg-teal-500/12',
    borderGlow: 'hover:border-teal-500/40',
  },
  {
    label: 'Video Studio 2.0',
    description:
      'AI Storyboard Director with live 30 FPS motion canvas, voiceover narration, and WebM export.',
    href: '/video',
    badge: 'BETA',
    icon: Video,
    color: 'text-orange-400',
    bgColor: 'bg-orange-500/12',
    borderGlow: 'hover:border-orange-400/40',
  },
  {
    label: 'Telemetry & Prompts',
    description:
      'Inspect usage analytics, latency trends, Arena stats, and custom prompt templates.',
    href: '/analytics',
    badge: 'INSIGHTS',
    icon: BarChart3,
    color: 'text-indigo-500',
    bgColor: 'bg-indigo-500/12',
    borderGlow: 'hover:border-indigo-500/40',
  },
];

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

function getTemplateRoute(category: PromptTemplate['category']): string {
  switch (category) {
    case 'code':
      return '/code';
    case 'docs':
      return '/docs';
    case 'email':
      return '/email';
    case 'agent':
      return '/agent';
    default:
      return '/conversation';
  }
}

export default function DashboardPage() {
  const router = useRouter();
  const { user } = useUser();
  const { providerStatus, selectedModel, setCommandOpen } = useAIWorkspace();

  const [quickPrompt, setQuickPrompt] = useState('');
  const [launchTarget, setLaunchTarget] =
    useState<QuickLaunchTarget>('conversation');

  const [usageEvents, setUsageEvents] = useState<UsageEvent[]>([]);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [quizRecords, setQuizRecords] = useState<QuizRecord[]>([]);
  const [templates, setTemplates] = useState<PromptTemplate[]>([]);

  useEffect(() => {
    setUsageEvents(loadUsageEvents());
    setThreads(loadThreads());
    setDocs(loadDocs());
    setQuizRecords(loadQuizRecords());
    setTemplates(loadPromptTemplates());
  }, []);

  const handleQuickLaunch = (
    e?: React.FormEvent,
    overrideTarget?: QuickLaunchTarget
  ) => {
    if (e) e.preventDefault();
    const trimmed = quickPrompt.trim();
    const target = overrideTarget || launchTarget;
    const base =
      target === 'code'
        ? '/code'
        : target === 'agent'
        ? '/agent'
        : '/conversation';
    if (!trimmed) {
      router.push(base);
      return;
    }
    router.push(`${base}?q=${encodeURIComponent(trimmed)}`);
  };

  // Telemetry KPI calculations
  const activeProviderLabel =
    providerStatus?.activeDefault || selectedModel.label;

  const onlineProvidersCount = providerStatus
    ? [
        providerStatus.gemini.configured,
        providerStatus.openai.configured,
        providerStatus.ollama.reachable,
        providerStatus.spring.reachable,
      ].filter(Boolean).length
    : null;

  const totalGenerations = usageEvents.length;
  const avgLatencyMs =
    usageEvents.length > 0
      ? Math.round(
          usageEvents.reduce((sum, ev) => sum + (ev.latencyMs || 0), 0) /
            usageEvents.length
        )
      : null;

  const avgQuizAccuracy =
    quizRecords.length > 0
      ? Math.round(
          quizRecords.reduce((sum, q) => sum + q.accuracy, 0) /
            quizRecords.length
        )
      : null;

  const firstName = user?.firstName ? `, ${user.firstName}` : '';

  return (
    <div className="space-y-8 pb-8">
      {/* Hero Header + Quick Launch Prompt Bar */}
      <section className="relative overflow-hidden rounded-3xl border border-border/80 bg-gradient-to-br from-indigo-500/10 via-purple-500/[0.06] to-background p-6 sm:p-8 shadow-sm">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 h-64 w-64 rounded-full bg-indigo-500/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-fuchsia-500/10 blur-3xl"
        />

        <div className="relative z-10 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                <Sparkles className="h-3.5 w-3.5" />
                <span>AI Suite 2.0 Command Center</span>
              </div>
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-foreground">
                Welcome back{firstName}
              </h1>
              <p className="text-sm sm:text-base text-muted-foreground max-w-2xl">
                Launch a streaming conversation, interactive code sandbox, or
                autonomous multi-step agent straight from one bar.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="self-start sm:self-center inline-flex items-center gap-2 rounded-xl border border-border bg-background/80 hover:bg-accent px-3.5 py-2 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              <span>Quick Actions</span>
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px]">
                ⌘K
              </kbd>
            </button>
          </div>

          {/* Quick Launch Prompt Bar */}
          <form onSubmit={handleQuickLaunch} className="space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-2xl border border-border bg-background/95 p-2 shadow-sm focus-within:border-indigo-500/60 focus-within:ring-2 focus-within:ring-indigo-500/20 transition-all">
              <div className="flex items-center gap-2.5 flex-1 px-2.5">
                <Sparkles className="h-4 w-4 text-indigo-500 shrink-0" />
                <input
                  type="text"
                  value={quickPrompt}
                  onChange={(e) => setQuickPrompt(e.target.value)}
                  placeholder="Ask anything, describe an app to build, or enter a goal for an Agent workflow..."
                  className="w-full bg-transparent py-2 text-sm sm:text-base text-foreground placeholder:text-muted-foreground outline-none"
                />
              </div>

              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/20 hover:opacity-95 transition-opacity cursor-pointer shrink-0"
              >
                <Send className="h-4 w-4" />
                <span>
                  Launch{' '}
                  {launchTarget === 'code'
                    ? 'Code'
                    : launchTarget === 'agent'
                    ? 'Agent'
                    : 'Chat'}
                </span>
              </button>
            </div>

            {/* Destination Mode Selector Pills */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-muted-foreground font-medium mr-1">
                Route prompt to:
              </span>
              {(
                [
                  {
                    id: 'conversation',
                    label: 'Conversation 2.0',
                    icon: MessageSquare,
                    color: 'text-violet-500',
                  },
                  {
                    id: 'code',
                    label: 'Code Studio',
                    icon: Code2,
                    color: 'text-emerald-500',
                  },
                  {
                    id: 'agent',
                    label: 'Agent Workflow',
                    icon: Workflow,
                    color: 'text-amber-500',
                  },
                ] as const
              ).map((mode) => {
                const Icon = mode.icon;
                const active = launchTarget === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      setLaunchTarget(mode.id);
                      if (quickPrompt.trim()) {
                        handleQuickLaunch(undefined, mode.id);
                      }
                    }}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium transition-all cursor-pointer',
                      active
                        ? 'border-indigo-500/50 bg-indigo-500/15 text-foreground'
                        : 'border-border/80 bg-background/60 text-muted-foreground hover:bg-accent hover:text-foreground'
                    )}
                  >
                    <Icon className={cn('h-3.5 w-3.5', mode.color)} />
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>
          </form>
        </div>
      </section>

      {/* Live System Telemetry Strip (4 KPI Cards) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Active AI Provider
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/12">
              <Cpu className="h-4 w-4 text-indigo-500" />
            </div>
          </div>
          <div className="text-xl font-bold capitalize text-foreground truncate">
            {activeProviderLabel}
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)]" />
            <span>
              {onlineProvidersCount !== null
                ? `${onlineProvidersCount}/4 backends ready`
                : `Model: ${selectedModel.badge}`}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Total Generations
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/12">
              <Activity className="h-4 w-4 text-emerald-500" />
            </div>
          </div>
          <div className="text-2xl font-bold text-foreground">
            {totalGenerations.toLocaleString()}
          </div>
          <div className="text-xs text-muted-foreground">
            {avgLatencyMs !== null
              ? `Avg latency: ${avgLatencyMs} ms`
              : 'Ready for your first 2.0 run'}
          </div>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Saved Threads &amp; Docs
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/12">
              <FolderKanban className="h-4 w-4 text-cyan-500" />
            </div>
          </div>
          <div className="text-2xl font-bold text-foreground">
            {threads.length + docs.length}
          </div>
          <div className="text-xs text-muted-foreground">
            {threads.length} chat threads • {docs.length} RAG docs
          </div>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Avg Quiz Accuracy
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/12">
              <Trophy className="h-4 w-4 text-amber-500" />
            </div>
          </div>
          <div className="text-2xl font-bold text-foreground">
            {avgQuizAccuracy !== null ? `${avgQuizAccuracy}%` : '—'}
          </div>
          <div className="text-xs text-muted-foreground">
            {quizRecords.length > 0
              ? `Across ${quizRecords.length} completed ${
                  quizRecords.length === 1 ? 'quiz' : 'quizzes'
                }`
              : 'Take a Smart Quiz 2.0 to track mastery'}
          </div>
        </div>
      </section>

      {/* All AI Suite 2.0 Tools Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-foreground">
              AI Suite 2.0 Studios
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground">
              All {SUITE_TOOLS.length} specialized tools powered by your selected model ({selectedModel.label})
            </p>
          </div>
          <Link
            href="/analytics"
            className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-indigo-500 hover:text-indigo-400 transition-colors"
          >
            <span>View Full Telemetry</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {SUITE_TOOLS.map((tool, index) => {
            const Icon = tool.icon;
            return (
              <motion.div
                key={tool.href}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: index * 0.025 }}
                whileHover={{ y: -4 }}
              >
                <Link
                  href={tool.href}
                  className={cn(
                    'group flex h-full flex-col justify-between rounded-2xl border border-border/80 bg-card p-5 shadow-xs transition-all hover:shadow-lg hover:shadow-indigo-500/5',
                    tool.borderGlow
                  )}
                >
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={cn(
                          'flex h-10 w-10 items-center justify-center rounded-xl transition-transform group-hover:scale-105',
                          tool.bgColor
                        )}
                      >
                        <Icon className={cn('h-5 w-5', tool.color)} />
                      </div>
                      <span
                        className={cn(
                          'rounded-md border px-2 py-0.5 text-[10px] font-bold tracking-wider',
                          tool.badge === 'BETA'
                            ? 'border-purple-500/30 bg-gradient-to-r from-indigo-500/15 via-purple-500/15 to-pink-500/15 text-indigo-600 dark:text-pink-300'
                            : 'border-border/80 bg-muted/60 text-muted-foreground'
                        )}
                      >
                        {tool.badge}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="text-base font-semibold text-foreground group-hover:text-indigo-500 transition-colors">
                        {tool.label}
                      </h3>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {tool.description}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-border/50 flex items-center justify-between text-xs font-medium text-muted-foreground group-hover:text-foreground transition-colors">
                    <span>Open studio</span>
                    <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Bottom Row: Recent Threads & Quick Templates */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Threads */}
        <div className="rounded-2xl border border-border/80 bg-card p-5 sm:p-6 shadow-xs flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-violet-500" />
              <h2 className="text-base font-bold text-foreground">
                Recent Threads
              </h2>
            </div>
            <Link
              href="/conversation"
              className="text-xs font-semibold text-indigo-500 hover:text-indigo-400 transition-colors"
            >
              New Thread →
            </Link>
          </div>

          {threads.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center rounded-xl border border-dashed border-border/80 bg-muted/20 py-10 px-4 text-center">
              <MessageSquare className="h-8 w-8 text-muted-foreground/50 mb-2" />
              <p className="text-sm font-medium text-foreground">
                No saved threads yet
              </p>
              <p className="text-xs text-muted-foreground mt-1 max-w-xs">
                Start a Conversation 2.0 or Code Studio session and your threads
                will appear here automatically.
              </p>
              <Link
                href="/conversation"
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-500/15 px-3.5 py-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/25 transition-colors"
              >
                Start chatting <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {threads.slice(0, 4).map((thread) => {
                const isCode = thread.tool === 'code';
                const href = isCode ? '/code' : '/conversation';
                return (
                  <Link
                    key={thread.id}
                    href={href}
                    className="group flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/50 hover:bg-accent/60 hover:border-indigo-500/30 p-3 transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={cn(
                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                          isCode ? 'bg-emerald-500/12' : 'bg-violet-500/12'
                        )}
                      >
                        {isCode ? (
                          <Code2 className="h-4 w-4 text-emerald-500" />
                        ) : (
                          <MessageSquare className="h-4 w-4 text-violet-500" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground group-hover:text-indigo-500 transition-colors">
                          {thread.title || 'Untitled Thread'}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {thread.messages.length}{' '}
                          {thread.messages.length === 1 ? 'message' : 'messages'}{' '}
                          • {formatRelativeTime(thread.updatedAt)}
                        </p>
                      </div>
                    </div>
                    <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground shrink-0">
                      {thread.tool}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Quick Prompt Templates */}
        <div className="rounded-2xl border border-border/80 bg-card p-5 sm:p-6 shadow-xs flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-fuchsia-500" />
              <h2 className="text-base font-bold text-foreground">
                Quick Prompt Templates
              </h2>
            </div>
            <Link
              href="/analytics"
              className="text-xs font-semibold text-indigo-500 hover:text-indigo-400 transition-colors"
            >
              Manage Library →
            </Link>
          </div>

          <div className="space-y-2.5">
            {templates.slice(0, 4).map((tpl) => {
              const target = `${getTemplateRoute(tpl.category)}?q=${encodeURIComponent(
                tpl.prompt
              )}`;
              return (
                <Link
                  key={tpl.id}
                  href={target}
                  className="group flex items-start justify-between gap-3 rounded-xl border border-border/60 bg-background/50 hover:bg-accent/60 hover:border-indigo-500/30 p-3 transition-all"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-medium text-foreground group-hover:text-indigo-500 transition-colors">
                        {tpl.title}
                      </p>
                      <span className="rounded-md bg-indigo-500/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300 shrink-0">
                        {tpl.category}
                      </span>
                    </div>
                    <p className="line-clamp-1 text-xs text-muted-foreground">
                      {tpl.description}
                    </p>
                  </div>
                  <ArrowUpRight className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground group-hover:text-indigo-500 transition-colors" />
                </Link>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}

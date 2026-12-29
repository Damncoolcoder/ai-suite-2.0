'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  BrainCircuit,
  Check,
  Code2,
  Cpu,
  FileSearch,
  ImageIcon,
  LayoutDashboard,
  MailPlus,
  MessageSquare,
  Moon,
  Music,
  Podcast,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Swords,
  Video,
  Workflow,
  CornerDownLeft,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { MODEL_OPTIONS, type PromptTemplate } from '@/lib/types';
import { loadPromptTemplates } from '@/lib/storage';
import { useAIWorkspace } from './theme-provider';

interface PaletteItem {
  id: string;
  group: 'Tools' | 'Models' | 'Prompt Templates' | 'Actions';
  title: string;
  subtitle: string;
  badge?: string;
  active?: boolean;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColor?: string;
  onSelect: () => void;
}

const ROUTE_ENTRIES = [
  {
    href: '/dashboard',
    title: 'Dashboard',
    subtitle: 'AI Suite 2.0 Command Center & telemetry',
    badge: 'HOME',
    icon: LayoutDashboard,
    iconColor: 'text-sky-500',
    keywords: 'home overview command center telemetry kpi',
  },
  {
    href: '/conversation',
    title: 'Conversation 2.0',
    subtitle: 'SSE streaming multimodal chat with vision & voice',
    badge: 'SSE',
    icon: MessageSquare,
    iconColor: 'text-violet-500',
    keywords: 'chat assistant vision voice streaming thread',
  },
  {
    href: '/code',
    title: 'Code Studio',
    subtitle: 'Generate code with live interactive HTML/JS sandbox preview',
    badge: 'SANDBOX',
    icon: Code2,
    iconColor: 'text-emerald-500',
    keywords: 'code programming developer sandbox preview react typescript',
  },
  {
    href: '/docs',
    title: 'Doc RAG',
    subtitle: 'Upload documents & ask questions with inline chunk citations',
    badge: 'RAG',
    icon: FileSearch,
    iconColor: 'text-cyan-500',
    keywords: 'documents pdf txt rag retrieval citations knowledge base',
  },
  {
    href: '/agent',
    title: 'Agent Workflows',
    subtitle: 'Multi-step autonomous AI pipelines from goal to deliverable',
    badge: 'AGENT',
    icon: Workflow,
    iconColor: 'text-amber-500',
    keywords: 'agent workflow automation pipeline multi-step planner',
  },
  {
    href: '/arena',
    title: 'Model Arena',
    subtitle: 'Side-by-side LLM benchmarking & head-to-head voting',
    badge: 'ARENA',
    icon: Swords,
    iconColor: 'text-rose-500',
    keywords: 'compare benchmark battle side by side models latency vote',
  },
  {
    href: '/quiz',
    title: 'Smart Quiz 2.0',
    subtitle: 'Adaptive topic quizzes with explanations & accuracy tracking',
    badge: 'STUDY',
    icon: BrainCircuit,
    iconColor: 'text-blue-500',
    keywords: 'quiz test study flashcards exam mcq learning',
  },
  {
    href: '/podcast',
    title: 'Podcast 2.0',
    subtitle: 'Executive briefs, chapters, quotes & action items from audio/URLs',
    badge: 'BRIEF',
    icon: Podcast,
    iconColor: 'text-orange-500',
    keywords: 'podcast youtube summary transcript chapters takeaways',
  },
  {
    href: '/email',
    title: 'Email Composer',
    subtitle: 'Draft tailored academic, outreach, and executive emails',
    badge: 'WRITE',
    icon: MailPlus,
    iconColor: 'text-red-400',
    keywords: 'email mail outreach draft reply professional',
  },
  {
    href: '/image',
    title: 'Image Studio 2.0',
    subtitle: 'AI Prompt Enhancer + Multi-Engine visual gallery & style studio',
    badge: 'BETA',
    icon: ImageIcon,
    iconColor: 'text-pink-500',
    keywords: 'image photo art picture generate visual prompt enhancer gallery beta',
  },
  {
    href: '/music',
    title: 'Music Studio 2.0',
    subtitle: 'AI 4-Track Synth composer with interactive sequencer & WAV export',
    badge: 'BETA',
    icon: Music,
    iconColor: 'text-teal-500',
    keywords: 'music audio sound song beat generate ai synth 4-track wav export beta',
  },
  {
    href: '/video',
    title: 'Video Studio 2.0',
    subtitle: 'AI Storyboard Director with live 30 FPS motion canvas, voiceover & WebM export',
    badge: 'BETA',
    icon: Video,
    iconColor: 'text-orange-400',
    keywords: 'video storyboard director motion canvas webm export animation reel narration beta',
  },
  {
    href: '/analytics',
    title: 'Telemetry & Prompts',
    subtitle: 'Usage analytics, latency charts & custom prompt template library',
    badge: 'INSIGHTS',
    icon: BarChart3,
    iconColor: 'text-indigo-500',
    keywords: 'analytics telemetry stats metrics usage prompts library',
  },
];

function fuzzyScore(query: string, target: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const t = target.toLowerCase();
  if (t === q) return 100;
  if (t.startsWith(q)) return 80;
  const idx = t.indexOf(q);
  if (idx >= 0) return 60 - Math.min(idx, 20);

  // Ordered subsequence fuzzy match
  let qi = 0;
  let consecutive = 0;
  let score = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      qi++;
      consecutive++;
      score += 2 + consecutive;
    } else {
      consecutive = 0;
    }
  }
  return qi === q.length ? score : 0;
}

export function CommandPalette() {
  const router = useRouter();
  const {
    commandOpen,
    setCommandOpen,
    theme,
    toggleTheme,
    selectedModelId,
    setSelectedModelId,
    refreshProviderStatus,
  } = useAIWorkspace();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [templates, setTemplates] = useState<PromptTemplate[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (commandOpen) {
      setTemplates(loadPromptTemplates());
      setQuery('');
      setActiveIndex(0);
      const timer = setTimeout(() => inputRef.current?.focus(), 20);
      return () => clearTimeout(timer);
    }
  }, [commandOpen]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const closeAndRun = (fn: () => void) => () => {
      setCommandOpen(false);
      fn();
    };

    const routeItems: PaletteItem[] = ROUTE_ENTRIES.map((r) => ({
      id: `route:${r.href}`,
      group: 'Tools',
      title: r.title,
      subtitle: r.subtitle,
      badge: r.badge,
      keywords: `${r.title} ${r.subtitle} ${r.href} ${r.keywords}`,
      icon: r.icon,
      iconColor: r.iconColor,
      onSelect: closeAndRun(() => router.push(r.href)),
    }));

    const modelItems: PaletteItem[] = MODEL_OPTIONS.map((m) => ({
      id: `model:${m.id}`,
      group: 'Models',
      title: `Switch to ${m.label}`,
      subtitle: m.description,
      badge: m.badge,
      active: selectedModelId === m.id,
      keywords: `model switch provider ${m.label} ${m.provider} ${m.model} ${m.badge} ${m.description}`,
      icon: Cpu,
      iconColor: 'text-indigo-500',
      onSelect: closeAndRun(() => setSelectedModelId(m.id)),
    }));

    const templateItems: PaletteItem[] = templates.map((tpl) => {
      const targetRoute =
        tpl.category === 'code'
          ? '/code'
          : tpl.category === 'docs'
          ? '/docs'
          : tpl.category === 'email'
          ? '/email'
          : tpl.category === 'agent'
          ? '/agent'
          : '/conversation';

      return {
        id: `tpl:${tpl.id}`,
        group: 'Prompt Templates',
        title: tpl.title,
        subtitle: tpl.description,
        badge: tpl.category.toUpperCase(),
        keywords: `template prompt ${tpl.title} ${tpl.category} ${tpl.description} ${tpl.prompt}`,
        icon: Sparkles,
        iconColor: 'text-fuchsia-500',
        onSelect: closeAndRun(() =>
          router.push(`${targetRoute}?q=${encodeURIComponent(tpl.prompt)}`)
        ),
      };
    });

    const actionItems: PaletteItem[] = [
      {
        id: 'action:theme',
        group: 'Actions',
        title: theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        subtitle: `Currently using ${theme} appearance`,
        badge: 'THEME',
        keywords: 'theme dark light mode appearance toggle color',
        icon: theme === 'dark' ? Sun : Moon,
        iconColor: theme === 'dark' ? 'text-amber-400' : 'text-indigo-500',
        onSelect: closeAndRun(() => toggleTheme()),
      },
      {
        id: 'action:refresh-status',
        group: 'Actions',
        title: 'Refresh Provider Status',
        subtitle: 'Re-check Gemini, OpenAI, Ollama & Spring Boot availability',
        badge: 'SYSTEM',
        keywords: 'refresh status provider health check ollama gemini openai spring',
        icon: RefreshCw,
        iconColor: 'text-emerald-500',
        onSelect: closeAndRun(() => {
          void refreshProviderStatus();
        }),
      },
    ];

    return [...routeItems, ...modelItems, ...templateItems, ...actionItems];
  }, [
    router,
    selectedModelId,
    setCommandOpen,
    setSelectedModelId,
    templates,
    theme,
    toggleTheme,
    refreshProviderStatus,
  ]);

  const filteredItems = useMemo(() => {
    const q = query.trim();
    if (!q) return allItems;
    return allItems
      .map((item) => ({
        item,
        score: Math.max(
          fuzzyScore(q, item.title) * 1.4,
          fuzzyScore(q, item.keywords)
        ),
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.item);
  }, [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!commandOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setCommandOpen(false);
        return;
      }
      if (filteredItems.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % filteredItems.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          prev === 0 ? filteredItems.length - 1 : prev - 1
        );
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const item = filteredItems[activeIndex];
        if (item) item.onSelect();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandOpen, filteredItems, activeIndex, setCommandOpen]);

  useEffect(() => {
    const activeItem = filteredItems[activeIndex];
    if (activeItem) {
      const el = itemRefs.current[activeItem.id];
      el?.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, filteredItems]);

  const grouped = useMemo(() => {
    const order: PaletteItem['group'][] = [
      'Tools',
      'Models',
      'Prompt Templates',
      'Actions',
    ];
    return order
      .map((group) => ({
        group,
        items: filteredItems.filter((i) => i.group === group),
      }))
      .filter((g) => g.items.length > 0);
  }, [filteredItems]);

  return (
    <AnimatePresence>
      {commandOpen && (
        <motion.div
          key="command-palette-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={() => setCommandOpen(false)}
          className="fixed inset-0 z-[100] flex items-start justify-center bg-slate-950/60 backdrop-blur-sm px-4 pt-[10vh] sm:pt-[14vh]"
          role="dialog"
          aria-modal="true"
          aria-label="AI Suite 2.0 Command Palette"
        >
          <motion.div
            key="command-palette-modal"
            initial={{ opacity: 0, scale: 0.96, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -10 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl shadow-2xl shadow-indigo-500/10"
          >
            {/* Search Input */}
            <div className="flex items-center gap-3 border-b border-slate-200/80 dark:border-white/10 px-4 py-3.5">
              <Search className="h-5 w-5 text-indigo-500 shrink-0" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search AI Suite 2.0 tools, models, prompt templates, or actions..."
                className="w-full bg-transparent text-sm sm:text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none"
              />
              <kbd className="hidden sm:inline-flex items-center rounded-md border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-2 py-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                ESC
              </kbd>
            </div>

            {/* Results List */}
            <div className="max-h-[58vh] overflow-y-auto p-2 space-y-3">
              {grouped.length === 0 ? (
                <div className="py-12 text-center">
                  <Sparkles className="h-8 w-8 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    No matching commands for &ldquo;{query}&rdquo;
                  </p>
                  <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                    Try searching for RAG, Arena, Gemini, Ollama, or Dark Mode.
                  </p>
                </div>
              ) : (
                grouped.map(({ group, items }) => (
                  <div key={group} className="space-y-1">
                    <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {group}
                    </div>
                    {items.map((item) => {
                      const flatIndex = filteredItems.findIndex(
                        (f) => f.id === item.id
                      );
                      const isSelected = flatIndex === activeIndex;
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          ref={(el) => {
                            itemRefs.current[item.id] = el;
                          }}
                          type="button"
                          onMouseEnter={() => setActiveIndex(flatIndex)}
                          onClick={item.onSelect}
                          className={cn(
                            'w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer',
                            isSelected
                              ? 'bg-indigo-500/12 dark:bg-indigo-500/20 text-slate-950 dark:text-white'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-white/5'
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={cn(
                                'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors',
                                isSelected
                                  ? 'border-indigo-500/30 bg-indigo-500/15'
                                  : 'border-slate-200/80 dark:border-white/10 bg-slate-50 dark:bg-white/5'
                              )}
                            >
                              <Icon
                                className={cn(
                                  'h-4 w-4',
                                  item.iconColor || 'text-indigo-500'
                                )}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="truncate text-sm font-medium">
                                  {item.title}
                                </span>
                                {item.active && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                    <Check className="h-3 w-3" /> Active
                                  </span>
                                )}
                              </div>
                              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                                {item.subtitle}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {item.badge && (
                              <span className="rounded-md border border-slate-200/80 dark:border-white/10 bg-slate-100/80 dark:bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-slate-500 dark:text-slate-400">
                                {item.badge}
                              </span>
                            )}
                            {isSelected && (
                              <CornerDownLeft className="h-3.5 w-3.5 text-indigo-500" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] px-4 py-2.5 text-[11px] text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded border border-slate-300/80 dark:border-white/15 px-1 py-0.5 font-mono text-[10px]">
                    ↑↓
                  </kbd>
                  Navigate
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded border border-slate-300/80 dark:border-white/15 px-1 py-0.5 font-mono text-[10px]">
                    ↵
                  </kbd>
                  Run
                </span>
              </div>
              <span className="font-medium bg-gradient-to-r from-indigo-500 to-fuchsia-500 bg-clip-text text-transparent">
                AI Suite 2.0 Command Palette
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default CommandPalette;

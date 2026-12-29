'use client';

import type {
  ArenaVote,
  ChatThread,
  DocItem,
  PodcastBrief,
  PromptTemplate,
  QuizRecord,
  UsageEvent,
  WorkflowRun,
} from './types';

const KEYS = {
  threads: 'aisuite2_threads',
  docs: 'aisuite2_docs',
  quizzes: 'aisuite2_quizzes',
  podcasts: 'aisuite2_podcasts',
  usage: 'aisuite2_usage',
  arena: 'aisuite2_arena',
  workflows: 'aisuite2_workflows',
  templates: 'aisuite2_templates',
  theme: 'aisuite2_theme',
  model: 'aisuite2_model',
} as const;

export const DEFAULT_PROMPT_TEMPLATES: PromptTemplate[] = [
  {
    id: 'tpl-system-design',
    title: 'System Design Architect',
    category: 'conversation',
    description: 'Break down any scalable architecture with trade-offs, bottlenecks, and diagram.',
    prompt: 'Design a production-grade, fault-tolerant architecture for a real-time notification service handling 1M users. Include API contracts, data model, scaling bottlenecks, and ASCII architecture diagram.',
  },
  {
    id: 'tpl-interview-prep',
    title: 'AI / ML Concept Explainer',
    category: 'conversation',
    description: 'Intuitive + mathematical explanation with real engineering examples.',
    prompt: 'Explain Retrieval-Augmented Generation (RAG) vs Fine-Tuning vs Long-Context prompting. Include when to use each, failure modes, and an evaluation rubric.',
  },
  {
    id: 'tpl-live-ui',
    title: 'Interactive HTML/CSS/JS App',
    category: 'code',
    description: 'Builds a single-file interactive web app ready for Live Sandbox Preview.',
    prompt: 'Build a sleek dark-mode Pomodoro Focus Timer with task checklist, animated circular progress ring, and chime sound in a single complete HTML file with inline CSS and JavaScript.',
  },
  {
    id: 'tpl-code-review',
    title: 'Senior Staff Code Audit',
    category: 'code',
    description: 'Deep security, complexity, and edge-case review with refactored code.',
    prompt: 'Write a production-ready TypeScript rate limiter using the token bucket algorithm with unit test examples, Big-O analysis, and edge-case handling.',
  },
  {
    id: 'tpl-doc-audit',
    title: 'Executive Document Brief',
    category: 'docs',
    description: 'Synthesize uploaded docs into decisions, risks, and cited facts.',
    prompt: 'Summarize the core thesis, top 5 quantitative facts, open risks, and recommended next steps with inline citations.',
  },
  {
    id: 'tpl-email-outreach',
    title: 'MS / Research Outreach Email',
    category: 'email',
    description: 'Concise, high-signal academic or engineering outreach email.',
    prompt: 'Write a concise, genuine cold email to a university AI professor expressing interest in their LLM alignment lab, referencing my applied AI projects and asking about MS research assistantship opportunities.',
  },
  {
    id: 'tpl-agent-launch',
    title: 'Product Launch Blueprint',
    category: 'agent',
    description: 'Multi-step agent workflow: spec → starter landing page → launch email.',
    prompt: 'Plan an AI-powered Study Companion web app for university students preparing for technical interviews.',
  },
];

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function readJson<T>(key: string, fallback: T): T {
  if (!isBrowser()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors gracefully
  }
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

// Threads
export function loadThreads(tool?: 'conversation' | 'code'): ChatThread[] {
  const all = readJson<ChatThread[]>(KEYS.threads, []);
  const filtered = tool ? all.filter((t) => t.tool === tool) : all;
  return filtered.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function saveThread(thread: ChatThread): void {
  const all = readJson<ChatThread[]>(KEYS.threads, []);
  const idx = all.findIndex((t) => t.id === thread.id);
  if (idx >= 0) all[idx] = thread;
  else all.unshift(thread);
  writeJson(KEYS.threads, all.slice(0, 60));
}

export function deleteThread(threadId: string): void {
  const all = readJson<ChatThread[]>(KEYS.threads, []);
  writeJson(KEYS.threads, all.filter((t) => t.id !== threadId));
}

// RAG Docs
export function loadDocs(): DocItem[] {
  return readJson<DocItem[]>(KEYS.docs, []).sort((a, b) => b.createdAt - a.createdAt);
}

export function saveDoc(doc: DocItem): void {
  const all = readJson<DocItem[]>(KEYS.docs, []);
  const filtered = all.filter((d) => d.id !== doc.id);
  filtered.unshift(doc);
  writeJson(KEYS.docs, filtered.slice(0, 25));
}

export function deleteDoc(docId: string): void {
  const all = readJson<DocItem[]>(KEYS.docs, []);
  writeJson(KEYS.docs, all.filter((d) => d.id !== docId));
}

// Quizzes
export function loadQuizRecords(): QuizRecord[] {
  return readJson<QuizRecord[]>(KEYS.quizzes, []).sort((a, b) => b.createdAt - a.createdAt);
}

export function saveQuizRecord(rec: QuizRecord): void {
  const all = readJson<QuizRecord[]>(KEYS.quizzes, []);
  all.unshift(rec);
  writeJson(KEYS.quizzes, all.slice(0, 100));
}

// Podcasts
export function loadPodcastBriefs(): PodcastBrief[] {
  return readJson<PodcastBrief[]>(KEYS.podcasts, []).sort((a, b) => b.createdAt - a.createdAt);
}

export function savePodcastBrief(brief: PodcastBrief): void {
  const all = readJson<PodcastBrief[]>(KEYS.podcasts, []);
  all.unshift(brief);
  writeJson(KEYS.podcasts, all.slice(0, 30));
}

export function deletePodcastBrief(id: string): void {
  const all = readJson<PodcastBrief[]>(KEYS.podcasts, []);
  writeJson(KEYS.podcasts, all.filter((p) => p.id !== id));
}

// Usage Telemetry
export function loadUsageEvents(): UsageEvent[] {
  return readJson<UsageEvent[]>(KEYS.usage, []).sort((a, b) => b.createdAt - a.createdAt);
}

export function recordUsageEvent(ev: Omit<UsageEvent, 'id' | 'createdAt'>): void {
  const all = readJson<UsageEvent[]>(KEYS.usage, []);
  all.unshift({ ...ev, id: uid('use'), createdAt: Date.now() });
  writeJson(KEYS.usage, all.slice(0, 250));
}

// Model Arena
export function loadArenaVotes(): ArenaVote[] {
  return readJson<ArenaVote[]>(KEYS.arena, []).sort((a, b) => b.createdAt - a.createdAt);
}

export function saveArenaVote(vote: ArenaVote): void {
  const all = readJson<ArenaVote[]>(KEYS.arena, []);
  all.unshift(vote);
  writeJson(KEYS.arena, all.slice(0, 100));
}

// Workflows
export function loadWorkflowRuns(): WorkflowRun[] {
  return readJson<WorkflowRun[]>(KEYS.workflows, []).sort((a, b) => b.createdAt - a.createdAt);
}

export function saveWorkflowRun(run: WorkflowRun): void {
  const all = readJson<WorkflowRun[]>(KEYS.workflows, []);
  all.unshift(run);
  writeJson(KEYS.workflows, all.slice(0, 30));
}

// Prompt Templates
export function loadPromptTemplates(): PromptTemplate[] {
  const saved = readJson<PromptTemplate[] | null>(KEYS.templates, null);
  return saved && saved.length > 0 ? saved : DEFAULT_PROMPT_TEMPLATES;
}

export function savePromptTemplates(templates: PromptTemplate[]): void {
  writeJson(KEYS.templates, templates);
}

// Theme & Model preferences
export function loadTheme(): 'dark' | 'light' {
  if (!isBrowser()) return 'dark';
  const v = window.localStorage.getItem(KEYS.theme);
  return v === 'light' ? 'light' : 'dark';
}

export function saveTheme(theme: 'dark' | 'light'): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(KEYS.theme, theme);
}

export function loadSelectedModelId(): string {
  if (!isBrowser()) return 'auto';
  return window.localStorage.getItem(KEYS.model) || 'auto';
}

export function saveSelectedModelId(modelId: string): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(KEYS.model, modelId);
}

// Workspace Backup & Restore (excludes BYOK API keys for security)
export interface WorkspaceBackupSnapshot {
  version: '2.0';
  exportedAt: string;
  data: {
    threads: ChatThread[];
    docs: DocItem[];
    quizzes: QuizRecord[];
    podcasts: PodcastBrief[];
    usage: UsageEvent[];
    arena: ArenaVote[];
    workflows: WorkflowRun[];
    templates: PromptTemplate[];
    theme: 'dark' | 'light';
    model: string;
  };
}

export function exportWorkspaceSnapshot(): WorkspaceBackupSnapshot {
  return {
    version: '2.0',
    exportedAt: new Date().toISOString(),
    data: {
      threads: loadThreads(),
      docs: loadDocs(),
      quizzes: loadQuizRecords(),
      podcasts: loadPodcastBriefs(),
      usage: loadUsageEvents(),
      arena: loadArenaVotes(),
      workflows: loadWorkflowRuns(),
      templates: loadPromptTemplates(),
      theme: loadTheme(),
      model: loadSelectedModelId(),
    },
  };
}

export function importWorkspaceSnapshot(rawJson: string): {
  threads: number;
  docs: number;
  quizzes: number;
  templates: number;
} {
  const parsed = JSON.parse(rawJson) as Partial<WorkspaceBackupSnapshot>;
  if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') {
    throw new Error('Invalid AI Suite 2.0 backup file format.');
  }
  const d = parsed.data;
  if (Array.isArray(d.threads)) writeJson(KEYS.threads, d.threads.slice(0, 60));
  if (Array.isArray(d.docs)) writeJson(KEYS.docs, d.docs.slice(0, 25));
  if (Array.isArray(d.quizzes)) writeJson(KEYS.quizzes, d.quizzes.slice(0, 100));
  if (Array.isArray(d.podcasts)) writeJson(KEYS.podcasts, d.podcasts.slice(0, 30));
  if (Array.isArray(d.usage)) writeJson(KEYS.usage, d.usage.slice(0, 250));
  if (Array.isArray(d.arena)) writeJson(KEYS.arena, d.arena.slice(0, 100));
  if (Array.isArray(d.workflows)) writeJson(KEYS.workflows, d.workflows.slice(0, 30));
  if (Array.isArray(d.templates)) writeJson(KEYS.templates, d.templates);
  if (d.theme === 'dark' || d.theme === 'light') saveTheme(d.theme);
  if (typeof d.model === 'string' && d.model.trim()) saveSelectedModelId(d.model.trim());

  return {
    threads: Array.isArray(d.threads) ? d.threads.length : 0,
    docs: Array.isArray(d.docs) ? d.docs.length : 0,
    quizzes: Array.isArray(d.quizzes) ? d.quizzes.length : 0,
    templates: Array.isArray(d.templates) ? d.templates.length : 0,
  };
}

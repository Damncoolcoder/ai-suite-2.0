'use client';

import React, { useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Cpu,
  Download,
  History,
  Layers,
  Loader2,
  Play,
  Rocket,
  Sparkles,
  BookOpen,
  Code2,
  Wand2,
  AlertCircle,
  XCircle,
} from 'lucide-react';

import { useAIWorkspace } from '@/components/theme-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getByokHeaders } from '@/lib/byok';
import {
  loadWorkflowRuns,
  recordUsageEvent,
  saveWorkflowRun,
  uid,
} from '@/lib/storage';
import type { WorkflowRun, WorkflowStepResult } from '@/lib/types';

type PresetId = 'product-launch' | 'youtube-study' | 'code-architect' | 'custom';

interface PresetMeta {
  id: PresetId;
  title: string;
  subtitle: string;
  badge: string;
  accent: string;
  icon: React.ComponentType<{ className?: string }>;
  stepTitles: [string, string, string];
  stepTools: [string, string, string];
  sampleGoal: string;
}

const PRESETS: PresetMeta[] = [
  {
    id: 'product-launch',
    title: 'Product Launch Blueprint',
    subtitle: 'Spec → Starter Prototype → Launch Email',
    badge: 'PRODUCT',
    accent: 'from-violet-500/20 to-fuchsia-500/10 border-violet-500/40',
    icon: Rocket,
    stepTitles: ['Product Spec & Architecture', 'Starter Prototype Code', 'Launch Announcement Email'],
    stepTools: ['Spec Planner', 'Code Generator', 'Email Composer'],
    sampleGoal:
      'Launch an AI-powered Study Companion web app for computer science students preparing for technical interviews.',
  },
  {
    id: 'youtube-study',
    title: 'Lecture / Topic Study Kit',
    subtitle: 'Deep Breakdown → 5-Question Quiz → Study Guide Email',
    badge: 'STUDY',
    accent: 'from-sky-500/20 to-cyan-500/10 border-sky-500/40',
    icon: BookOpen,
    stepTitles: ['Deep Conceptual Breakdown', '5-Question Mastery Quiz', 'Shareable Study Guide Email'],
    stepTools: ['Concept Analyst', 'Quiz Author', 'Study Digest'],
    sampleGoal:
      'Transformer self-attention mechanism, positional encodings, KV-caching, and inference memory bottlenecks in modern LLMs.',
  },
  {
    id: 'code-architect',
    title: 'System Architect Pipeline',
    subtitle: 'Architecture & Trade-offs → Reference Code → Test & Deploy Plan',
    badge: 'ENGINEERING',
    accent: 'from-emerald-500/20 to-teal-500/10 border-emerald-500/40',
    icon: Code2,
    stepTitles: ['Architecture & Trade-offs', 'Reference Implementation', 'Testing & Deployment Plan'],
    stepTools: ['Systems Architect', 'Senior Engineer', 'DevOps Planner'],
    sampleGoal:
      'Design and implement a distributed token-bucket API rate limiter using Redis and TypeScript supporting 50k RPS.',
  },
  {
    id: 'custom',
    title: 'Custom Multi-Step Goal',
    subtitle: 'Plan → Deep Deliverable → Executive Summary',
    badge: 'CUSTOM',
    accent: 'from-amber-500/20 to-orange-500/10 border-amber-500/40',
    icon: Wand2,
    stepTitles: ['Strategic Execution Plan', 'Deep Primary Deliverable', 'Executive Summary & Next Steps'],
    stepTools: ['Planner Agent', 'Specialist Agent', 'Executive Editor'],
    sampleGoal:
      'Create a 6-week portfolio & research roadmap for applying to top MS in AI / Machine Learning programs.',
  },
];

interface AgentApiResponse {
  steps: WorkflowStepResult[];
  totalLatencyMs: number;
  provider: string;
  model: string;
  error?: string;
}

const markdownComponents: React.ComponentProps<typeof ReactMarkdown>['components'] = {
  h1: ({ children }) => <h1 className="text-xl font-bold mt-4 mb-2 text-foreground">{children}</h1>,
  h2: ({ children }) => <h2 className="text-lg font-semibold mt-4 mb-2 text-foreground">{children}</h2>,
  h3: ({ children }) => <h3 className="text-base font-semibold mt-3 mb-1.5 text-foreground">{children}</h3>,
  p: ({ children }) => <p className="text-sm leading-relaxed mb-2.5 text-foreground/90">{children}</p>,
  ul: ({ children }) => <ul className="list-disc pl-5 space-y-1 mb-3 text-sm text-foreground/90">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal pl-5 space-y-1 mb-3 text-sm text-foreground/90">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-primary/50 pl-3 italic text-muted-foreground my-2.5">
      {children}
    </blockquote>
  ),
  pre: ({ children }) => (
    <pre className="rounded-lg bg-zinc-950 text-zinc-100 p-3.5 overflow-x-auto text-xs my-3 border border-border/60">
      {children}
    </pre>
  ),
  code: ({ className, children, ...props }) => {
    const isBlock = Boolean(className);
    if (isBlock) {
      return (
        <code className={className} {...props}>
          {children}
        </code>
      );
    }
    return (
      <code
        className="rounded bg-muted px-1.5 py-0.5 text-xs font-mono text-foreground"
        {...props}
      >
        {children}
      </code>
    );
  },
  hr: () => <hr className="my-4 border-border" />,
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-primary underline underline-offset-2 hover:opacity-80"
    >
      {children}
    </a>
  ),
};

export default function AgentWorkflowStudioPage() {
  const { selectedModel } = useAIWorkspace();

  const [preset, setPreset] = useState<PresetId>('product-launch');
  const [goal, setGoal] = useState<string>('');
  const [context, setContext] = useState<string>('');
  const [showContext, setShowContext] = useState<boolean>(false);

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [activeRunningStep, setActiveRunningStep] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  const [steps, setSteps] = useState<WorkflowStepResult[]>([]);
  const [runMeta, setRunMeta] = useState<{
    totalLatencyMs: number;
    provider: string;
    model: string;
    goal: string;
    preset: PresetId;
  } | null>(null);

  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});
  const [copiedStepId, setCopiedStepId] = useState<string | null>(null);
  const [history, setHistory] = useState<WorkflowRun[]>([]);
  const [showHistory, setShowHistory] = useState<boolean>(false);

  const currentPresetMeta = useMemo(
    () => PRESETS.find((p) => p.id === preset) || PRESETS[0],
    [preset]
  );

  useEffect(() => {
    setHistory(loadWorkflowRuns());
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('q');
      const p = params.get('preset') as PresetId | null;
      if (q) setGoal(q);
      if (p && PRESETS.some((item) => item.id === p)) {
        setPreset(p);
      }
    }
  }, []);

  // Subtle step progress animation while awaiting the 3-step pipeline API
  useEffect(() => {
    if (!isRunning) {
      setActiveRunningStep(0);
      return;
    }
    setActiveRunningStep(0);
    const t1 = window.setTimeout(() => setActiveRunningStep(1), 2400);
    const t2 = window.setTimeout(() => setActiveRunningStep(2), 5400);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [isRunning]);

  const toggleStep = (id: string) => {
    setExpandedSteps((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
  };

  const handleCopyStep = async (step: WorkflowStepResult) => {
    try {
      await navigator.clipboard.writeText(step.output || '');
      setCopiedStepId(step.id);
      window.setTimeout(() => setCopiedStepId(null), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleExportReport = () => {
    if (!steps.length) return;
    const presetLabel =
      PRESETS.find((p) => p.id === (runMeta?.preset || preset))?.title || preset;
    const mdLines: string[] = [
      `# Agentic Workflow Report — ${presetLabel}`,
      '',
      `**Goal:** ${runMeta?.goal || goal}`,
      `**Model:** ${runMeta?.provider || selectedModel.provider} / ${runMeta?.model || selectedModel.model}`,
      `**Total Latency:** ${runMeta?.totalLatencyMs ? `${(runMeta.totalLatencyMs / 1000).toFixed(2)}s` : 'N/A'}`,
      `**Generated:** ${new Date().toLocaleString()}`,
      '',
      '---',
      '',
    ];

    steps.forEach((step, idx) => {
      mdLines.push(`## Step ${idx + 1}: ${step.title}`);
      mdLines.push(
        `> Tool: \`${step.tool}\` | Status: \`${step.status}\`${step.latencyMs ? ` | Latency: ${step.latencyMs}ms` : ''}`
      );
      mdLines.push('');
      mdLines.push(step.output || '_No output produced._');
      mdLines.push('');
      mdLines.push('---');
      mdLines.push('');
    });

    const blob = new Blob([mdLines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `agent-report-${preset}-${Date.now()}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRunPipeline = async () => {
    const trimmedGoal = goal.trim();
    if (!trimmedGoal || isRunning) return;

    setIsRunning(true);
    setError(null);
    setSteps([]);
    setRunMeta(null);

    const startedAt = Date.now();
    try {
      const res = await fetch('/api/v2/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getByokHeaders() },
        body: JSON.stringify({
          goal: trimmedGoal,
          preset,
          context: context.trim() || undefined,
          provider: selectedModel.provider,
          model: selectedModel.model,
        }),
      });

      const data = (await res.json()) as AgentApiResponse;
      if (!res.ok) {
        throw new Error(data.error || `Agent pipeline failed (${res.status})`);
      }

      const returnedSteps = Array.isArray(data.steps) ? data.steps : [];
      const totalLatencyMs = data.totalLatencyMs ?? Date.now() - startedAt;
      const usedProvider = data.provider || selectedModel.provider;
      const usedModel = data.model || selectedModel.model;

      setSteps(returnedSteps);
      setRunMeta({
        totalLatencyMs,
        provider: usedProvider,
        model: usedModel,
        goal: trimmedGoal,
        preset,
      });

      const initialExpanded: Record<string, boolean> = {};
      returnedSteps.forEach((s) => {
        initialExpanded[s.id] = true;
      });
      setExpandedSteps(initialExpanded);

      const newRun: WorkflowRun = {
        id: uid('wf'),
        preset,
        goal: trimmedGoal,
        steps: returnedSteps,
        createdAt: Date.now(),
      };
      saveWorkflowRun(newRun);
      setHistory(loadWorkflowRuns());

      const responseChars = returnedSteps.reduce((acc, s) => acc + (s.output?.length || 0), 0);
      recordUsageEvent({
        tool: 'agent',
        provider: usedProvider,
        model: usedModel,
        latencyMs: totalLatencyMs,
        promptChars: trimmedGoal.length + context.length,
        responseChars,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to execute agent workflow.');
    } finally {
      setIsRunning(false);
    }
  };

  const loadPastRun = (run: WorkflowRun) => {
    const matchedPreset = PRESETS.some((p) => p.id === run.preset)
      ? (run.preset as PresetId)
      : 'custom';
    setPreset(matchedPreset);
    setGoal(run.goal);
    setSteps(run.steps);
    const totalMs = run.steps.reduce((acc, s) => acc + (s.latencyMs || 0), 0);
    setRunMeta({
      totalLatencyMs: totalMs,
      provider: run.steps[0]?.provider || 'cached',
      model: run.steps[0]?.model || 'saved-run',
      goal: run.goal,
      preset: matchedPreset,
    });
    const exp: Record<string, boolean> = {};
    run.steps.forEach((s) => {
      exp[s.id] = true;
    });
    setExpandedSteps(exp);
    setError(null);
    setShowHistory(false);
  };

  return (
    <div className="px-4 lg:px-8 pb-12 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-2.5 rounded-xl bg-violet-500/15 border border-violet-500/30">
            <Bot className="w-7 h-7 text-violet-500" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                Agentic Workflow Studio
              </h1>
              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-500 border border-violet-500/30">
                Multi-Step
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              Chain autonomous AI steps — plan, generate deliverables, and export structured Markdown reports.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border bg-card text-muted-foreground">
            <Cpu className="w-3.5 h-3.5 text-violet-500" />
            <span className="font-medium text-foreground">{selectedModel.label}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowHistory((v) => !v)}
            className="gap-1.5"
          >
            <History className="w-4 h-4" />
            Past Runs ({history.length})
          </Button>
        </div>
      </div>

      {/* Collapsible Past Runs Panel */}
      <AnimatePresence>
        {showHistory && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <Card className="border-dashed">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <History className="w-4 h-4 text-violet-500" />
                  Saved Workflow Runs
                </CardTitle>
                <CardDescription>Click any previous pipeline run to inspect or export it.</CardDescription>
              </CardHeader>
              <CardContent>
                {history.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-3">
                    No saved runs yet. Execute your first multi-step pipeline below.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1">
                    {history.map((run) => {
                      const pMeta = PRESETS.find((p) => p.id === run.preset);
                      return (
                        <button
                          key={run.id}
                          type="button"
                          onClick={() => loadPastRun(run)}
                          className="text-left p-3 rounded-lg border bg-background hover:bg-accent/50 transition flex flex-col gap-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-violet-500">
                              {pMeta?.title || run.preset}
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              {new Date(run.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="text-sm font-medium line-clamp-1">{run.goal}</p>
                          <span className="text-[11px] text-muted-foreground">
                            {run.steps.length} steps completed
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Preset Selector Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {PRESETS.map((item) => {
          const Icon = item.icon;
          const active = preset === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setPreset(item.id)}
              className={`text-left rounded-xl p-4 border transition-all duration-200 relative overflow-hidden ${
                active
                  ? `bg-gradient-to-br ${item.accent} ring-2 ring-primary/40 shadow-sm`
                  : 'bg-card hover:bg-accent/40 border-border'
              }`}
            >
              <div className="flex items-center justify-between mb-2.5">
                <div className="p-2 rounded-lg bg-background/80 border border-border/60">
                  <Icon className="w-4 h-4 text-foreground" />
                </div>
                <span className="text-[10px] font-bold tracking-wider px-2 py-0.5 rounded-full bg-background/80 border border-border/60 text-muted-foreground">
                  {item.badge}
                </span>
              </div>
              <div className="font-semibold text-sm text-foreground">{item.title}</div>
              <p className="text-xs text-muted-foreground mt-1 leading-snug">{item.subtitle}</p>
            </button>
          );
        })}
      </div>

      {/* Goal & Context Input Card */}
      <Card>
        <CardContent className="pt-6 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-foreground">
                Workflow Goal
              </label>
              <button
                type="button"
                onClick={() => setGoal(currentPresetMeta.sampleGoal)}
                className="text-xs text-violet-500 hover:underline flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" />
                Try sample goal
              </button>
            </div>
            <textarea
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              rows={3}
              disabled={isRunning}
              placeholder={`Describe your goal for "${currentPresetMeta.title}"...`}
              className="w-full rounded-lg border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring resize-y"
            />
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowContext((v) => !v)}
              className="text-xs font-medium text-muted-foreground hover:text-foreground flex items-center gap-1.5"
            >
              {showContext ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              Optional Extra Context (constraints, audience, notes, stack)
            </button>
            {showContext && (
              <textarea
                value={context}
                onChange={(e) => setContext(e.target.value)}
                rows={3}
                disabled={isRunning}
                placeholder="Paste background notes, target audience, tech stack constraints, or tone guidelines..."
                className="mt-2 w-full rounded-lg border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring resize-y"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Layers className="w-3.5 h-3.5" />
              <span>
                Pipeline: <strong className="text-foreground">{currentPresetMeta.stepTitles.join(' → ')}</strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              {steps.length > 0 && !isRunning && (
                <Button variant="outline" onClick={handleExportReport} className="gap-1.5">
                  <Download className="w-4 h-4" />
                  Export Full Report (.md)
                </Button>
              )}
              <Button
                onClick={handleRunPipeline}
                disabled={!goal.trim() || isRunning}
                className="gap-2 min-w-[180px]"
              >
                {isRunning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Running 3-Step Pipeline...
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" />
                    Run Agent Pipeline
                  </>
                )}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Error State */}
      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 flex items-start gap-3 text-sm text-destructive">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Pipeline Execution Failed</div>
            <p className="mt-0.5 opacity-90">{error}</p>
          </div>
        </div>
      )}

      {/* Animated 3-Step Pipeline Stepper (Running State) */}
      {isRunning && (
        <Card className="border-violet-500/30 bg-gradient-to-b from-violet-500/5 to-transparent">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-violet-500" />
              Orchestrating {currentPresetMeta.title}
            </CardTitle>
            <CardDescription>
              Each agent step feeds its output as structured context into the next step.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {currentPresetMeta.stepTitles.map((title, idx) => {
                const isDone = idx < activeRunningStep;
                const isActive = idx === activeRunningStep;
                return (
                  <motion.div
                    key={title}
                    initial={{ opacity: 0.5, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.1 }}
                    className={`rounded-xl border p-4 transition-all ${
                      isActive
                        ? 'border-violet-500 bg-violet-500/10 shadow-sm'
                        : isDone
                        ? 'border-emerald-500/40 bg-emerald-500/5'
                        : 'border-border bg-card/50 opacity-70'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-muted-foreground">
                        STEP {idx + 1}
                      </span>
                      {isDone ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      ) : isActive ? (
                        <Loader2 className="w-4 h-4 animate-spin text-violet-500" />
                      ) : (
                        <Clock className="w-4 h-4 text-muted-foreground" />
                      )}
                    </div>
                    <div className="font-semibold text-sm">{title}</div>
                    <div className="text-xs text-muted-foreground mt-1">
                      Tool: {currentPresetMeta.stepTools[idx]}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Completed Pipeline Stepper & Outputs */}
      {!isRunning && steps.length > 0 && (
        <div className="space-y-4">
          {/* Summary Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-500">
                <CheckCircle2 className="w-4 h-4" />
                {steps.filter((s) => s.status === 'done').length}/{steps.length} Steps Completed
              </span>
              {runMeta && (
                <>
                  <span className="text-muted-foreground">•</span>
                  <span className="text-muted-foreground">
                    Provider: <strong className="text-foreground">{runMeta.provider}</strong> ({runMeta.model})
                  </span>
                  <span className="text-muted-foreground">•</span>
                  <span className="inline-flex items-center gap-1 text-muted-foreground">
                    <Clock className="w-3.5 h-3.5" />
                    {(runMeta.totalLatencyMs / 1000).toFixed(2)}s total
                  </span>
                </>
              )}
            </div>
            <Button size="sm" variant="outline" onClick={handleExportReport} className="gap-1.5">
              <Download className="w-3.5 h-3.5" />
              Export Full Report (.md)
            </Button>
          </div>

          {/* Horizontal Progress Overview */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {steps.map((step, idx) => (
              <div
                key={`overview-${step.id}`}
                className="rounded-xl border bg-card p-3.5 flex items-center gap-3"
              >
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${
                    step.status === 'error'
                      ? 'bg-destructive/15 text-destructive'
                      : 'bg-emerald-500/15 text-emerald-500'
                  }`}
                >
                  {step.status === 'error' ? <XCircle className="w-4 h-4" /> : idx + 1}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold truncate">{step.title}</div>
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5">
                    <span className="px-1.5 py-0.5 rounded bg-muted font-medium">{step.tool}</span>
                    {step.latencyMs ? <span>{step.latencyMs} ms</span> : null}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Collapsible Step Cards */}
          <div className="space-y-3">
            {steps.map((step, idx) => {
              const isOpen = expandedSteps[step.id] ?? true;
              const isCopied = copiedStepId === step.id;
              return (
                <motion.div
                  key={step.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.08 }}
                >
                  <Card className="overflow-hidden">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => toggleStep(step.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleStep(step.id);
                        }
                      }}
                      className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:bg-accent/30 transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-violet-500/15 text-violet-500 border border-violet-500/30 flex items-center justify-center text-xs font-bold shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-base flex items-center gap-2 flex-wrap">
                            <span>{step.title}</span>
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground">
                              {step.tool}
                            </span>
                            {step.status === 'done' ? (
                              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500">
                                Done
                              </span>
                            ) : (
                              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-destructive/15 text-destructive">
                                {step.status}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-2">
                            {step.latencyMs ? <span>{step.latencyMs} ms</span> : null}
                            {step.model ? <span>• {step.model}</span> : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleCopyStep(step)}
                          className="gap-1.5 h-8"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy Step
                            </>
                          )}
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => toggleStep(step.id)}
                          className="h-8 w-8"
                        >
                          {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </Button>
                      </div>
                    </div>

                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.2 }}
                          className="overflow-hidden border-t"
                        >
                          <div className="p-5 bg-background/50">
                            <ReactMarkdown
                              rehypePlugins={[rehypeHighlight]}
                              components={markdownComponents}
                            >
                              {step.output || '_No output returned for this step._'}
                            </ReactMarkdown>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

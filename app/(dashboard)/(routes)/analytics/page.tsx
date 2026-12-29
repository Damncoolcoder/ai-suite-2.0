'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertCircle,
  BarChart3,
  BookMarked,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  GraduationCap,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Swords,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DEFAULT_PROMPT_TEMPLATES,
  exportWorkspaceSnapshot,
  importWorkspaceSnapshot,
  loadArenaVotes,
  loadPromptTemplates,
  loadQuizRecords,
  loadUsageEvents,
  savePromptTemplates,
  uid,
} from '@/lib/storage';
import type { ArenaVote, PromptTemplate, QuizRecord, UsageEvent } from '@/lib/types';

type TopTab = 'telemetry' | 'prompts';
type TemplateCategory = PromptTemplate['category'];

const CATEGORY_META: Record<
  TemplateCategory,
  { label: string; route: string; badgeClass: string }
> = {
  conversation: {
    label: 'Conversation',
    route: '/conversation',
    badgeClass: 'bg-violet-500/15 text-violet-500',
  },
  code: {
    label: 'Code Studio',
    route: '/code',
    badgeClass: 'bg-emerald-500/15 text-emerald-500',
  },
  docs: {
    label: 'Document RAG',
    route: '/docs',
    badgeClass: 'bg-sky-500/15 text-sky-500',
  },
  email: {
    label: 'Email Composer',
    route: '/email',
    badgeClass: 'bg-rose-500/15 text-rose-500',
  },
  agent: {
    label: 'Agent Studio',
    route: '/agent',
    badgeClass: 'bg-amber-500/15 text-amber-500',
  },
};

export default function AnalyticsAndPromptsPage() {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<TopTab>('telemetry');

  // Telemetry state
  const [usageEvents, setUsageEvents] = useState<UsageEvent[]>([]);
  const [quizRecords, setQuizRecords] = useState<QuizRecord[]>([]);
  const [arenaVotes, setArenaVotes] = useState<ArenaVote[]>([]);

  // Prompt Library state
  const [templates, setTemplates] = useState<PromptTemplate[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | TemplateCategory>('all');
  const [showCreateForm, setShowCreateForm] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create form fields
  const [newTitle, setNewTitle] = useState<string>('');
  const [newCategory, setNewCategory] = useState<TemplateCategory>('conversation');
  const [newDescription, setNewDescription] = useState<string>('');
  const [newPrompt, setNewPrompt] = useState<string>('');

  // Backup & Restore state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupBanner, setBackupBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const refreshData = () => {
    setUsageEvents(loadUsageEvents());
    setQuizRecords(loadQuizRecords());
    setArenaVotes(loadArenaVotes());
    setTemplates(loadPromptTemplates());
  };

  const handleExportBackup = () => {
    try {
      const snapshot = exportWorkspaceSnapshot();
      const json = JSON.stringify(snapshot, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const dateStr = new Date().toISOString().slice(0, 10);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ai-suite-2-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      setBackupBanner({
        type: 'error',
        message: 'Failed to export workspace backup.',
      });
    }
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const counts = importWorkspaceSnapshot(text);
      setUsageEvents(loadUsageEvents());
      setQuizRecords(loadQuizRecords());
      setArenaVotes(loadArenaVotes());
      setTemplates(loadPromptTemplates());
      setBackupBanner({
        type: 'success',
        message: `Workspace restored — ${counts.threads} threads, ${counts.docs} docs, ${counts.quizzes} quizzes, and ${counts.templates} prompt templates imported.`,
      });
    } catch (err) {
      setBackupBanner({
        type: 'error',
        message:
          err instanceof Error
            ? `Import failed: ${err.message}`
            : 'Import failed: invalid backup JSON file.',
      });
    } finally {
      e.target.value = '';
    }
  };

  useEffect(() => {
    refreshData();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab');
      if (tab === 'prompts') setActiveTab('prompts');
    }
  }, []);

  // KPI Metrics
  const kpis = useMemo(() => {
    const totalCalls = usageEvents.length;
    const avgLatency =
      totalCalls > 0
        ? Math.round(usageEvents.reduce((acc, e) => acc + (e.latencyMs || 0), 0) / totalCalls)
        : 0;
    const totalChars = usageEvents.reduce(
      (acc, e) => acc + (e.promptChars || 0) + (e.responseChars || 0),
      0
    );
    const avgQuizAccuracy =
      quizRecords.length > 0
        ? Math.round(quizRecords.reduce((acc, r) => acc + r.accuracy, 0) / quizRecords.length)
        : 0;
    return {
      totalCalls,
      avgLatency,
      totalChars,
      avgQuizAccuracy,
      quizCount: quizRecords.length,
      arenaCount: arenaVotes.length,
    };
  }, [usageEvents, quizRecords, arenaVotes]);

  // BarChart Data: Requests by Tool
  const toolChartData = useMemo(() => {
    const map = new Map<string, { tool: string; calls: number; totalLatency: number }>();
    usageEvents.forEach((ev) => {
      const key = (ev.tool || 'other').toLowerCase();
      if (!map.has(key)) {
        map.set(key, { tool: key, calls: 0, totalLatency: 0 });
      }
      const item = map.get(key)!;
      item.calls += 1;
      item.totalLatency += ev.latencyMs || 0;
    });
    return Array.from(map.values())
      .map((item) => ({
        tool: item.tool.charAt(0).toUpperCase() + item.tool.slice(1),
        calls: item.calls,
        avgMs: Math.round(item.totalLatency / item.calls),
      }))
      .sort((a, b) => b.calls - a.calls);
  }, [usageEvents]);

  // AreaChart Data: Quiz Mastery Over Time (oldest -> newest)
  const quizTrendData = useMemo(() => {
    return [...quizRecords]
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(-20)
      .map((rec, idx) => ({
        index: `#${idx + 1}`,
        date: new Date(rec.createdAt).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
        }),
        topic: rec.topic,
        accuracy: rec.accuracy,
      }));
  }, [quizRecords]);

  // Provider Breakdown
  const providerBreakdown = useMemo(() => {
    const map = new Map<string, { provider: string; calls: number; totalMs: number }>();
    usageEvents.forEach((ev) => {
      const p = ev.provider || 'unknown';
      if (!map.has(p)) map.set(p, { provider: p, calls: 0, totalMs: 0 });
      const entry = map.get(p)!;
      entry.calls += 1;
      entry.totalMs += ev.latencyMs || 0;
    });
    const total = usageEvents.length || 1;
    return Array.from(map.values())
      .map((p) => ({
        ...p,
        share: Math.round((p.calls / total) * 100),
        avgMs: Math.round(p.totalMs / p.calls),
      }))
      .sort((a, b) => b.calls - a.calls);
  }, [usageEvents]);

  // Filtered Prompt Templates
  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return templates.filter((t) => {
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.prompt.toLowerCase().includes(q)
      );
    });
  }, [templates, searchQuery, categoryFilter]);

  const handleCreateTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newPrompt.trim()) return;

    const created: PromptTemplate = {
      id: uid('tpl'),
      title: newTitle.trim(),
      category: newCategory,
      description: newDescription.trim() || 'Custom workspace prompt template.',
      prompt: newPrompt.trim(),
    };

    const updated = [created, ...templates];
    savePromptTemplates(updated);
    setTemplates(updated);
    setNewTitle('');
    setNewDescription('');
    setNewPrompt('');
    setShowCreateForm(false);
  };

  const handleDeleteTemplate = (id: string) => {
    const updated = templates.filter((t) => t.id !== id);
    savePromptTemplates(updated);
    setTemplates(updated);
  };

  const handleResetDefaults = () => {
    savePromptTemplates(DEFAULT_PROMPT_TEMPLATES);
    setTemplates(DEFAULT_PROMPT_TEMPLATES);
  };

  const handleCopyPrompt = async (tpl: PromptTemplate) => {
    try {
      await navigator.clipboard.writeText(tpl.prompt);
      setCopiedId(tpl.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleLaunchTemplate = (tpl: PromptTemplate) => {
    const route = CATEGORY_META[tpl.category]?.route || '/conversation';
    router.push(`${route}?q=${encodeURIComponent(tpl.prompt)}`);
  };

  return (
    <div className="px-4 lg:px-8 pb-12 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30">
            <BarChart3 className="w-7 h-7 text-emerald-500" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                Workspace Telemetry & Prompt Library
              </h1>
            </div>
            <p className="text-sm text-muted-foreground">
              Monitor AI latency, quiz mastery progression, provider usage, and launch reusable studio prompts.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportBackup}
            className="hidden"
          />
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportBackup}
            title="Export workspace threads, docs, quizzes, podcasts, arena votes, usage, workflows, and templates (API keys excluded)"
            className="gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export Backup
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            title="Restore workspace from an AI Suite 2.0 JSON backup"
            className="gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Backup
          </Button>
          <Button variant="outline" size="sm" onClick={refreshData} className="gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Backup & Restore Status Banner */}
      {backupBanner && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            backupBanner.type === 'success'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
              : 'border-destructive/40 bg-destructive/10 text-destructive'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {backupBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span className="font-medium">{backupBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBackupBanner(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded-md hover:bg-black/10 dark:hover:bg-white/10 transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Two-Tab Switcher */}
      <div className="flex items-center gap-2 border-b pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('telemetry')}
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition flex items-center gap-2 ${
            activeTab === 'telemetry'
              ? 'bg-primary text-primary-foreground shadow-xs'
              : 'bg-card border hover:bg-accent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Activity className="w-4 h-4" />
          Telemetry & Insights
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('prompts')}
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition flex items-center gap-2 ${
            activeTab === 'prompts'
              ? 'bg-primary text-primary-foreground shadow-xs'
              : 'bg-card border hover:bg-accent text-muted-foreground hover:text-foreground'
          }`}
        >
          <BookMarked className="w-4 h-4" />
          Prompt Library ({templates.length})
        </button>
      </div>

      {/* TAB 1: TELEMETRY & INSIGHTS */}
      {activeTab === 'telemetry' && (
        <div className="space-y-6">
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between">
                  <span>Total AI Calls</span>
                  <Zap className="w-4 h-4 text-violet-500" />
                </CardDescription>
                <CardTitle className="text-3xl font-bold">{kpis.totalCalls}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {kpis.totalChars.toLocaleString()} total characters processed
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between">
                  <span>Avg Latency</span>
                  <Clock className="w-4 h-4 text-sky-500" />
                </CardDescription>
                <CardTitle className="text-3xl font-bold">
                  {kpis.avgLatency > 0 ? `${kpis.avgLatency} ms` : '—'}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Mean end-to-end response time
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between">
                  <span>Avg Quiz Accuracy</span>
                  <GraduationCap className="w-4 h-4 text-emerald-500" />
                </CardDescription>
                <CardTitle className="text-3xl font-bold">
                  {kpis.quizCount > 0 ? `${kpis.avgQuizAccuracy}%` : '—'}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Across {kpis.quizCount} completed smart quizzes
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between">
                  <span>Arena Votes</span>
                  <Swords className="w-4 h-4 text-amber-500" />
                </CardDescription>
                <CardTitle className="text-3xl font-bold">{kpis.arenaCount}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Side-by-side LLM evaluations logged
              </CardContent>
            </Card>
          </div>

          {/* Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* BarChart: Requests by Tool */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Requests by Tool</CardTitle>
                <CardDescription>Distribution of AI calls across AI Suite 2.0 studios.</CardDescription>
              </CardHeader>
              <CardContent className="h-[270px]">
                {toolChartData.length === 0 ? (
                  <div className="h-full rounded-xl border border-dashed flex flex-col items-center justify-center text-center p-6 text-sm text-muted-foreground">
                    <BarChart3 className="w-8 h-8 mb-2 opacity-40" />
                    No usage events recorded yet. Run any AI tool to see live charts.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={toolChartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.18} />
                      <XAxis dataKey="tool" tick={{ fontSize: 12 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                      <Tooltip
                        contentStyle={{
                          borderRadius: '10px',
                          border: '1px solid var(--border)',
                          backgroundColor: 'var(--card)',
                          color: 'var(--foreground)',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="calls" name="Requests" fill="#8b5cf6" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            {/* AreaChart: Quiz Mastery Scores Over Time */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Quiz Mastery Scores Over Time</CardTitle>
                <CardDescription>Accuracy progression (%) across completed Smart Quiz sessions.</CardDescription>
              </CardHeader>
              <CardContent className="h-[270px]">
                {quizTrendData.length === 0 ? (
                  <div className="h-full rounded-xl border border-dashed flex flex-col items-center justify-center text-center p-6 text-sm text-muted-foreground">
                    <GraduationCap className="w-8 h-8 mb-2 opacity-40" />
                    Complete a quiz in Smart Quiz 2.0 to visualize your mastery curve.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={quizTrendData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                      <defs>
                        <linearGradient id="quizMasteryFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.18} />
                      <XAxis dataKey="index" tick={{ fontSize: 12 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} unit="%" />
                      <Tooltip
                        contentStyle={{
                          borderRadius: '10px',
                          border: '1px solid var(--border)',
                          backgroundColor: 'var(--card)',
                          color: 'var(--foreground)',
                          fontSize: '12px',
                        }}
                        formatter={(value: number) => [`${value}%`, 'Accuracy']}
                      />
                      <Area
                        type="monotone"
                        dataKey="accuracy"
                        stroke="#10b981"
                        strokeWidth={2.5}
                        fill="url(#quizMasteryFill)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Provider Breakdown + Recent Usage Events */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Provider Breakdown */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Provider Breakdown</CardTitle>
                <CardDescription>Share of requests & average latency per backend.</CardDescription>
              </CardHeader>
              <CardContent>
                {providerBreakdown.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4">No provider telemetry yet.</p>
                ) : (
                  <div className="space-y-3.5">
                    {providerBreakdown.map((p) => (
                      <div key={p.provider} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold capitalize">{p.provider}</span>
                          <span className="text-muted-foreground">
                            {p.calls} calls ({p.share}%) • {p.avgMs} ms
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-muted overflow-hidden">
                          <div
                            className="h-full rounded-full bg-sky-500"
                            style={{ width: `${p.share}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Recent Usage Events Table */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">Recent Usage Events</CardTitle>
                <CardDescription>Latest AI executions logged across your workspace.</CardDescription>
              </CardHeader>
              <CardContent>
                {usageEvents.length === 0 ? (
                  <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                    No recent activity yet. Explore Agent Studio, Model Arena, Smart Quiz, or Podcast Condenser!
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-[340px] overflow-y-auto scrollablerow">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b text-muted-foreground text-left">
                          <th className="py-2 pr-3">Tool</th>
                          <th className="py-2 pr-3">Provider / Model</th>
                          <th className="py-2 pr-3">Latency</th>
                          <th className="py-2 pr-3">Chars (In/Out)</th>
                          <th className="py-2 text-right">Time</th>
                        </tr>
                      </thead>
                      <tbody>
                        {usageEvents.slice(0, 25).map((ev) => (
                          <tr key={ev.id} className="border-b last:border-0">
                            <td className="py-2.5 pr-3">
                              <span className="px-2 py-0.5 rounded-full bg-muted font-semibold capitalize">
                                {ev.tool}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3">
                              <div className="font-medium">{ev.model}</div>
                              <div className="text-[10px] text-muted-foreground">{ev.provider}</div>
                            </td>
                            <td className="py-2.5 pr-3 font-mono">{ev.latencyMs} ms</td>
                            <td className="py-2.5 pr-3 text-muted-foreground">
                              {ev.promptChars} → {ev.responseChars}
                            </td>
                            <td className="py-2.5 text-right text-muted-foreground whitespace-nowrap">
                              {new Date(ev.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: PROMPT LIBRARY */}
      {activeTab === 'prompts' && (
        <div className="space-y-5">
          {/* Search + Category Filters + New Template Button */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search templates by title, description, or prompt..."
                className="pl-9"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleResetDefaults}
                className="gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Defaults
              </Button>
              <Button
                size="sm"
                onClick={() => setShowCreateForm((v) => !v)}
                className="gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Create Custom Template
              </Button>
            </div>
          </div>

          {/* Category Filter Pills */}
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'all', label: 'All Categories' },
                { id: 'conversation', label: 'Conversation' },
                { id: 'code', label: 'Code' },
                { id: 'docs', label: 'Docs' },
                { id: 'email', label: 'Email' },
                { id: 'agent', label: 'Agent' },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                  categoryFilter === cat.id
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-card hover:bg-accent text-muted-foreground hover:text-foreground'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Create Custom Template Form */}
          {showCreateForm && (
            <Card className="border-primary/40">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-primary" />
                  Create Custom Prompt Template
                </CardTitle>
                <CardDescription>
                  Save reusable workflows and launch them in 1 click inside the target studio.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateTemplate} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold">Template Title</label>
                      <Input
                        required
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        placeholder="e.g. API Security Reviewer"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold">Target Studio Category</label>
                      <Select
                        value={newCategory}
                        onValueChange={(v) => setNewCategory(v as TemplateCategory)}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="conversation">Conversation</SelectItem>
                          <SelectItem value="code">Code Studio</SelectItem>
                          <SelectItem value="docs">Document RAG</SelectItem>
                          <SelectItem value="email">Email Composer</SelectItem>
                          <SelectItem value="agent">Agent Studio</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Short Description</label>
                    <Input
                      value={newDescription}
                      onChange={(e) => setNewDescription(e.target.value)}
                      placeholder="What does this prompt help accomplish?"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Prompt Body</label>
                    <textarea
                      required
                      value={newPrompt}
                      onChange={(e) => setNewPrompt(e.target.value)}
                      rows={4}
                      placeholder="Write the full reusable prompt..."
                      className="w-full rounded-lg border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring resize-y"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowCreateForm(false)}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" disabled={!newTitle.trim() || !newPrompt.trim()}>
                      Save Template
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* Templates Grid */}
          {filteredTemplates.length === 0 ? (
            <Card className="p-10 text-center text-sm text-muted-foreground border-dashed">
              No prompt templates match your search filter. Try clearing the search or creating a custom template.
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredTemplates.map((tpl) => {
                const meta = CATEGORY_META[tpl.category];
                return (
                  <Card key={tpl.id} className="flex flex-col justify-between">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span
                          className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleCopyPrompt(tpl)}
                            title="Copy prompt"
                            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition"
                          >
                            {copiedId === tpl.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTemplate(tpl.id)}
                            title="Delete template"
                            className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <CardTitle className="text-base">{tpl.title}</CardTitle>
                      <CardDescription className="text-xs">{tpl.description}</CardDescription>
                    </CardHeader>

                    <CardContent className="space-y-4">
                      <div className="rounded-lg bg-muted/50 border p-3 text-xs text-muted-foreground line-clamp-3 leading-relaxed">
                        {tpl.prompt}
                      </div>
                      <Button
                        size="sm"
                        className="w-full gap-1.5"
                        onClick={() => handleLaunchTemplate(tpl)}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Launch in Studio
                      </Button>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

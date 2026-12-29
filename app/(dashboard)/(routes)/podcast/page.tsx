'use client';

import React, { useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Cpu,
  Download,
  FileText,
  History,
  ListChecks,
  Loader2,
  MessageSquare,
  Podcast,
  Quote,
  Send,
  Sparkles,
  Square,
  Trash2,
  Youtube,
} from 'lucide-react';

import { useAIWorkspace } from '@/components/theme-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { getByokHeaders } from '@/lib/byok';
import {
  deletePodcastBrief,
  loadPodcastBriefs,
  recordUsageEvent,
  savePodcastBrief,
  uid,
} from '@/lib/storage';
import type { PodcastBrief } from '@/lib/types';

type BriefTab = 'executive' | 'chapters' | 'quotes' | 'qa';

interface PodcastSummaryApiResponse {
  title: string;
  executiveSummary: string;
  chapters: { timestamp: string; title: string; summary: string }[];
  keyTakeaways: string[];
  quotes: string[];
  actionItems: string[];
  transcriptExcerpt?: string;
  fullTranscript?: string;
  provider: string;
  model: string;
  latencyMs: number;
  error?: string;
}

interface PodcastQaApiResponse {
  answer: string;
  provider: string;
  model: string;
  latencyMs: number;
  error?: string;
}

interface QaMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  latencyMs?: number;
}

function extractYouTubeId(rawUrl: string): string | null {
  if (!rawUrl) return null;
  const match = rawUrl.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  if (match) return match[1];
  const fallback = rawUrl.match(/(?:\?v=|\/embed\/|\.be\/)([^&\n?#]+)/);
  return fallback ? fallback[1] : null;
}

function parseTimestampToSeconds(ts: string): number {
  const parts = ts
    .replace(/[^\d:]/g, '')
    .split(':')
    .map((p) => parseInt(p, 10))
    .filter((n) => !Number.isNaN(n));
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 0;
}

function buildBriefMarkdown(brief: PodcastBrief): string {
  const lines: string[] = [
    `# ${brief.title}`,
    '',
    brief.url ? `**Source:** ${brief.url}` : '**Source:** Pasted Transcript / Show Notes',
    `**Generated:** ${new Date(brief.createdAt).toLocaleString()}`,
    '',
    '## Executive Summary',
    '',
    brief.executiveSummary,
    '',
    '## Key Takeaways',
    '',
    ...(brief.keyTakeaways || []).map((k) => `- ${k}`),
    '',
  ];

  if (brief.chapters && brief.chapters.length > 0) {
    lines.push('## Chapters', '');
    brief.chapters.forEach((ch) => {
      lines.push(`### [${ch.timestamp}] ${ch.title}`);
      lines.push(ch.summary);
      lines.push('');
    });
  }

  if (brief.quotes && brief.quotes.length > 0) {
    lines.push('## Notable Quotes', '');
    brief.quotes.forEach((q) => {
      lines.push(`> "${q}"`);
      lines.push('');
    });
  }

  if (brief.actionItems && brief.actionItems.length > 0) {
    lines.push('## Action Items', '');
    brief.actionItems.forEach((a) => {
      lines.push(`- [ ] ${a}`);
    });
    lines.push('');
  }

  return lines.join('\n');
}

const STARTER_QA = [
  'What is the single most important insight from this episode?',
  'List the top technical or strategic lessons mentioned.',
  'What counterarguments or nuances did the speaker highlight?',
];

export default function PodcastCondenserPage() {
  const { selectedModel } = useAIWorkspace();

  const [urlInput, setUrlInput] = useState<string>('');
  const [transcriptInput, setTranscriptInput] = useState<string>('');
  const [showTranscriptBox, setShowTranscriptBox] = useState<boolean>(false);

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [activeBrief, setActiveBrief] = useState<PodcastBrief | null>(null);
  const [fullTranscript, setFullTranscript] = useState<string>('');
  const [briefMeta, setBriefMeta] = useState<{
    provider: string;
    model: string;
    latencyMs: number;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<BriefTab>('executive');
  const [embedStartSec, setEmbedStartSec] = useState<number>(0);
  const [checkedActions, setCheckedActions] = useState<Record<number, boolean>>({});
  const [copiedMd, setCopiedMd] = useState<boolean>(false);

  // Ask the Episode Q&A state
  const [qaMessages, setQaMessages] = useState<QaMessage[]>([]);
  const [qaInput, setQaInput] = useState<string>('');
  const [qaLoading, setQaLoading] = useState<boolean>(false);
  const [qaError, setQaError] = useState<string | null>(null);

  // Saved briefs sidebar/drawer state
  const [savedBriefs, setSavedBriefs] = useState<PodcastBrief[]>([]);
  const [showSavedDrawer, setShowSavedDrawer] = useState<boolean>(false);

  useEffect(() => {
    setSavedBriefs(loadPodcastBriefs());
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('q');
      if (q) {
        if (q.startsWith('http')) {
          setUrlInput(q);
        } else {
          setShowTranscriptBox(true);
          setTranscriptInput(q);
        }
      }
    }
  }, []);

  const videoId = useMemo(
    () => extractYouTubeId(activeBrief?.url || ''),
    [activeBrief?.url]
  );

  const embedUrl = useMemo(() => {
    if (!videoId) return null;
    return embedStartSec > 0
      ? `https://www.youtube.com/embed/${videoId}?start=${embedStartSec}&autoplay=1`
      : `https://www.youtube.com/embed/${videoId}`;
  }, [videoId, embedStartSec]);

  const handleCondense = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanUrl = urlInput.trim();
    const cleanTranscript = transcriptInput.trim();
    if ((!cleanUrl && !cleanTranscript) || isLoading) return;

    setIsLoading(true);
    setError(null);
    setQaMessages([]);
    setQaError(null);
    setCheckedActions({});
    setEmbedStartSec(0);

    const startedAt = Date.now();
    try {
      const res = await fetch('/api/v2/podcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getByokHeaders() },
        body: JSON.stringify({
          url: cleanUrl || undefined,
          transcript: cleanTranscript || undefined,
          provider: selectedModel.provider,
          model: selectedModel.model,
        }),
      });

      const data = (await res.json()) as PodcastSummaryApiResponse;
      if (!res.ok) {
        throw new Error(data.error || `Podcast summarization failed (${res.status})`);
      }

      const brief: PodcastBrief = {
        id: uid('pod'),
        url: cleanUrl,
        title: data.title || 'Podcast Episode Brief',
        executiveSummary: data.executiveSummary || '',
        chapters: Array.isArray(data.chapters) ? data.chapters : [],
        keyTakeaways: Array.isArray(data.keyTakeaways) ? data.keyTakeaways : [],
        quotes: Array.isArray(data.quotes) ? data.quotes : [],
        actionItems: Array.isArray(data.actionItems) ? data.actionItems : [],
        transcriptExcerpt: data.transcriptExcerpt || cleanTranscript.slice(0, 1200),
        createdAt: Date.now(),
      };

      setActiveBrief(brief);
      setFullTranscript(data.fullTranscript || cleanTranscript || data.transcriptExcerpt || '');
      setBriefMeta({
        provider: data.provider || selectedModel.provider,
        model: data.model || selectedModel.model,
        latencyMs: data.latencyMs ?? Date.now() - startedAt,
      });
      setActiveTab('executive');

      savePodcastBrief(brief);
      setSavedBriefs(loadPodcastBriefs());

      recordUsageEvent({
        tool: 'podcast',
        provider: data.provider || selectedModel.provider,
        model: data.model || selectedModel.model,
        latencyMs: data.latencyMs ?? Date.now() - startedAt,
        promptChars: cleanUrl.length + cleanTranscript.length,
        responseChars: buildBriefMarkdown(brief).length,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not condense episode. If captions are disabled, paste the transcript below.'
      );
      setShowTranscriptBox(true);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAskQuestion = async (overrideQuestion?: string) => {
    const q = (overrideQuestion ?? qaInput).trim();
    if (!q || qaLoading || !activeBrief) return;

    const userMsg: QaMessage = { id: uid('q'), role: 'user', content: q };
    setQaMessages((prev) => [...prev, userMsg]);
    if (!overrideQuestion) setQaInput('');
    setQaLoading(true);
    setQaError(null);

    const startedAt = Date.now();
    try {
      const groundingText =
        fullTranscript ||
        activeBrief.transcriptExcerpt ||
        `${activeBrief.executiveSummary}\n${activeBrief.keyTakeaways.join('\n')}`;

      const res = await fetch('/api/v2/podcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getByokHeaders() },
        body: JSON.stringify({
          url: activeBrief.url || undefined,
          transcript: groundingText,
          question: q,
          provider: selectedModel.provider,
          model: selectedModel.model,
        }),
      });

      const data = (await res.json()) as PodcastQaApiResponse;
      if (!res.ok) {
        throw new Error(data.error || `Episode Q&A failed (${res.status})`);
      }

      const latencyMs = data.latencyMs ?? Date.now() - startedAt;
      setQaMessages((prev) => [
        ...prev,
        {
          id: uid('a'),
          role: 'assistant',
          content: data.answer || 'No answer returned.',
          latencyMs,
        },
      ]);

      recordUsageEvent({
        tool: 'podcast',
        provider: data.provider || selectedModel.provider,
        model: data.model || selectedModel.model,
        latencyMs,
        promptChars: q.length,
        responseChars: (data.answer || '').length,
      });
    } catch (err) {
      setQaError(err instanceof Error ? err.message : 'Unable to answer episode question.');
    } finally {
      setQaLoading(false);
    }
  };

  const handleCopyMarkdown = async () => {
    if (!activeBrief) return;
    try {
      await navigator.clipboard.writeText(buildBriefMarkdown(activeBrief));
      setCopiedMd(true);
      window.setTimeout(() => setCopiedMd(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleDownloadMarkdown = () => {
    if (!activeBrief) return;
    const md = buildBriefMarkdown(activeBrief);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = activeBrief.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 48);
    a.download = `${slug || 'podcast-brief'}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleLoadSaved = (brief: PodcastBrief) => {
    setActiveBrief(brief);
    setUrlInput(brief.url || '');
    setFullTranscript(brief.transcriptExcerpt || '');
    setBriefMeta(null);
    setQaMessages([]);
    setCheckedActions({});
    setEmbedStartSec(0);
    setActiveTab('executive');
    setError(null);
    setShowSavedDrawer(false);
  };

  const handleDeleteSaved = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    deletePodcastBrief(id);
    setSavedBriefs(loadPodcastBriefs());
    if (activeBrief?.id === id) {
      setActiveBrief(null);
    }
  };

  return (
    <div className="px-4 lg:px-8 pb-12 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30">
            <Podcast className="w-7 h-7 text-amber-500" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                Podcast Condenser 2.0
              </h1>
              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 border border-amber-500/30">
                Chapters + Q&A
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              Transform any YouTube episode or transcript into executive briefs, chapters, quotes, action checklists, and interactive Q&A.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border bg-card text-muted-foreground">
            <Cpu className="w-3.5 h-3.5 text-amber-500" />
            <span className="font-medium text-foreground">{selectedModel.label}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowSavedDrawer((v) => !v)}
            className="gap-1.5"
          >
            <History className="w-4 h-4" />
            Saved Briefs ({savedBriefs.length})
          </Button>
        </div>
      </div>

      {/* Saved Briefs History Drawer */}
      <AnimatePresence>
        {showSavedDrawer && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <Card className="border-dashed">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <History className="w-4 h-4 text-amber-500" />
                  Saved Episode Briefs
                </CardTitle>
                <CardDescription>
                  Select any past condensed podcast to re-read, export, or ask follow-up questions.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {savedBriefs.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-3">
                    No saved briefs yet. Condense a YouTube video or transcript below.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1 scrollablerow">
                    {savedBriefs.map((item) => (
                      <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleLoadSaved(item)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') handleLoadSaved(item);
                        }}
                        className={`p-3 rounded-lg border transition cursor-pointer flex items-start justify-between gap-2 ${
                          activeBrief?.id === item.id
                            ? 'border-amber-500 bg-amber-500/10'
                            : 'bg-background hover:bg-accent/50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold line-clamp-1">{item.title}</div>
                          <div className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1.5">
                            <span>{item.chapters?.length || 0} chapters</span>
                            <span>•</span>
                            <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteSaved(item.id, e)}
                          title="Delete brief"
                          className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Input Card */}
      <Card>
        <CardContent className="pt-6 space-y-4">
          <form onSubmit={handleCondense} className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Youtube className="w-4 h-4 text-rose-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  disabled={isLoading}
                  placeholder="https://www.youtube.com/watch?v=... (YouTube podcast or lecture URL)"
                  className="pl-9 h-10"
                />
              </div>
              <Button
                type="submit"
                disabled={(!urlInput.trim() && !transcriptInput.trim()) || isLoading}
                className="h-10 px-6 gap-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Condensing...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Condense Episode
                  </>
                )}
              </Button>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowTranscriptBox((v) => !v)}
                className="text-xs font-medium text-muted-foreground hover:text-foreground flex items-center gap-1.5"
              >
                {showTranscriptBox ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
                <FileText className="w-3.5 h-3.5 text-amber-500" />
                Or Paste Transcript / Show Notes (works even if captions are disabled)
              </button>

              {showTranscriptBox && (
                <textarea
                  value={transcriptInput}
                  onChange={(e) => setTranscriptInput(e.target.value)}
                  rows={5}
                  disabled={isLoading}
                  placeholder="Paste podcast transcript, lecture notes, or show notes here..."
                  className="mt-2.5 w-full rounded-lg border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring resize-y"
                />
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Error State */}
      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 flex items-start gap-3 text-sm text-destructive">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Unable to Condense Episode</div>
            <p className="text-xs mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* Loading Indicator */}
      {isLoading && (
        <Card className="p-10 flex flex-col items-center justify-center text-center">
          <Loader2 className="w-9 h-9 animate-spin text-amber-500 mb-3" />
          <div className="font-semibold text-base">Analyzing Episode & Extracting Structured Brief...</div>
          <p className="text-xs text-muted-foreground mt-1 max-w-md">
            Building executive summary, timestamped chapters, memorable quotes, and actionable takeaways.
          </p>
        </Card>
      )}

      {/* Structured Episode Brief */}
      {activeBrief && !isLoading && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-5"
        >
          {/* Title + Export Bar */}
          <Card>
            <CardContent className="py-4 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <h2 className="text-xl font-bold leading-snug">{activeBrief.title}</h2>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>{activeBrief.chapters?.length || 0} chapters</span>
                  <span>•</span>
                  <span>{activeBrief.keyTakeaways?.length || 0} takeaways</span>
                  <span>•</span>
                  <span>{activeBrief.actionItems?.length || 0} action items</span>
                  {briefMeta && (
                    <>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {(briefMeta.latencyMs / 1000).toFixed(2)}s ({briefMeta.model})
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={handleCopyMarkdown} className="gap-1.5">
                  {copiedMd ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      Copied Markdown
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Markdown
                    </>
                  )}
                </Button>
                <Button size="sm" onClick={handleDownloadMarkdown} className="gap-1.5">
                  <Download className="w-3.5 h-3.5" />
                  Download .md
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Embedded YouTube Player (if YouTube URL) */}
          {embedUrl && (
            <div className="rounded-xl overflow-hidden border bg-black aspect-video max-h-[380px] mx-auto w-full">
              <iframe
                key={embedUrl}
                src={embedUrl}
                title={activeBrief.title}
                className="w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          )}

          {/* Tab Navigation */}
          <div className="flex flex-wrap gap-2 border-b pb-3">
            {(
              [
                { id: 'executive', label: 'Executive Brief', icon: BookOpen },
                {
                  id: 'chapters',
                  label: `Chapters (${activeBrief.chapters?.length || 0})`,
                  icon: Clock,
                },
                {
                  id: 'quotes',
                  label: 'Quotes & Actions',
                  icon: ListChecks,
                },
                {
                  id: 'qa',
                  label: 'Ask the Episode',
                  icon: MessageSquare,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition flex items-center gap-2 ${
                    active
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'bg-card border hover:bg-accent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* TAB 1: Executive Brief */}
          {activeTab === 'executive' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle className="text-base">Executive Summary</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-sm leading-relaxed text-foreground/90 whitespace-pre-line">
                    {activeBrief.executiveSummary || 'No summary generated.'}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-500" />
                    Key Takeaways
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2.5">
                    {(activeBrief.keyTakeaways || []).map((item, idx) => (
                      <li
                        key={idx}
                        className="text-sm flex items-start gap-2.5 p-2.5 rounded-lg bg-muted/50 border border-border/50"
                      >
                        <span className="w-5 h-5 rounded-full bg-amber-500/15 text-amber-500 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <span className="leading-snug">{item}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 2: Chapters */}
          {activeTab === 'chapters' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {(activeBrief.chapters || []).length === 0 ? (
                <Card className="md:col-span-2 p-8 text-center text-sm text-muted-foreground">
                  No chapters were detected for this episode.
                </Card>
              ) : (
                activeBrief.chapters.map((ch, idx) => (
                  <Card key={idx} className="hover:border-amber-500/40 transition">
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-base">{ch.title}</CardTitle>
                        <button
                          type="button"
                          onClick={() => {
                            if (videoId) setEmbedStartSec(parseTimestampToSeconds(ch.timestamp));
                          }}
                          title={videoId ? 'Jump YouTube player to timestamp' : 'Timestamp'}
                          className={`text-xs font-mono px-2 py-0.5 rounded-md border shrink-0 ${
                            videoId
                              ? 'bg-amber-500/15 text-amber-500 border-amber-500/30 hover:bg-amber-500/25 cursor-pointer'
                              : 'bg-muted text-muted-foreground cursor-default'
                          }`}
                        >
                          {ch.timestamp}
                        </button>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm text-muted-foreground leading-relaxed">{ch.summary}</p>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          )}

          {/* TAB 3: Quotes & Actions */}
          {activeTab === 'quotes' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Quote className="w-4 h-4 text-amber-500" />
                    Memorable Quotes
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {(activeBrief.quotes || []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">No direct quotes extracted.</p>
                  ) : (
                    activeBrief.quotes.map((q, idx) => (
                      <blockquote
                        key={idx}
                        className="rounded-xl border-l-4 border-amber-500 bg-muted/40 p-4 text-sm italic leading-relaxed"
                      >
                        &ldquo;{q}&rdquo;
                      </blockquote>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <ListChecks className="w-4 h-4 text-emerald-500" />
                    Actionable Checklist
                  </CardTitle>
                  <CardDescription>Click items to track what you have applied.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {(activeBrief.actionItems || []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">No action items extracted.</p>
                  ) : (
                    activeBrief.actionItems.map((action, idx) => {
                      const done = Boolean(checkedActions[idx]);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            setCheckedActions((prev) => ({ ...prev, [idx]: !prev[idx] }))
                          }
                          className={`w-full text-left p-3 rounded-lg border flex items-start gap-2.5 transition ${
                            done
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-muted-foreground line-through'
                              : 'bg-background hover:bg-accent/50'
                          }`}
                        >
                          {done ? (
                            <CheckSquare className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                          ) : (
                            <Square className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                          )}
                          <span className="text-sm leading-snug">{action}</span>
                        </button>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 4: Ask the Episode */}
          {activeTab === 'qa' && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-amber-500" />
                  Ask the Episode
                </CardTitle>
                <CardDescription>
                  Interactive Q&A grounded directly in this episode&apos;s transcript.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Suggested Questions */}
                {qaMessages.length === 0 && (
                  <div className="flex flex-wrap gap-2">
                    {STARTER_QA.map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={qaLoading}
                        onClick={() => handleAskQuestion(q)}
                        className="text-xs px-3 py-1.5 rounded-full border bg-background hover:bg-accent transition text-left"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}

                {/* Chat Messages */}
                {qaMessages.length > 0 && (
                  <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1 scrollablerow">
                    {qaMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`rounded-xl p-3.5 text-sm ${
                          msg.role === 'user'
                            ? 'bg-primary text-primary-foreground ml-10'
                            : 'bg-muted/60 border mr-6'
                        }`}
                      >
                        <div className="text-[10px] font-semibold uppercase tracking-wider opacity-70 mb-1 flex items-center justify-between">
                          <span>{msg.role === 'user' ? 'You' : 'Episode AI'}</span>
                          {msg.latencyMs ? <span>{msg.latencyMs} ms</span> : null}
                        </div>
                        {msg.role === 'assistant' ? (
                          <ReactMarkdown rehypePlugins={[rehypeHighlight]}>
                            {msg.content}
                          </ReactMarkdown>
                        ) : (
                          <p>{msg.content}</p>
                        )}
                      </div>
                    ))}
                    {qaLoading && (
                      <div className="rounded-xl p-3.5 text-sm bg-muted/40 border mr-6 flex items-center gap-2 text-muted-foreground">
                        <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
                        Searching transcript for answer...
                      </div>
                    )}
                  </div>
                )}

                {qaError && (
                  <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                    {qaError}
                  </div>
                )}

                {/* Q&A Input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAskQuestion();
                  }}
                  className="flex gap-2"
                >
                  <Input
                    value={qaInput}
                    onChange={(e) => setQaInput(e.target.value)}
                    disabled={qaLoading}
                    placeholder="Ask anything discussed in this episode..."
                    className="flex-1"
                  />
                  <Button type="submit" disabled={!qaInput.trim() || qaLoading} className="gap-1.5">
                    {qaLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    Ask
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}
        </motion.div>
      )}
    </div>
  );
}

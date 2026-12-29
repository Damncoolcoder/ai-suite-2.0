'use client';

import React, { useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  Award,
  Check,
  Clock,
  Copy,
  FileText,
  Flame,
  Gauge,
  Loader2,
  Scale,
  Send,
  Sparkles,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { getByokHeaders } from '@/lib/byok';
import {
  loadArenaVotes,
  recordUsageEvent,
  saveArenaVote,
  uid,
} from '@/lib/storage';
import { MODEL_OPTIONS, type ArenaVote } from '@/lib/types';

type PersonaKey = 'balanced' | 'concise' | 'deep';

const PERSONAS: Record<PersonaKey, { label: string; systemPrompt?: string }> = {
  balanced: {
    label: 'Balanced',
    systemPrompt: undefined,
  },
  concise: {
    label: 'Concise & Direct',
    systemPrompt:
      'Respond concisely and directly with crisp structure. Prioritize clarity and signal-to-noise ratio without unnecessary preamble.',
  },
  deep: {
    label: 'Deep Step-by-Step',
    systemPrompt:
      'Think deeply and explain step-by-step with rigorous reasoning, edge cases, trade-offs, and concrete examples.',
  },
};

const SAMPLE_PROMPTS: { category: string; title: string; prompt: string }[] = [
  {
    category: 'Reasoning',
    title: 'Distributed Consensus',
    prompt:
      'Compare Raft vs Paxos vs PBFT for a multi-region distributed ledger. When does each fail, and how do you handle split-brain network partitions?',
  },
  {
    category: 'Coding',
    title: 'LRU Cache in TypeScript',
    prompt:
      'Implement a generic O(1) LRU Cache with TTL expiration in TypeScript using a doubly linked list and Map. Include Big-O complexity and edge cases.',
  },
  {
    category: 'Summarization',
    title: 'Executive Tech Brief',
    prompt:
      'Summarize the architectural trade-offs between Retrieval-Augmented Generation (RAG), Fine-Tuning, and Long-Context LLMs in an executive decision table.',
  },
  {
    category: 'Creative',
    title: 'Product Pitch',
    prompt:
      'Write a sharp 150-word YC Demo Day pitch for an AI developer copilot that automatically detects and fixes database N+1 queries in CI/CD.',
  },
];

interface ArenaSideResult {
  text?: string;
  error?: string;
  provider: string;
  model: string;
  latencyMs: number;
  charsPerSec: number;
}

interface ArenaApiResponse {
  left: ArenaSideResult;
  right: ArenaSideResult;
  error?: string;
}

const markdownComponents: React.ComponentProps<typeof ReactMarkdown>['components'] = {
  h1: ({ children }) => <h1 className="text-lg font-bold mt-3 mb-1.5">{children}</h1>,
  h2: ({ children }) => <h2 className="text-base font-semibold mt-3 mb-1.5">{children}</h2>,
  h3: ({ children }) => <h3 className="text-sm font-semibold mt-2.5 mb-1">{children}</h3>,
  p: ({ children }) => <p className="text-sm leading-relaxed mb-2.5 text-foreground/90">{children}</p>,
  ul: ({ children }) => <ul className="list-disc pl-5 space-y-1 mb-2.5 text-sm">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal pl-5 space-y-1 mb-2.5 text-sm">{children}</ol>,
  pre: ({ children }) => (
    <pre className="rounded-lg bg-zinc-950 text-zinc-100 p-3 overflow-x-auto text-xs my-2.5 border border-border/60">
      {children}
    </pre>
  ),
  code: ({ className, children, ...props }) => {
    if (className) {
      return (
        <code className={className} {...props}>
          {children}
        </code>
      );
    }
    return (
      <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-mono" {...props}>
        {children}
      </code>
    );
  },
};

export default function ModelArenaPage() {
  const [leftModelId, setLeftModelId] = useState<string>('gemini-3.5-flash');
  const [rightModelId, setRightModelId] = useState<string>('gemini-3.5-flash-lite');
  const [leftPersona, setLeftPersona] = useState<PersonaKey>('balanced');
  const [rightPersona, setRightPersona] = useState<PersonaKey>('balanced');

  const [prompt, setPrompt] = useState<string>('');
  const [lastPrompt, setLastPrompt] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [result, setResult] = useState<ArenaApiResponse | null>(null);
  const [votedWinner, setVotedWinner] = useState<'left' | 'right' | 'tie' | null>(null);
  const [copiedSide, setCopiedSide] = useState<'left' | 'right' | null>(null);
  const [votes, setVotes] = useState<ArenaVote[]>([]);

  const leftOption = useMemo(
    () => MODEL_OPTIONS.find((m) => m.id === leftModelId) || MODEL_OPTIONS[1],
    [leftModelId]
  );
  const rightOption = useMemo(
    () => MODEL_OPTIONS.find((m) => m.id === rightModelId) || MODEL_OPTIONS[2],
    [rightModelId]
  );

  useEffect(() => {
    setVotes(loadArenaVotes());
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('q');
      if (q) setPrompt(q);
    }
  }, []);

  const handleRunArena = async () => {
    const trimmed = prompt.trim();
    if (!trimmed || isLoading) return;

    setIsLoading(true);
    setError(null);
    setResult(null);
    setVotedWinner(null);
    setLastPrompt(trimmed);

    try {
      const res = await fetch('/api/v2/arena', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getByokHeaders() },
        body: JSON.stringify({
          prompt: trimmed,
          left: {
            provider: leftOption.provider,
            model: leftOption.model,
            systemPrompt: PERSONAS[leftPersona].systemPrompt,
          },
          right: {
            provider: rightOption.provider,
            model: rightOption.model,
            systemPrompt: PERSONAS[rightPersona].systemPrompt,
          },
        }),
      });

      const data = (await res.json()) as ArenaApiResponse;
      if (!res.ok) {
        throw new Error(data.error || `Arena evaluation failed (${res.status})`);
      }

      setResult(data);

      const avgLatency = Math.round(
        ((data.left?.latencyMs || 0) + (data.right?.latencyMs || 0)) / 2
      );
      recordUsageEvent({
        tool: 'arena',
        provider: `${data.left?.provider || leftOption.provider} vs ${data.right?.provider || rightOption.provider}`,
        model: `${leftOption.label} vs ${rightOption.label}`,
        latencyMs: avgLatency,
        promptChars: trimmed.length,
        responseChars: (data.left?.text?.length || 0) + (data.right?.text?.length || 0),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run side-by-side comparison.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVote = (winner: 'left' | 'right' | 'tie') => {
    if (!result || votedWinner) return;

    const leftLabel =
      leftPersona === 'balanced'
        ? leftOption.label
        : `${leftOption.label} (${PERSONAS[leftPersona].label})`;
    const rightLabel =
      rightPersona === 'balanced'
        ? rightOption.label
        : `${rightOption.label} (${PERSONAS[rightPersona].label})`;

    const vote: ArenaVote = {
      id: uid('arena'),
      prompt: lastPrompt,
      leftModel: leftLabel,
      rightModel: rightLabel,
      winner,
      leftMs: result.left?.latencyMs || 0,
      rightMs: result.right?.latencyMs || 0,
      createdAt: Date.now(),
    };

    saveArenaVote(vote);
    setVotes(loadArenaVotes());
    setVotedWinner(winner);
  };

  const handleCopy = async (side: 'left' | 'right', text?: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSide(side);
      window.setTimeout(() => setCopiedSide(null), 1600);
    } catch {
      // ignore
    }
  };

  // Compute live leaderboard stats from persisted ArenaVote[]
  const leaderboard = useMemo(() => {
    const map = new Map<
      string,
      { model: string; wins: number; losses: number; ties: number; matches: number; totalMs: number }
    >();

    const ensure = (name: string) => {
      if (!map.has(name)) {
        map.set(name, { model: name, wins: 0, losses: 0, ties: 0, matches: 0, totalMs: 0 });
      }
      return map.get(name)!;
    };

    votes.forEach((v) => {
      const l = ensure(v.leftModel);
      const r = ensure(v.rightModel);
      l.matches += 1;
      r.matches += 1;
      l.totalMs += v.leftMs || 0;
      r.totalMs += v.rightMs || 0;

      if (v.winner === 'left') {
        l.wins += 1;
        r.losses += 1;
      } else if (v.winner === 'right') {
        r.wins += 1;
        l.losses += 1;
      } else {
        l.ties += 1;
        r.ties += 1;
      }
    });

    return Array.from(map.values())
      .map((entry) => ({
        ...entry,
        winRate:
          entry.matches > 0
            ? Math.round(((entry.wins + entry.ties * 0.5) / entry.matches) * 100)
            : 0,
        avgMs: entry.matches > 0 ? Math.round(entry.totalMs / entry.matches) : 0,
      }))
      .sort((a, b) => b.winRate - a.winRate || b.wins - a.wins);
  }, [votes]);

  const fasterSide = useMemo(() => {
    if (!result?.left || !result?.right) return null;
    if (result.left.error || result.right.error) return null;
    if (result.left.latencyMs < result.right.latencyMs) return 'left';
    if (result.right.latencyMs < result.left.latencyMs) return 'right';
    return null;
  }, [result]);

  return (
    <div className="px-4 lg:px-8 pb-12 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30">
            <Swords className="w-7 h-7 text-amber-500" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Model Arena</h1>
              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 border border-amber-500/30">
                Side-by-Side Eval
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              Benchmark two LLMs or personas head-to-head on latency, throughput, and output quality.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs px-3 py-1.5 rounded-lg border bg-card text-muted-foreground self-start sm:self-auto">
          <Trophy className="w-4 h-4 text-amber-500" />
          <span>
            <strong className="text-foreground">{votes.length}</strong> evaluations recorded
          </span>
        </div>
      </div>

      {/* Model & Persona Selectors */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left Competitor */}
        <Card className="border-sky-500/30">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center justify-between">
              <span className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
                Model A (Left)
              </span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-sky-500/10 text-sky-500">
                {leftOption.badge}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs text-muted-foreground font-medium">Model</label>
              <Select value={leftModelId} onValueChange={setLeftModelId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Choose Left Model" />
                </SelectTrigger>
                <SelectContent>
                  {MODEL_OPTIONS.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.label} ({m.badge})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-muted-foreground font-medium">Persona</label>
              <Select value={leftPersona} onValueChange={(v) => setLeftPersona(v as PersonaKey)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(PERSONAS).map(([key, p]) => (
                    <SelectItem key={key} value={key}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Right Competitor */}
        <Card className="border-fuchsia-500/30">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center justify-between">
              <span className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-fuchsia-500" />
                Model B (Right)
              </span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-fuchsia-500/10 text-fuchsia-500">
                {rightOption.badge}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs text-muted-foreground font-medium">Model</label>
              <Select value={rightModelId} onValueChange={setRightModelId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Choose Right Model" />
                </SelectTrigger>
                <SelectContent>
                  {MODEL_OPTIONS.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.label} ({m.badge})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-muted-foreground font-medium">Persona</label>
              <Select value={rightPersona} onValueChange={(v) => setRightPersona(v as PersonaKey)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(PERSONAS).map(([key, p]) => (
                    <SelectItem key={key} value={key}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Prompt Bar + Sample Prompts */}
      <Card>
        <CardContent className="pt-6 space-y-4">
          <div className="flex flex-wrap gap-2">
            {SAMPLE_PROMPTS.map((sp) => (
              <button
                key={sp.title}
                type="button"
                onClick={() => setPrompt(sp.prompt)}
                className="text-xs px-3 py-1.5 rounded-full border bg-background hover:bg-accent transition flex items-center gap-1.5"
              >
                <Sparkles className="w-3 h-3 text-amber-500" />
                <span className="font-semibold text-foreground">{sp.category}:</span>
                <span className="text-muted-foreground">{sp.title}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  handleRunArena();
                }
              }}
              rows={3}
              disabled={isLoading}
              placeholder="Enter an evaluation prompt to send simultaneously to both models... (Ctrl+Enter to run)"
              className="flex-1 rounded-lg border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring resize-y"
            />
            <Button
              onClick={handleRunArena}
              disabled={!prompt.trim() || isLoading}
              className="sm:self-end h-11 px-6 gap-2"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Evaluating...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Compare Models
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 flex items-start gap-3 text-sm text-destructive">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Arena Request Failed</div>
            <p className="mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* Side-by-Side Loading Skeleton */}
      {isLoading && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[leftOption, rightOption].map((opt, i) => (
            <Card key={i} className="min-h-[260px] flex flex-col items-center justify-center p-8 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-primary mb-3" />
              <div className="font-semibold text-sm">Querying {opt.label}...</div>
              <p className="text-xs text-muted-foreground mt-1">
                Measuring latency and token throughput in parallel
              </p>
            </Card>
          ))}
        </div>
      )}

      {/* Side-by-Side Response Cards */}
      {result && !isLoading && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {(
              [
                {
                  key: 'left' as const,
                  label: leftOption.label,
                  persona: PERSONAS[leftPersona].label,
                  data: result.left,
                  accent: 'border-sky-500/40',
                  badgeColor: 'bg-sky-500/15 text-sky-500',
                },
                {
                  key: 'right' as const,
                  label: rightOption.label,
                  persona: PERSONAS[rightPersona].label,
                  data: result.right,
                  accent: 'border-fuchsia-500/40',
                  badgeColor: 'bg-fuchsia-500/15 text-fuchsia-500',
                },
              ] as const
            ).map((side) => {
              const isWinner = votedWinner === side.key;
              const isFaster = fasterSide === side.key;
              const charLen = side.data?.text?.length || 0;
              return (
                <Card
                  key={side.key}
                  className={`flex flex-col overflow-hidden transition-all ${
                    isWinner ? 'ring-2 ring-emerald-500 border-emerald-500/60' : side.accent
                  }`}
                >
                  <CardHeader className="pb-3 border-b bg-muted/20">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CardTitle className="text-base flex items-center gap-2 flex-wrap">
                          <span>{side.label}</span>
                          <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${side.badgeColor}`}>
                            {side.persona}
                          </span>
                          {isWinner && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 inline-flex items-center gap-1">
                              <Trophy className="w-3 h-3" /> Winner
                            </span>
                          )}
                          {isFaster && (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 inline-flex items-center gap-1">
                              <Zap className="w-3 h-3" /> Faster
                            </span>
                          )}
                        </CardTitle>
                        <CardDescription className="text-xs mt-1">
                          {side.data?.provider} / {side.data?.model}
                        </CardDescription>
                      </div>

                      {side.data?.text && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleCopy(side.key, side.data?.text)}
                          className="h-8 gap-1.5"
                        >
                          {copiedSide === side.key ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy
                            </>
                          )}
                        </Button>
                      )}
                    </div>

                    {/* Telemetry Badges */}
                    <div className="flex flex-wrap gap-2 pt-2">
                      <span className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md bg-background border font-medium">
                        <Clock className="w-3 h-3 text-sky-500" />
                        {side.data?.latencyMs ?? 0} ms
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md bg-background border font-medium">
                        <Gauge className="w-3 h-3 text-emerald-500" />
                        {Math.round(side.data?.charsPerSec ?? 0)} chars/sec
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md bg-background border font-medium">
                        <FileText className="w-3 h-3 text-violet-500" />
                        {charLen.toLocaleString()} chars
                      </span>
                    </div>
                  </CardHeader>

                  <CardContent className="pt-4 flex-1 max-h-[520px] overflow-y-auto scrollablerow">
                    {side.data?.error ? (
                      <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3.5 text-sm text-destructive flex items-start gap-2.5">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold">Provider Error</div>
                          <p className="text-xs mt-1">{side.data.error}</p>
                        </div>
                      </div>
                    ) : (
                      <ReactMarkdown
                        rehypePlugins={[rehypeHighlight]}
                        components={markdownComponents}
                      >
                        {side.data?.text || '_Empty response._'}
                      </ReactMarkdown>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Preference Voting Bar */}
          <Card className="bg-gradient-to-r from-sky-500/5 via-background to-fuchsia-500/5">
            <CardContent className="py-4 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Award className="w-5 h-5 text-amber-500" />
                <div>
                  <div className="text-sm font-semibold">
                    {votedWinner ? 'Vote Recorded on Leaderboard!' : 'Which response is better?'}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Your preference updates the live Arena Win-Rate Leaderboard below.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant={votedWinner === 'left' ? 'default' : 'outline'}
                  disabled={Boolean(votedWinner)}
                  onClick={() => handleVote('left')}
                  className="gap-1.5"
                >
                  <Trophy className="w-4 h-4 text-sky-500" />
                  Left Wins
                </Button>
                <Button
                  variant={votedWinner === 'tie' ? 'default' : 'outline'}
                  disabled={Boolean(votedWinner)}
                  onClick={() => handleVote('tie')}
                  className="gap-1.5"
                >
                  <Scale className="w-4 h-4 text-amber-500" />
                  Tie
                </Button>
                <Button
                  variant={votedWinner === 'right' ? 'default' : 'outline'}
                  disabled={Boolean(votedWinner)}
                  onClick={() => handleVote('right')}
                  className="gap-1.5"
                >
                  <Trophy className="w-4 h-4 text-fuchsia-500" />
                  Right Wins
                </Button>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* Live Arena Win-Rate Leaderboard */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Flame className="w-5 h-5 text-amber-500" />
            Arena Win-Rate Leaderboard
          </CardTitle>
          <CardDescription>
            Aggregated head-to-head human preference scores and average response latencies across your evaluations.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {leaderboard.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground border border-dashed rounded-xl">
              No votes cast yet. Run a comparison above and vote for the best response to populate the leaderboard.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-xs text-muted-foreground text-left">
                      <th className="py-2.5 pr-3">Rank</th>
                      <th className="py-2.5 pr-3">Model / Persona</th>
                      <th className="py-2.5 pr-3">Win Rate</th>
                      <th className="py-2.5 pr-3">W / L / T</th>
                      <th className="py-2.5 pr-3">Matches</th>
                      <th className="py-2.5 text-right">Avg Latency</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaderboard.map((row, idx) => (
                      <tr key={row.model} className="border-b last:border-0">
                        <td className="py-3 pr-3 font-bold">
                          <span
                            className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs ${
                              idx === 0
                                ? 'bg-amber-500/20 text-amber-500'
                                : idx === 1
                                ? 'bg-slate-400/20 text-slate-400'
                                : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            {idx + 1}
                          </span>
                        </td>
                        <td className="py-3 pr-3 font-medium">{row.model}</td>
                        <td className="py-3 pr-3 min-w-[160px]">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                              <div
                                className="h-full rounded-full bg-emerald-500 transition-all"
                                style={{ width: `${row.winRate}%` }}
                              />
                            </div>
                            <span className="text-xs font-semibold w-9 text-right">
                              {row.winRate}%
                            </span>
                          </div>
                        </td>
                        <td className="py-3 pr-3 text-xs text-muted-foreground">
                          <span className="text-emerald-500 font-semibold">{row.wins}W</span> /{' '}
                          <span className="text-rose-500 font-semibold">{row.losses}L</span> /{' '}
                          <span>{row.ties}T</span>
                        </td>
                        <td className="py-3 pr-3 text-xs">{row.matches}</td>
                        <td className="py-3 text-right text-xs font-mono text-muted-foreground">
                          {row.avgMs} ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Recent Matchups */}
              <div className="pt-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                  Recent Matchups
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {votes.slice(0, 6).map((v) => (
                    <div
                      key={v.id}
                      className="rounded-lg border bg-background/60 p-2.5 text-xs flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium truncate">
                          {v.leftModel} <span className="text-muted-foreground">vs</span> {v.rightModel}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 font-semibold shrink-0">
                          {v.winner === 'tie'
                            ? 'Tie'
                            : v.winner === 'left'
                            ? `${v.leftModel} won`
                            : `${v.rightModel} won`}
                        </span>
                      </div>
                      <p className="text-muted-foreground line-clamp-1">{v.prompt}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

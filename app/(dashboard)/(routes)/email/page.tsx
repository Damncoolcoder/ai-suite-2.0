'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  History,
  Loader2,
  Mail,
  MailPlus,
  Send,
  Sparkles,
  Trash2,
  UserRound,
  X,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useAIWorkspace } from '@/components/theme-provider';
import { getByokHeaders } from '@/lib/byok';
import { recordUsageEvent, uid } from '@/lib/storage';
import EmailPopup from '@/components/emailPopup';

type EmailTone =
  | 'Professional'
  | 'Warm & Friendly'
  | 'Executive Concise'
  | 'Persuasive'
  | 'Academic / Research';

type EmailLength = 'Short' | 'Medium' | 'Detailed';

interface EmailDraftRecord {
  id: string;
  prompt: string;
  recipient: string;
  tone: EmailTone;
  length: EmailLength;
  subject: string;
  body: string;
  followUpIdeas: string[];
  provider?: string;
  model?: string;
  latencyMs?: number;
  createdAt: number;
}

const TONES: EmailTone[] = [
  'Professional',
  'Warm & Friendly',
  'Executive Concise',
  'Persuasive',
  'Academic / Research',
];

const LENGTHS: EmailLength[] = ['Short', 'Medium', 'Detailed'];

const STARTER_BRIEFS = [
  {
    label: 'MS Research Outreach',
    tone: 'Academic / Research' as EmailTone,
    recipient: 'Dr. Elena Rostova, AI Systems Lab',
    prompt:
      'Express genuine interest in her lab’s LLM inference and RAG evaluation research, mention my hands-on full-stack AI engineering work, and ask about MS research assistantship openings for next semester.',
  },
  {
    label: 'Interview Follow-Up',
    tone: 'Warm & Friendly' as EmailTone,
    recipient: 'Hiring Manager, Platform Engineering',
    prompt:
      'Thank the engineering panel for the technical interview, briefly reinforce my enthusiasm for the distributed systems roadmap we discussed, and share a link placeholder to my GitHub demo.',
  },
  {
    label: 'Executive Project Update',
    tone: 'Executive Concise' as EmailTone,
    recipient: 'VP of Product',
    prompt:
      'Deliver a crisp weekly milestone update: AI Suite 2.0 streaming & RAG modules shipped ahead of schedule, P95 latency dropped 55%, next week focuses on QA and launch telemetry.',
  },
  {
    label: 'Sick Leave Request',
    tone: 'Professional' as EmailTone,
    recipient: 'Professor / Academic Advisor',
    prompt:
      'Politely request a 2-day medical leave from classes due to flu, note that I will review lecture recordings and submit this week’s lab assignment by Friday.',
  },
];

export default function EmailComposerStudioPage() {
  const { selectedModel } = useAIWorkspace();

  const [tone, setTone] = useState<EmailTone>('Professional');
  const [length, setLength] = useState<EmailLength>('Medium');
  const [recipient, setRecipient] = useState<string>('');
  const [prompt, setPrompt] = useState<string>('');

  const [subject, setSubject] = useState<string>('');
  const [body, setBody] = useState<string>('');
  const [followUpIdeas, setFollowUpIdeas] = useState<string[]>([]);
  const [meta, setMeta] = useState<{
    provider?: string;
    model?: string;
    latencyMs?: number;
  } | null>(null);

  const [drafts, setDrafts] = useState<EmailDraftRecord[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState<boolean>(false);

  // SMTP modal state reusing existing EmailPopup
  const [smtpOpen, setSmtpOpen] = useState<boolean>(false);
  const [smtpPassword, setSmtpPassword] = useState<string>('');
  const [smtpSentLog, setSmtpSentLog] = useState<{ by: string; content: string }[]>([]);

  const initialQueryHandledRef = useRef<boolean>(false);

  const wordCount = useMemo(() => {
    const trimmed = body.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [body]);

  const mailtoHref = useMemo(() => {
    const emailMatch = recipient.match(/[^\s@]+@[^\s@]+\.[^\s@]+/);
    const toAddr = emailMatch ? emailMatch[0] : '';
    const params = new URLSearchParams();
    if (subject.trim()) params.set('subject', subject.trim());
    if (body.trim()) params.set('body', body.trim());
    const qs = params.toString().replace(/\+/g, '%20');
    return `mailto:${toAddr}${qs ? `?${qs}` : ''}`;
  }, [recipient, subject, body]);

  const generateEmail = useCallback(
    async (overridePrompt?: string, overrideTone?: EmailTone, overrideRecipient?: string) => {
      const targetPrompt = (overridePrompt ?? prompt).trim();
      const targetTone = overrideTone ?? tone;
      const targetRecipient = (overrideRecipient ?? recipient).trim();

      if (!targetPrompt || isGenerating) return;

      if (overridePrompt !== undefined) setPrompt(targetPrompt);
      if (overrideTone !== undefined) setTone(targetTone);
      if (overrideRecipient !== undefined) setRecipient(targetRecipient);

      setErrorBanner(null);
      setIsGenerating(true);
      const startedAt = performance.now();

      try {
        const res = await fetch('/api/v2/email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getByokHeaders() },
          body: JSON.stringify({
            prompt: targetPrompt,
            tone: targetTone,
            length,
            recipient: targetRecipient,
            provider: selectedModel.provider,
            model: selectedModel.model,
          }),
        });

        const data = (await res.json()) as {
          subject?: string;
          body?: string;
          followUpIdeas?: string[];
          provider?: string;
          model?: string;
          latencyMs?: number;
          error?: string;
        };

        if (!res.ok || data.error) {
          throw new Error(data.error || `Email generation failed (${res.status})`);
        }

        const nextSubject = data.subject || 'Following Up';
        const nextBody = data.body || '';
        const nextFollowUps = Array.isArray(data.followUpIdeas) ? data.followUpIdeas : [];
        const provider = data.provider || selectedModel.provider;
        const model = data.model || selectedModel.model;
        const latencyMs = data.latencyMs ?? Math.round(performance.now() - startedAt);

        setSubject(nextSubject);
        setBody(nextBody);
        setFollowUpIdeas(nextFollowUps);
        setMeta({ provider, model, latencyMs });

        const record: EmailDraftRecord = {
          id: uid('eml'),
          prompt: targetPrompt,
          recipient: targetRecipient,
          tone: targetTone,
          length,
          subject: nextSubject,
          body: nextBody,
          followUpIdeas: nextFollowUps,
          provider,
          model,
          latencyMs,
          createdAt: Date.now(),
        };

        setDrafts((prev) => [record, ...prev].slice(0, 20));
        setActiveDraftId(record.id);

        recordUsageEvent({
          tool: 'email',
          provider,
          model,
          latencyMs,
          promptChars: targetPrompt.length,
          responseChars: nextSubject.length + nextBody.length,
        });
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Unable to reach /api/v2/email');
      } finally {
        setIsGenerating(false);
      }
    },
    [prompt, tone, recipient, length, isGenerating, selectedModel]
  );

  // Support ?q= URL parameter safely
  useEffect(() => {
    if (initialQueryHandledRef.current || typeof window === 'undefined') return;
    const q = new URLSearchParams(window.location.search).get('q')?.trim();
    if (q) {
      initialQueryHandledRef.current = true;
      window.history.replaceState({}, '', window.location.pathname);
      void generateEmail(q);
    }
  }, [generateEmail]);

  const handleSelectDraft = (draft: EmailDraftRecord) => {
    setActiveDraftId(draft.id);
    setPrompt(draft.prompt);
    setRecipient(draft.recipient);
    setTone(draft.tone);
    setLength(draft.length);
    setSubject(draft.subject);
    setBody(draft.body);
    setFollowUpIdeas(draft.followUpIdeas);
    setMeta({
      provider: draft.provider,
      model: draft.model,
      latencyMs: draft.latencyMs,
    });
  };

  const handleCopySubjectAndBody = async () => {
    const combined = `Subject: ${subject}\n\n${body}`;
    try {
      await navigator.clipboard.writeText(combined);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleFollowUpClick = (idea: string) => {
    const followUpPrompt = `Write a polite follow-up email building on the previous email ("${subject}") with this focus: ${idea}`;
    void generateEmail(followUpPrompt);
  };

  return (
    <div className="flex min-h-[calc(100vh-4rem)] w-full flex-col border-t border-border bg-background">
      {/* Studio Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card/40 px-6 py-3 backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/15 text-rose-500">
            <MailPlus className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold leading-tight">Email Composer 2.0</h1>
            <p className="text-xs text-muted-foreground">
              Tone-calibrated drafting · Follow-up strategy · Mail client &amp; SMTP delivery
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-xs font-medium text-rose-600 dark:text-rose-300">
          <Zap className="h-3.5 w-3.5" />
          {selectedModel.label}
        </span>
      </header>

      {errorBanner && (
        <div className="mx-6 mt-4 flex items-center justify-between rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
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

      {/* Main Two-Column Composer Workspace */}
      <div className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 p-6 lg:grid-cols-12">
        {/* Left Column: Controls, Brief & Draft History */}
        <div className="flex flex-col gap-5 lg:col-span-5">
          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-4">
            {/* Tone Selector */}
            <div>
              <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Tone
              </label>
              <div className="flex flex-wrap gap-1.5">
                {TONES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTone(t)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer',
                      tone === t
                        ? 'border-rose-500 bg-rose-500 text-white shadow-xs'
                        : 'border-border bg-background text-muted-foreground hover:border-rose-500/40 hover:text-foreground'
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {/* Length Selector */}
            <div>
              <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Length
              </label>
              <div className="grid grid-cols-3 gap-2">
                {LENGTHS.map((len) => (
                  <button
                    key={len}
                    type="button"
                    onClick={() => setLength(len)}
                    className={cn(
                      'rounded-lg border py-1.5 text-xs font-medium transition cursor-pointer',
                      length === len
                        ? 'border-rose-500/60 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {len}
                  </button>
                ))}
              </div>
            </div>

            {/* Recipient / Context */}
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <UserRound className="h-3.5 w-3.5" />
                Recipient / Context (Optional)
              </label>
              <Input
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="e.g., Dr. Sarah Chen (schen@stanford.edu) — ML Lab Director"
                className="text-sm"
              />
            </div>

            {/* Prompt Input */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                What should this email accomplish?
              </label>
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe your goal, key points to mention, and desired call to action..."
                className="w-full resize-none rounded-xl border border-border bg-background p-3 text-sm outline-none transition focus:border-rose-500/60 focus:ring-2 focus:ring-rose-500/15"
              />
            </div>

            <Button
              type="button"
              disabled={isGenerating || !prompt.trim()}
              onClick={() => void generateEmail()}
              className="h-10 w-full gap-2 rounded-xl bg-rose-600 text-white hover:bg-rose-500 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Drafting Email...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Generate Email Draft
                </>
              )}
            </Button>

            {/* Quick Starter Templates */}
            <div className="pt-1">
              <p className="mb-2 text-[11px] font-medium text-muted-foreground">Quick Starters:</p>
              <div className="flex flex-wrap gap-1.5">
                {STARTER_BRIEFS.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    disabled={isGenerating}
                    onClick={() => void generateEmail(s.prompt, s.tone, s.recipient)}
                    className="rounded-lg border border-border bg-muted/50 px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition hover:border-rose-500/40 hover:text-foreground cursor-pointer"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Draft History */}
          {drafts.length > 0 && (
            <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
              <div className="mb-2.5 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <History className="h-3.5 w-3.5" />
                  Session Drafts ({drafts.length})
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDrafts([]);
                    setActiveDraftId(null);
                  }}
                  className="text-[11px] text-muted-foreground hover:text-destructive cursor-pointer"
                >
                  Clear
                </button>
              </div>
              <div className="max-h-56 space-y-1.5 overflow-y-auto scrollablerow">
                {drafts.map((d) => (
                  <div
                    key={d.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelectDraft(d)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') handleSelectDraft(d);
                    }}
                    className={cn(
                      'group flex items-start justify-between gap-2 rounded-xl border p-2.5 text-left transition cursor-pointer',
                      activeDraftId === d.id
                        ? 'border-rose-500/40 bg-rose-500/10'
                        : 'border-border bg-background/60 hover:bg-muted/60'
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold">{d.subject}</p>
                      <div className="mt-1 flex items-center gap-2 text-[10px] text-muted-foreground">
                        <span className="rounded bg-muted px-1.5 py-0.5">{d.tone}</span>
                        <span>{d.length}</span>
                        <span className="inline-flex items-center gap-0.5">
                          <Clock className="h-2.5 w-2.5" />
                          {new Date(d.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDrafts((prev) => prev.filter((item) => item.id !== d.id));
                      }}
                      className="rounded p-1 text-muted-foreground opacity-0 transition hover:text-destructive group-hover:opacity-100 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Live Editable Subject, Body & Follow-up Ideas */}
        <div className="flex flex-col gap-5 lg:col-span-7">
          <div className="flex flex-1 flex-col rounded-2xl border border-border bg-card shadow-xs">
            {/* Editor Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-rose-500" />
                <span className="text-sm font-semibold">Editable Draft</span>
                {wordCount > 0 && (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                    {wordCount} words
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {meta?.provider && (
                  <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[10px] uppercase text-muted-foreground">
                    {meta.provider}
                  </span>
                )}
                {meta?.model && (
                  <span className="rounded-full bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] text-rose-600 dark:text-rose-300">
                    {meta.model}
                  </span>
                )}
                {typeof meta?.latencyMs === 'number' && meta.latencyMs > 0 && (
                  <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                    {(meta.latencyMs / 1000).toFixed(2)}s
                  </span>
                )}
              </div>
            </div>

            {!subject && !body && !isGenerating ? (
              <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-orange-500 text-white shadow-lg shadow-rose-500/20">
                  <MailPlus className="h-7 w-7" />
                </div>
                <h2 className="text-xl font-bold tracking-tight">Ready to draft your next email</h2>
                <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
                  Choose a tone and length on the left, enter your goal, and get an editable subject
                  line, body, and smart follow-up suggestions.
                </p>
              </div>
            ) : (
              <div className="flex flex-1 flex-col gap-4 p-5">
                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Subject Line
                  </label>
                  <Input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Email subject..."
                    className="font-medium"
                  />
                </div>

                <div className="flex flex-1 flex-col">
                  <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Email Body
                  </label>
                  <textarea
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="Generated email body will appear here..."
                    className="min-h-[280px] flex-1 resize-y rounded-xl border border-border bg-background p-4 text-sm leading-7 outline-none transition focus:border-rose-500/60 focus:ring-2 focus:ring-rose-500/15"
                  />
                </div>

                {/* Delivery Action Bar */}
                <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!subject && !body}
                    onClick={() => void handleCopySubjectAndBody()}
                    className="gap-1.5 cursor-pointer"
                  >
                    {copiedAll ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedAll ? 'Copied Subject + Body' : 'Copy Subject + Body'}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    asChild
                    className={cn(!subject && !body && 'pointer-events-none opacity-50')}
                  >
                    <a href={mailtoHref} className="inline-flex items-center gap-1.5">
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open in Mail Client
                    </a>
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    disabled={!body.trim()}
                    onClick={() => setSmtpOpen(true)}
                    className="ml-auto gap-1.5 bg-rose-600 text-white hover:bg-rose-500 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Send via SMTP
                  </Button>
                </div>

                {/* Follow-Up Ideas Chips */}
                {followUpIdeas.length > 0 && (
                  <div className="rounded-xl border border-border bg-muted/35 p-3.5">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Suggested Follow-Up Ideas (Click to Draft)
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {followUpIdeas.map((idea, idx) => (
                        <button
                          key={idx}
                          type="button"
                          disabled={isGenerating}
                          onClick={() => handleFollowUpClick(idea)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-background px-3 py-1 text-xs font-medium text-foreground transition hover:border-rose-500 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-300 disabled:opacity-50 cursor-pointer"
                        >
                          <Sparkles className="h-3 w-3 text-rose-500" />
                          {idea}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {smtpSentLog.length > 0 && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-600 dark:text-emerald-400">
                    SMTP email dispatch recorded in this session ({Math.ceil(smtpSentLog.length / 2)} sent).
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Existing SMTP Delivery Modal */}
      <EmailPopup
        open={smtpOpen}
        setOpen={setSmtpOpen}
        content={body}
        password={smtpPassword}
        setPassword={setSmtpPassword}
        setContent={setBody}
        setMessages={setSmtpSentLog}
        prompt={prompt}
        initialSubject={subject}
        initialTo={recipient}
      />
    </div>
  );
}

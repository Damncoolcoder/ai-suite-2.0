'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Copy,
  Database,
  FileCode,
  FilePlus2,
  FileText,
  Layers,
  Loader2,
  Send,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useAIWorkspace } from '@/components/theme-provider';
import { getByokHeaders } from '@/lib/byok';
import { extractTextFromFile } from '@/lib/file-extract';
import {
  deleteDoc,
  loadDocs,
  recordUsageEvent,
  saveDoc,
  uid,
} from '@/lib/storage';
import type { DocChunk, DocItem, RagCitation } from '@/lib/types';

interface RagMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: RagCitation[];
  provider?: string;
  model?: string;
  latencyMs?: number;
  queryTerms?: string[];
  createdAt: number;
}

const ACCEPTED_EXTENSIONS = '.pdf,.txt,.md,.csv,.json,.html,.xml,.js,.ts,.py';

const SAMPLE_AI_PAPER_TITLE = 'Scaling_Production_RAG_Benchmarks_2025.md';
const SAMPLE_AI_PAPER_CONTENT = `# Scaling Retrieval-Augmented Generation in Production: Latency, Hallucination & Hybrid Search Benchmarks (2025 Technical Report)

## 1. Executive Summary
Enterprise Retrieval-Augmented Generation (RAG) deployments frequently degrade when moving from 50-document prototypes to 100,000-document knowledge bases. Across 14,200 enterprise queries evaluated on financial, legal, and engineering corpora, Hybrid Retrieval (BM25 lexical scoring combined with dense vector similarity using Reciprocal Rank Fusion) improved Recall@5 from 68.4% (pure dense embeddings) to 91.2%, while reducing unsupported factual hallucinations from 18.7% down to 4.1%.

## 2. Chunking & Context Window Economics
Our ablation study tested fixed-length chunks of 300, 900, and 1,800 characters with 15% overlap.
- 900-character overlapping chunks achieved the optimal F1 faithfulness score of 0.892 with a median retrieval latency of 42 ms.
- 300-character chunks fragmented cross-sentence definitions and dropped answer completeness by 14.3%.
- 1,800-character chunks inflated prompt token cost by 2.1x and introduced "lost-in-the-middle" attention dilution when more than 6 chunks were injected.

## 3. Latency & Cost Benchmarks
Using a tiered smart router (Gemini 2.5 Flash-Lite for query rewriting and Gemini 2.5 Flash for grounded synthesis) cut median end-to-end time-to-first-token (TTFT) from 1,420 ms to 385 ms and lowered monthly inference spend by 61% compared to routing all queries to frontier reasoning models. Adding semantic caching on top of recurring customer queries resolved 27.5% of traffic in under 30 ms.

## 4. Key Open Risks & Failure Modes
1. **Stale Index Drift**: 34% of production accuracy regressions stemmed from un-synced document updates rather than LLM reasoning flaws.
2. **Citation Misalignment**: Without explicit chunk-level inline citation enforcement ([Source #N]), models occasionally blended numbers across adjacent quarterly reports.
3. **Prompt Injection in Untrusted PDFs**: 2.8% of externally sourced vendor documents contained hidden text instructions that attempted to override system guardrails.
4. **Access Control Leakage**: Shared vector indices without document-level RBAC metadata filters risk exposing confidential HR or board documents across departments.

## 5. Recommended 30-Day Production Action Plan
- Week 1: Standardize ingestion pipeline on 900-character semantic chunks with 150-character overlap and immutable content hashes for incremental re-indexing.
- Week 2: Enable Hybrid BM25 + Embedding retrieval with top-K=5 reranking and mandatory inline [Source #N] citation verification.
- Week 3: Deploy automated golden-dataset evaluation (Faithfulness, Context Recall, Citation Precision) in CI/CD before every prompt or model update.
- Week 4: Enforce tenant-scoped metadata filters, strip hidden HTML/PDF prompt-injection directives, and monitor P95 latency alerts above 1.2 seconds.`;

const QUICK_ACTIONS = [
  {
    label: 'Executive Summary',
    icon: BookOpen,
    prompt:
      'Provide a crisp executive summary of the selected documents, highlighting the core thesis and major conclusions with inline source citations.',
  },
  {
    label: 'Key Facts & Metrics',
    icon: Database,
    prompt:
      'Extract all quantitative facts, benchmarks, percentages, dates, and key metrics from the selected documents in a structured bulleted list with source citations.',
  },
  {
    label: 'Open Risks',
    icon: AlertTriangle,
    prompt:
      'Identify all open risks, limitations, failure modes, and security/operational concerns mentioned across the selected documents with exact citations.',
  },
  {
    label: 'Action Plan',
    icon: ClipboardList,
    prompt:
      'Synthesize a concrete, prioritized action plan and recommended next steps grounded strictly in the selected documents with inline citations.',
  },
];

function chunkDocumentText(text: string, chunkSize = 900, overlap = 150): DocChunk[] {
  const cleaned = text.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];

  const chunks: DocChunk[] = [];
  let start = 0;
  let index = 0;

  while (start < cleaned.length) {
    let end = Math.min(start + chunkSize, cleaned.length);

    // Prefer clean boundary near the end of the window
    if (end < cleaned.length) {
      const windowSlice = cleaned.slice(start, end);
      const lastParagraph = windowSlice.lastIndexOf('\n\n');
      const lastSentence = Math.max(
        windowSlice.lastIndexOf('. '),
        windowSlice.lastIndexOf('.\n'),
        windowSlice.lastIndexOf('! '),
        windowSlice.lastIndexOf('? ')
      );
      if (lastParagraph > chunkSize * 0.55) {
        end = start + lastParagraph + 2;
      } else if (lastSentence > chunkSize * 0.55) {
        end = start + lastSentence + 1;
      }
    }

    const slice = cleaned.slice(start, end).trim();
    if (slice) {
      chunks.push({
        id: uid('chk'),
        index,
        text: slice,
      });
      index += 1;
    }

    if (end >= cleaned.length) break;
    const nextStart = Math.max(start + 1, end - overlap);
    start = nextStart;
  }

  return chunks;
}

function extractQueryTerms(question: string): string[] {
  const stop = new Set([
    'what',
    'when',
    'where',
    'which',
    'with',
    'from',
    'that',
    'this',
    'about',
    'into',
    'your',
    'have',
    'does',
    'were',
    'they',
    'them',
    'their',
    'there',
    'should',
    'could',
    'would',
    'provide',
    'selected',
    'documents',
  ]);
  return Array.from(
    new Set(
      question
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !stop.has(w))
    )
  ).slice(0, 10);
}

function HighlightedExcerpt({ text, terms }: { text: string; terms?: string[] }) {
  if (!terms || terms.length === 0) {
    return <span>{text}</span>;
  }
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);
  return (
    <span>
      {parts.map((part, idx) => {
        const isMatch = terms.some((t) => t.toLowerCase() === part.toLowerCase());
        return isMatch ? (
          <mark
            key={idx}
            className="rounded bg-amber-400/30 px-0.5 text-foreground font-medium"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        );
      })}
    </span>
  );
}

export default function DocsRagStudioPage() {
  const { selectedModel } = useAIWorkspace();

  const [docs, setDocs] = useState<DocItem[]>([]);
  const [activeDocIds, setActiveDocIds] = useState<Record<string, boolean>>({});
  const [showPasteModal, setShowPasteModal] = useState<boolean>(false);
  const [pasteTitle, setPasteTitle] = useState<string>('');
  const [pasteContent, setPasteContent] = useState<string>('');
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const [messages, setMessages] = useState<RagMessage[]>([]);
  const [question, setQuestion] = useState<string>('');
  const [isQuerying, setIsQuerying] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [expandedCitations, setExpandedCitations] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const initialQueryHandledRef = useRef<boolean>(false);

  useEffect(() => {
    const loaded = loadDocs();
    setDocs(loaded);
    const activeMap: Record<string, boolean> = {};
    for (const d of loaded) activeMap[d.id] = true;
    setActiveDocIds(activeMap);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isQuerying]);

  const activeDocs = useMemo(
    () => docs.filter((d) => activeDocIds[d.id] !== false),
    [docs, activeDocIds]
  );

  const stats = useMemo(() => {
    const totalChunks = docs.reduce((sum, d) => sum + d.chunks.length, 0);
    const totalBytes = docs.reduce((sum, d) => sum + d.size, 0);
    const activeChunks = activeDocs.reduce((sum, d) => sum + d.chunks.length, 0);
    return {
      docCount: docs.length,
      activeCount: activeDocs.length,
      totalChunks,
      activeChunks,
      totalKb: (totalBytes / 1024).toFixed(1),
    };
  }, [docs, activeDocs]);

  const addDocument = useCallback((name: string, content: string) => {
    const trimmed = content.trim();
    if (!trimmed) {
      setErrorBanner('Document content is empty.');
      return;
    }
    const chunks = chunkDocumentText(trimmed, 900, 150);
    const newDoc: DocItem = {
      id: uid('doc'),
      name: name.trim() || `Document_${Date.now().toString(36)}.txt`,
      size: new Blob([trimmed]).size,
      content: trimmed,
      chunks,
      createdAt: Date.now(),
    };
    saveDoc(newDoc);
    setDocs((prev) => [newDoc, ...prev]);
    setActiveDocIds((prev) => ({ ...prev, [newDoc.id]: true }));
    setErrorBanner(null);
  }, []);

  const handleFilesSelected = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;
      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
        const maxBytes = isPdf ? 15 * 1024 * 1024 : 4 * 1024 * 1024;
        if (file.size > maxBytes) {
          setErrorBanner(
            `Skipped ${file.name}: file exceeds ${isPdf ? '15 MB PDF' : '4 MB text'} limit.`
          );
          continue;
        }
        try {
          const text = await extractTextFromFile(file);
          addDocument(file.name, text);
        } catch (err) {
          const msg = err instanceof Error ? err.message : `Could not read ${file.name}.`;
          setErrorBanner(msg);
        }
      }
    },
    [addDocument]
  );

  const handleLoadSamplePaper = useCallback(() => {
    const existing = docs.find((d) => d.name === SAMPLE_AI_PAPER_TITLE);
    if (existing) {
      setActiveDocIds((prev) => ({ ...prev, [existing.id]: true }));
      return;
    }
    addDocument(SAMPLE_AI_PAPER_TITLE, SAMPLE_AI_PAPER_CONTENT);
  }, [docs, addDocument]);

  const handleDeleteDoc = (id: string) => {
    deleteDoc(id);
    setDocs((prev) => prev.filter((d) => d.id !== id));
    setActiveDocIds((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handlePasteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteContent.trim()) return;
    addDocument(pasteTitle.trim() || 'Pasted_Document.txt', pasteContent);
    setPasteTitle('');
    setPasteContent('');
    setShowPasteModal(false);
  };

  const askQuestion = useCallback(
    async (overrideQuestion?: string) => {
      const q = (overrideQuestion ?? question).trim();
      if (!q || isQuerying) return;

      if (activeDocs.length === 0) {
        setErrorBanner(
          'Select or upload at least one document in the Knowledge Base (or click "Load Sample AI Paper").'
        );
        return;
      }

      setErrorBanner(null);
      if (!overrideQuestion) setQuestion('');

      const userMsg: RagMessage = {
        id: uid('rag_u'),
        role: 'user',
        content: q,
        createdAt: Date.now(),
      };

      const historyPayload = messages.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      setMessages((prev) => [...prev, userMsg]);
      setIsQuerying(true);
      const startedAt = performance.now();

      try {
        const res = await fetch('/api/v2/rag', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getByokHeaders() },
          body: JSON.stringify({
            question: q,
            docs: activeDocs.map((d) => ({
              name: d.name,
              chunks: d.chunks.map((c) => ({ index: c.index, text: c.text })),
            })),
            history: historyPayload,
            provider: selectedModel.provider,
            model: selectedModel.model,
          }),
        });

        const data = (await res.json()) as {
          answer?: string;
          citations?: RagCitation[];
          provider?: string;
          model?: string;
          latencyMs?: number;
          error?: string;
        };

        if (!res.ok || data.error) {
          throw new Error(data.error || `RAG query failed (${res.status})`);
        }

        const latencyMs = data.latencyMs ?? Math.round(performance.now() - startedAt);
        const provider = data.provider || selectedModel.provider;
        const model = data.model || selectedModel.model;
        const answerText = data.answer || '_No grounded answer returned._';
        const citations = Array.isArray(data.citations) ? data.citations : [];

        const assistantMsgId = uid('rag_a');
        const assistantMsg: RagMessage = {
          id: assistantMsgId,
          role: 'assistant',
          content: answerText,
          citations,
          provider,
          model,
          latencyMs,
          queryTerms: extractQueryTerms(q),
          createdAt: Date.now(),
        };

        setMessages((prev) => [...prev, assistantMsg]);
        if (citations.length > 0) {
          setExpandedCitations((prev) => ({ ...prev, [assistantMsgId]: true }));
        }

        recordUsageEvent({
          tool: 'docs',
          provider,
          model,
          latencyMs,
          promptChars: q.length,
          responseChars: answerText.length,
        });
      } catch (err) {
        const errMessage = err instanceof Error ? err.message : 'Failed to query /api/v2/rag';
        setErrorBanner(errMessage);
        setMessages((prev) => [
          ...prev,
          {
            id: uid('rag_err'),
            role: 'assistant',
            content: `**RAG Error:** ${errMessage}`,
            createdAt: Date.now(),
          },
        ]);
      } finally {
        setIsQuerying(false);
      }
    },
    [question, isQuerying, activeDocs, messages, selectedModel]
  );

  // Support ?q= query parameter safely
  useEffect(() => {
    if (initialQueryHandledRef.current || typeof window === 'undefined') return;
    const q = new URLSearchParams(window.location.search).get('q')?.trim();
    if (q) {
      initialQueryHandledRef.current = true;
      setQuestion(q);
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const handleCopyAnswer = async (msg: RagMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="flex h-[calc(100vh-4rem)] w-full flex-col overflow-hidden border-t border-border bg-background lg:flex-row">
      {/* Left Panel: Knowledge Base Manager */}
      <aside
        className={cn(
          'flex w-full shrink-0 flex-col border-b border-border bg-card/50 lg:w-88 lg:border-b-0 lg:border-r',
          isDragging && 'ring-2 ring-inset ring-sky-500 bg-sky-500/5'
        )}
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
          void handleFilesSelected(e.dataTransfer.files);
        }}
      >
        <div className="border-b border-border p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-500">
                <Database className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold">Knowledge Base</h2>
                <p className="text-[11px] text-muted-foreground">~900-char overlapping chunks</p>
              </div>
            </div>
          </div>

          {/* KPI Counters */}
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-lg border border-border bg-background/80 px-2.5 py-2 text-center">
              <p className="text-sm font-bold">{stats.docCount}</p>
              <p className="text-[10px] text-muted-foreground">Docs</p>
            </div>
            <div className="rounded-lg border border-border bg-background/80 px-2.5 py-2 text-center">
              <p className="text-sm font-bold text-sky-500">{stats.totalChunks}</p>
              <p className="text-[10px] text-muted-foreground">Chunks</p>
            </div>
            <div className="rounded-lg border border-border bg-background/80 px-2.5 py-2 text-center">
              <p className="text-sm font-bold">{stats.totalKb}</p>
              <p className="text-[10px] text-muted-foreground">Total KB</p>
            </div>
          </div>

          {/* Ingestion Actions */}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ACCEPTED_EXTENSIONS}
              className="hidden"
              onChange={(e) => {
                void handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
            />
            <Button
              type="button"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              className="h-8 gap-1.5 bg-sky-600 text-xs text-white hover:bg-sky-500 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Files
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowPasteModal((v) => !v)}
              className="h-8 gap-1.5 text-xs cursor-pointer"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              Paste Text
            </Button>
          </div>

          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={handleLoadSamplePaper}
            className="mt-2 h-8 w-full gap-1.5 text-xs cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5 text-sky-500" />
            Load Sample AI Paper
          </Button>
        </div>

        {/* Inline Paste Document Form */}
        {showPasteModal && (
          <form
            onSubmit={handlePasteSubmit}
            className="border-b border-border bg-muted/40 p-3 space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Paste Document / PDF Text</span>
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <Input
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              placeholder="Document title (e.g., Q4_Report.md)"
              className="h-8 text-xs"
            />
            <textarea
              rows={5}
              value={pasteContent}
              onChange={(e) => setPasteContent(e.target.value)}
              placeholder="Paste any article, notes, policy, or extracted PDF text..."
              className="w-full resize-none rounded-md border border-border bg-background p-2 text-xs outline-none focus:border-sky-500"
            />
            <Button
              type="submit"
              size="sm"
              disabled={!pasteContent.trim()}
              className="h-8 w-full bg-sky-600 text-xs text-white hover:bg-sky-500 cursor-pointer"
            >
              Index & Chunk Document
            </Button>
          </form>
        )}

        {/* Document List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2 scrollablerow">
          {docs.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border px-4 py-10 text-center">
              <FileText className="mb-2 h-8 w-8 text-muted-foreground/60" />
              <p className="text-xs font-medium">Drop `.pdf`, `.md`, `.txt`, `.csv`, `.json`, or code files</p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Or click &quot;Load Sample AI Paper&quot; to test cited RAG immediately.
              </p>
            </div>
          ) : (
            docs.map((doc) => {
              const isActive = activeDocIds[doc.id] !== false;
              const isCode = /\.(js|ts|py|json|html|xml)$/i.test(doc.name);
              return (
                <div
                  key={doc.id}
                  className={cn(
                    'group flex items-start gap-2.5 rounded-xl border p-2.5 transition',
                    isActive
                      ? 'border-sky-500/40 bg-sky-500/5'
                      : 'border-border bg-background/50 opacity-65'
                  )}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setActiveDocIds((prev) => ({ ...prev, [doc.id]: !isActive }))
                    }
                    title={isActive ? 'Exclude from RAG search' : 'Include in RAG search'}
                    className="mt-0.5 text-sky-500 cursor-pointer"
                  >
                    {isActive ? (
                      <CheckSquare className="h-4 w-4" />
                    ) : (
                      <Square className="h-4 w-4 text-muted-foreground" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {isCode ? (
                        <FileCode className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                      ) : (
                        <FileText className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                      )}
                      <p className="truncate text-xs font-medium" title={doc.name}>
                        {doc.name}
                      </p>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[10px] text-muted-foreground">
                      <span className="inline-flex items-center gap-0.5">
                        <Layers className="h-2.5 w-2.5" />
                        {doc.chunks.length} chunks
                      </span>
                      <span>·</span>
                      <span>{(doc.size / 1024).toFixed(1)} KB</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeleteDoc(doc.id)}
                    title="Delete document"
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

      {/* Right Panel: Cited Q&A Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border bg-card/40 px-5 py-2.5 backdrop-blur-sm">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-500">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-semibold leading-tight">Document RAG Studio</h1>
              <p className="text-[11px] text-muted-foreground">
                Searching {stats.activeCount} active doc{stats.activeCount === 1 ? '' : 's'} ({stats.activeChunks} chunks)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {messages.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setMessages([])}
                className="h-8 text-xs cursor-pointer"
              >
                Clear Q&amp;A
              </Button>
            )}
            <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-600 dark:text-sky-300">
              <Zap className="h-3 w-3" />
              {selectedModel.label}
            </span>
          </div>
        </header>

        {errorBanner && (
          <div className="mx-5 mt-3 flex items-center justify-between rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2 text-xs text-destructive">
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

        {/* Quick RAG Synthesis Actions */}
        <div className="flex flex-wrap items-center gap-2 border-b border-border/70 bg-muted/25 px-5 py-2.5">
          <span className="text-[11px] font-medium text-muted-foreground">One-Click Synthesis:</span>
          {QUICK_ACTIONS.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.label}
                type="button"
                disabled={isQuerying || activeDocs.length === 0}
                onClick={() => void askQuestion(action.prompt)}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium transition hover:border-sky-500/50 hover:bg-sky-500/10 hover:text-sky-600 dark:hover:text-sky-300 disabled:opacity-45 cursor-pointer"
              >
                <Icon className="h-3.5 w-3.5" />
                {action.label}
              </button>
            );
          })}
        </div>

        {/* Q&A Transcript + Interactive Citations Drawer */}
        <div className="flex-1 overflow-y-auto px-5 py-6 scrollablerow">
          <div className="mx-auto flex max-w-4xl flex-col gap-5">
            {messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-lg shadow-sky-500/25">
                  <BookOpen className="h-7 w-7" />
                </div>
                <h2 className="text-2xl font-bold tracking-tight">
                  Chat with your documents — with verifiable citations
                </h2>
                <p className="mt-1.5 max-w-lg text-sm text-muted-foreground">
                  Upload PDFs, technical specs, CSVs, notes, or research papers. Every answer retrieves
                  relevant chunks and surfaces exact source excerpts and relevance scores.
                </p>

                {docs.length === 0 && (
                  <Button
                    type="button"
                    onClick={handleLoadSamplePaper}
                    className="mt-6 gap-2 bg-sky-600 text-white hover:bg-sky-500 cursor-pointer"
                  >
                    <Sparkles className="h-4 w-4" />
                    Load Sample AI Paper to Try RAG
                  </Button>
                )}
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === 'user';
                const citations = msg.citations ?? [];
                const drawerOpen = Boolean(expandedCitations[msg.id]);

                return (
                  <div
                    key={msg.id}
                    className={cn(
                      'rounded-2xl border p-4 shadow-xs',
                      isUser
                        ? 'ml-auto max-w-[85%] border-sky-500/30 bg-sky-600 text-white'
                        : 'w-full border-border bg-card text-card-foreground'
                    )}
                  >
                    {isUser ? (
                      <p className="text-sm leading-relaxed">{msg.content}</p>
                    ) : (
                      <>
                        <div className="space-y-2 text-sm leading-7 [&_h1]:text-lg [&_h1]:font-bold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:text-sm [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_strong]:font-semibold">
                          <ReactMarkdown rehypePlugins={[rehypeHighlight]}>
                            {msg.content}
                          </ReactMarkdown>
                        </div>

                        {/* Metadata & Citation Drawer Toggle */}
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {citations.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCitations((prev) => ({
                                    ...prev,
                                    [msg.id]: !prev[msg.id],
                                  }))
                                }
                                className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-600 dark:text-sky-300 transition hover:bg-sky-500/20 cursor-pointer"
                              >
                                <Database className="h-3 w-3" />
                                Retrieved Source Citations ({citations.length})
                                {drawerOpen ? (
                                  <ChevronUp className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}
                            {msg.provider && (
                              <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[10px] uppercase text-muted-foreground">
                                {msg.provider}
                              </span>
                            )}
                            {msg.model && (
                              <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                                {msg.model}
                              </span>
                            )}
                            {typeof msg.latencyMs === 'number' && (
                              <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                                {(msg.latencyMs / 1000).toFixed(2)}s
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => void handleCopyAnswer(msg)}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <Check className="h-3.5 w-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            {copiedId === msg.id ? 'Copied' : 'Copy'}
                          </button>
                        </div>

                        {/* Interactive Retrieved Source Citations Drawer */}
                        {citations.length > 0 && drawerOpen && (
                          <div className="mt-3 space-y-2.5 rounded-xl border border-border bg-muted/40 p-3">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Grounded Evidence Chunks
                            </p>
                            {citations.map((cit, cIdx) => {
                              const pct = Math.min(
                                100,
                                Math.max(
                                  1,
                                  Math.round(cit.score <= 1 ? cit.score * 100 : cit.score)
                                )
                              );
                              return (
                                <div
                                  key={`${cit.docName}-${cit.chunkIndex}-${cIdx}`}
                                  className="rounded-lg border border-border bg-background p-3"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <span className="rounded-md bg-sky-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-600 dark:text-sky-300">
                                        [Source #{cIdx + 1}]
                                      </span>
                                      <span className="text-xs font-semibold">{cit.docName}</span>
                                      <span className="text-[11px] text-muted-foreground">
                                        Chunk #{cit.chunkIndex + 1}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-2">
                                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                                        <div
                                          className="h-full rounded-full bg-sky-500"
                                          style={{ width: `${pct}%` }}
                                        />
                                      </div>
                                      <span className="font-mono text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                                        {pct}% match
                                      </span>
                                    </div>
                                  </div>

                                  <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                                    <HighlightedExcerpt text={cit.excerpt} terms={msg.queryTerms} />
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })
            )}

            {isQuerying && (
              <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
                Retrieving top chunks and synthesizing grounded citations...
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Question Composer */}
        <div className="border-t border-border bg-card/60 px-5 py-3 backdrop-blur-sm">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void askQuestion();
            }}
            className="mx-auto flex max-w-4xl items-center gap-2 rounded-2xl border border-border bg-background p-2 shadow-xs focus-within:border-sky-500/60 focus-within:ring-2 focus-within:ring-sky-500/15"
          >
            <Input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              disabled={isQuerying}
              placeholder={
                activeDocs.length > 0
                  ? `Ask a question across ${activeDocs.length} selected document${activeDocs.length === 1 ? '' : 's'}...`
                  : 'Upload a document or click "Load Sample AI Paper" first...'
              }
              className="border-0 bg-transparent shadow-none focus-visible:ring-0"
            />
            <Button
              type="submit"
              size="sm"
              disabled={isQuerying || !question.trim() || activeDocs.length === 0}
              className="h-9 gap-1.5 rounded-xl bg-sky-600 px-4 text-white hover:bg-sky-500 cursor-pointer"
            >
              {isQuerying ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              Ask Docs
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}

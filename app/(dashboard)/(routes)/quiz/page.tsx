'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  Bookmark,
  BookOpen,
  Brain,
  Briefcase,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Compass,
  Copy,
  Cpu,
  Download,
  FileText,
  Film,
  Flame,
  Globe,
  HeartPulse,
  HelpCircle,
  History,
  Landmark,
  Languages,
  Layers,
  Leaf,
  Lightbulb,
  Loader2,
  MessageCircleQuestion,
  Music,
  Palette,
  Rocket,
  RotateCcw,
  Search,
  Shield,
  Shuffle,
  Sparkles,
  Target,
  TrendingDown,
  Trophy,
  Upload,
  Wallet,
  XCircle,
  Youtube,
  Zap,
} from 'lucide-react';

import { useAIWorkspace } from '@/components/theme-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

import { getByokHeaders } from '@/lib/byok';
import { extractTextFromFile } from '@/lib/file-extract';
import {
  loadQuizRecords,
  recordUsageEvent,
  saveQuizRecord,
  uid,
} from '@/lib/storage';
import type { QuizQuestionV2, QuizRecord } from '@/lib/types';

// Legacy type exports retained for backward compatibility with v1 quiz components
export type Questions = {
  question: string;
  options: string[];
  correct: number;
};

export type ChosenOptionsType = {
  [questionIndex: number]: number;
};

type SourceTab = 'explore' | 'notes' | 'youtube';
type PlayMode = 'learn' | 'test';
type Difficulty = 'easy' | 'intermediate' | 'hard' | 'mixed';
type Phase = 'setup' | 'running' | 'results';
type CategoryKey =
  | 'All'
  | 'General & Trivia'
  | 'Science & Space'
  | 'History & Culture'
  | 'Business & Life'
  | 'Arts & Language'
  | 'Tech & AI';

interface UniversalTopic {
  name: string;
  tag: string;
  category: Exclude<CategoryKey, 'All'>;
  color: string;
  icon: React.ComponentType<{ className?: string }>;
}

const CATEGORIES: CategoryKey[] = [
  'All',
  'General & Trivia',
  'Science & Space',
  'History & Culture',
  'Business & Life',
  'Arts & Language',
  'Tech & AI',
];

const UNIVERSAL_TOPICS: UniversalTopic[] = [
  // General & Trivia
  { name: 'General Knowledge', tag: 'Everyday facts & trivia', category: 'General & Trivia', color: 'text-sky-400', icon: Globe },
  { name: 'World Geography', tag: 'Capitals, rivers & landmarks', category: 'General & Trivia', color: 'text-emerald-400', icon: Compass },
  { name: 'Movies & Pop Culture', tag: 'Cinema, icons & trends', category: 'General & Trivia', color: 'text-pink-400', icon: Film },
  { name: 'Sports & Olympics', tag: 'Records, rules & legends', category: 'General & Trivia', color: 'text-amber-400', icon: Trophy },
  // Science & Space
  { name: 'Space & Astronomy', tag: 'Planets, stars & cosmos', category: 'Science & Space', color: 'text-indigo-400', icon: Rocket },
  { name: 'Human Body & Health', tag: 'Nutrition, biology & wellness', category: 'Science & Space', color: 'text-rose-400', icon: HeartPulse },
  { name: 'Everyday Science', tag: 'How the physical world works', category: 'Science & Space', color: 'text-cyan-400', icon: Zap },
  { name: 'Climate & Nature', tag: 'Ecosystems & sustainability', category: 'Science & Space', color: 'text-green-400', icon: Leaf },
  // History & Culture
  { name: 'World History', tag: 'Civilizations & turning points', category: 'History & Culture', color: 'text-orange-400', icon: Landmark },
  { name: 'Psychology & Mind', tag: 'Habits, biases & behavior', category: 'History & Culture', color: 'text-violet-400', icon: Brain },
  { name: 'Philosophy & Ethics', tag: 'Big ideas & critical thinking', category: 'History & Culture', color: 'text-purple-400', icon: BookOpen },
  // Business & Life
  { name: 'Personal Finance', tag: 'Budgeting, investing & taxes', category: 'Business & Life', color: 'text-emerald-400', icon: Wallet },
  { name: 'Startups & Marketing', tag: 'Growth, branding & strategy', category: 'Business & Life', color: 'text-amber-400', icon: Briefcase },
  { name: 'Communication & Leadership', tag: 'Negotiation, writing & teams', category: 'Business & Life', color: 'text-blue-400', icon: MessageCircleQuestion },
  // Arts & Language
  { name: 'English Vocabulary & Grammar', tag: 'Usage, idioms & clarity', category: 'Arts & Language', color: 'text-sky-400', icon: Languages },
  { name: 'Art, Design & Architecture', tag: 'Movements, color & craft', category: 'Arts & Language', color: 'text-fuchsia-400', icon: Palette },
  { name: 'Music & World Culture', tag: 'Genres, instruments & history', category: 'Arts & Language', color: 'text-teal-400', icon: Music },
  // Tech & AI
  { name: 'Artificial Intelligence', tag: 'LLMs, everyday AI & safety', category: 'Tech & AI', color: 'text-indigo-400', icon: Sparkles },
  { name: 'Coding & Web Basics', tag: 'Python, JS, APIs & logic', category: 'Tech & AI', color: 'text-emerald-400', icon: Code2 },
  { name: 'Cybersecurity & Digital Safety', tag: 'Passwords, scams & privacy', category: 'Tech & AI', color: 'text-red-400', icon: Shield },
];

const SURPRISE_TOPICS = [
  'World Cuisine & Street Food',
  'Ancient Egypt & Pyramids',
  'Space Exploration Milestones',
  'Cognitive Biases in Daily Life',
  'Famous Inventions & Accidental Discoveries',
  'Ocean Mysteries & Marine Life',
  'Personal Finance Fundamentals',
  'Classic Cinema & Storytelling',
  'Coffee, Tea & Global Traditions',
  'How the Internet Actually Works',
];

const DIFFICULTIES: { value: Difficulty; label: string; desc: string }[] = [
  { value: 'easy', label: 'Easy', desc: 'Fun & approachable' },
  { value: 'intermediate', label: 'Intermediate', desc: 'Balanced challenge' },
  { value: 'hard', label: 'Hard', desc: 'Expert depth' },
  { value: 'mixed', label: 'Mixed', desc: 'Warm-up to tough' },
];

const LANGUAGES = ['English', 'Hindi', 'Spanish', 'French', 'German', 'Arabic'] as const;
const QUESTION_COUNTS = [5, 8, 10, 15] as const;

interface QuizApiResponse {
  questions: QuizQuestionV2[];
  resolvedTitle?: string;
  provider: string;
  model: string;
  latencyMs: number;
  error?: string;
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function SmartQuizPage() {
  const { selectedModel } = useAIWorkspace();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [phase, setPhase] = useState<Phase>('setup');
  const [sourceTab, setSourceTab] = useState<SourceTab>('explore');
  const [activeCategory, setActiveCategory] = useState<CategoryKey>('All');
  const [topicSearch, setTopicSearch] = useState<string>('');
  const [selectedTopic, setSelectedTopic] = useState<string>('General Knowledge');
  const [anyTopicInput, setAnyTopicInput] = useState<string>('');

  const [notesTitle, setNotesTitle] = useState<string>('');
  const [sourceText, setSourceText] = useState<string>('');
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [youtubeUrl, setYoutubeUrl] = useState<string>('');

  const [playMode, setPlayMode] = useState<PlayMode>('learn');
  const [difficulty, setDifficulty] = useState<Difficulty>('intermediate');
  const [count, setCount] = useState<number>(5);
  const [language, setLanguage] = useState<string>('English');

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Active quiz state
  const [questions, setQuestions] = useState<QuizQuestionV2[]>([]);
  const [activeTopicLabel, setActiveTopicLabel] = useState<string>('');
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [chosen, setChosen] = useState<Record<number, number>>({});
  const [bookmarked, setBookmarked] = useState<Record<number, boolean>>({});
  const [revealedHints, setRevealedHints] = useState<Record<number, boolean>>({});
  const [eliminatedMap, setEliminatedMap] = useState<Record<number, number[]>>({});
  const [fiftyUsesLeft, setFiftyUsesLeft] = useState<number>(2);
  const [elapsedSec, setElapsedSec] = useState<number>(0);

  // Results state
  const [resultsTab, setResultsTab] = useState<'review' | 'flashcards' | 'history'>('review');
  const [reviewFilter, setReviewFilter] = useState<'all' | 'wrong' | 'correct'>('all');
  const [flashIdx, setFlashIdx] = useState<number>(0);
  const [flashFlipped, setFlashFlipped] = useState<boolean>(false);
  const [copiedSummary, setCopiedSummary] = useState<boolean>(false);

  const [records, setRecords] = useState<QuizRecord[]>([]);

  useEffect(() => {
    setRecords(loadQuizRecords());
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('q');
      if (q) {
        setAnyTopicInput(q);
      }
    }
  }, []);

  useEffect(() => {
    if (phase !== 'running') return;
    const interval = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [phase]);

  const filteredTopics = useMemo(() => {
    const q = topicSearch.trim().toLowerCase();
    return UNIVERSAL_TOPICS.filter((t) => {
      const catMatch = activeCategory === 'All' || t.category === activeCategory;
      const textMatch =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.tag.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [activeCategory, topicSearch]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const text = await extractTextFromFile(file);
      if (text.trim()) {
        setSourceText(text.slice(0, 22000));
        setUploadedFileName(file.name);
        if (!notesTitle.trim()) {
          setNotesTitle(file.name.replace(/\.[^/.]+$/, ''));
        }
        setSourceTab('notes');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Could not extract text from "${file.name}".`
      );
    }
  };

  const startQuiz = useCallback(
    async (opts?: { overrideTopic?: string; overrideMode?: SourceTab }) => {
      if (isLoading) return;

      const mode = opts?.overrideMode ?? sourceTab;
      let topicToSend = opts?.overrideTopic?.trim() || '';
      let notesToSend: string | undefined;
      let ytToSend: string | undefined;

      if (!topicToSend) {
        if (mode === 'explore') {
          topicToSend = anyTopicInput.trim() || selectedTopic;
        } else if (mode === 'notes') {
          topicToSend = notesTitle.trim() || 'Study Notes Quiz';
          notesToSend = sourceText.trim();
        } else if (mode === 'youtube') {
          ytToSend = youtubeUrl.trim();
        }
      }

      if (!topicToSend && !notesToSend && !ytToSend) {
        setError('Please pick or type a topic, paste notes, or enter a YouTube URL.');
        return;
      }

      setIsLoading(true);
      setError(null);

      const startedAt = Date.now();
      try {
        const res = await fetch('/api/v2/quiz', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getByokHeaders() },
          body: JSON.stringify({
            topic: topicToSend || undefined,
            sourceText: notesToSend,
            youtubeUrl: ytToSend,
            language,
            count,
            difficulty,
            provider: selectedModel.provider,
            model: selectedModel.model,
          }),
        });

        const data = (await res.json()) as QuizApiResponse;
        if (!res.ok) {
          throw new Error(data.error || `Quiz generation failed (${res.status})`);
        }
        if (!Array.isArray(data.questions) || data.questions.length === 0) {
          throw new Error('No questions were returned. Please try again.');
        }

        const label = data.resolvedTitle || topicToSend || 'Custom Quiz';
        setQuestions(data.questions);
        setActiveTopicLabel(label);
        setChosen({});
        setBookmarked({});
        setRevealedHints({});
        setEliminatedMap({});
        setFiftyUsesLeft(2);
        setCurrentIdx(0);
        setElapsedSec(0);
        setReviewFilter('all');
        setResultsTab('review');
        setFlashIdx(0);
        setFlashFlipped(false);
        setPhase('running');

        recordUsageEvent({
          tool: 'quiz',
          provider: data.provider || selectedModel.provider,
          model: data.model || selectedModel.model,
          latencyMs: data.latencyMs || Date.now() - startedAt,
          promptChars: (label.length || 0) + (notesToSend?.length || 0),
          responseChars: JSON.stringify(data.questions).length,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to generate quiz.');
      } finally {
        setIsLoading(false);
      }
    },
    [
      isLoading,
      sourceTab,
      anyTopicInput,
      selectedTopic,
      notesTitle,
      sourceText,
      youtubeUrl,
      language,
      count,
      difficulty,
      selectedModel,
    ]
  );

  const handleSurpriseMe = () => {
    const pick = SURPRISE_TOPICS[Math.floor(Math.random() * SURPRISE_TOPICS.length)];
    setAnyTopicInput(pick);
    startQuiz({ overrideTopic: pick, overrideMode: 'explore' });
  };

  const handleSelectOption = useCallback(
    (qIdx: number, optIdx: number) => {
      if (eliminatedMap[qIdx]?.includes(optIdx)) return;
      // In Learn Mode, once answered, lock that question so feedback stays clean
      if (playMode === 'learn' && chosen[qIdx] !== undefined) return;
      setChosen((prev) => ({ ...prev, [qIdx]: optIdx }));
    },
    [eliminatedMap, playMode, chosen]
  );

  const handleUseFiftyFifty = () => {
    if (fiftyUsesLeft <= 0 || eliminatedMap[currentIdx]) return;
    if (playMode === 'learn' && chosen[currentIdx] !== undefined) return;
    const q = questions[currentIdx];
    if (!q) return;
    const wrongIndices = [0, 1, 2, 3].filter((i) => i !== q.correct);
    // Deterministically or randomly pick 2 wrong indices to hide
    const shuffled = [...wrongIndices].sort(() => Math.random() - 0.5);
    setEliminatedMap((prev) => ({ ...prev, [currentIdx]: shuffled.slice(0, 2) }));
    setFiftyUsesLeft((n) => Math.max(0, n - 1));
  };

  const handleSubmitQuiz = useCallback(() => {
    if (questions.length === 0) return;
    let correctCount = 0;
    questions.forEach((q, idx) => {
      if (chosen[idx] === q.correct) correctCount += 1;
    });
    const accuracy = Math.round((correctCount / questions.length) * 100);
    const rec: QuizRecord = {
      id: uid('quiz'),
      topic: activeTopicLabel || 'General Quiz',
      difficulty,
      score: correctCount,
      total: questions.length,
      accuracy,
      createdAt: Date.now(),
    };
    saveQuizRecord(rec);
    setRecords(loadQuizRecords());
    setPhase('results');
  }, [questions, chosen, activeTopicLabel, difficulty]);

  // Keyboard shortcuts during running phase
  useEffect(() => {
    if (phase !== 'running') return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA'].includes(target.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === '1' || k === 'a') handleSelectOption(currentIdx, 0);
      else if (k === '2' || k === 'b') handleSelectOption(currentIdx, 1);
      else if (k === '3' || k === 'c') handleSelectOption(currentIdx, 2);
      else if (k === '4' || k === 'd') handleSelectOption(currentIdx, 3);
      else if (k === 'h') setRevealedHints((prev) => ({ ...prev, [currentIdx]: true }));
      else if (k === 'arrowright') setCurrentIdx((i) => Math.min(questions.length - 1, i + 1));
      else if (k === 'arrowleft') setCurrentIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, currentIdx, questions.length, handleSelectOption]);

  const answeredCount = Object.keys(chosen).length;
  const currentQuestion = questions[currentIdx];

  const liveStreak = useMemo(() => {
    if (playMode !== 'learn') return 0;
    let streak = 0;
    for (let i = 0; i < questions.length; i++) {
      if (chosen[i] === undefined) continue;
      if (chosen[i] === questions[i].correct) streak += 1;
      else streak = 0;
    }
    return streak;
  }, [playMode, questions, chosen]);

  const resultsStats = useMemo(() => {
    let correct = 0;
    const weakMap: Record<string, { missed: number; total: number }> = {};
    questions.forEach((q, idx) => {
      const sub = q.subtopic || activeTopicLabel || 'General';
      if (!weakMap[sub]) weakMap[sub] = { missed: 0, total: 0 };
      weakMap[sub].total += 1;
      if (chosen[idx] === q.correct) correct += 1;
      else weakMap[sub].missed += 1;
    });
    const total = questions.length;
    const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;
    const weakSubtopics = Object.entries(weakMap)
      .filter(([, v]) => v.missed > 0)
      .sort((a, b) => b[1].missed - a[1].missed);
    return { correct, total, accuracy, weakSubtopics };
  }, [questions, chosen, activeTopicLabel]);

  const exportMarkdown = () => {
    const lines = [
      `# Smart Quiz Study Sheet — ${activeTopicLabel}`,
      `Score: **${resultsStats.correct}/${resultsStats.total} (${resultsStats.accuracy}%)** · Difficulty: ${difficulty} · Time: ${formatDuration(elapsedSec)}`,
      '',
      ...questions.flatMap((q, idx) => {
        const picked = chosen[idx];
        const status = picked === q.correct ? 'Correct' : 'Missed';
        return [
          `## Q${idx + 1}. ${q.question} _(${status})_`,
          ...q.options.map(
            (opt, oIdx) =>
              `- ${String.fromCharCode(65 + oIdx)}. ${opt}${oIdx === q.correct ? ' **(Correct)**' : ''}${
                picked === oIdx && oIdx !== q.correct ? ' *(Your choice)*' : ''
              }`
          ),
          '',
          `> **Explanation:** ${q.explanation || ''}`,
          '',
        ];
      }),
    ].join('\n');

    const blob = new Blob([lines], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeTopicLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-quiz.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyScoreSummary = async () => {
    const text = `Smart Quiz (${activeTopicLabel}): ${resultsStats.correct}/${resultsStats.total} (${resultsStats.accuracy}%) in ${formatDuration(elapsedSec)} — Difficulty: ${difficulty}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const canGenerate =
    sourceTab === 'explore'
      ? Boolean(anyTopicInput.trim() || selectedTopic)
      : sourceTab === 'notes'
        ? Boolean(sourceText.trim())
        : Boolean(youtubeUrl.trim());

  const avgHistoryAccuracy = useMemo(() => {
    if (records.length === 0) return 0;
    return Math.round(records.reduce((acc, r) => acc + r.accuracy, 0) / records.length);
  }, [records]);

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500/20 via-indigo-500/20 to-purple-500/20 ring-1 ring-blue-500/30">
            <MessageCircleQuestion className="h-6 w-6 text-blue-500" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">Smart Quiz</h1>
              <span className="rounded-full bg-blue-500/15 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-blue-600 dark:text-blue-300 ring-1 ring-blue-500/30">
                FOR EVERYONE
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              Quiz yourself on any subject in the world — trivia, science, history, finance, your own notes, or a YouTube video.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground">
            <Cpu className="h-3.5 w-3.5 text-indigo-500" />
            {selectedModel.label}
          </span>
          {phase !== 'setup' && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPhase('setup');
                setError(null);
              }}
              className="cursor-pointer"
            >
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              New Quiz
            </Button>
          )}
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-3.5 text-sm text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex-1">{error}</div>
        </div>
      )}

      {/* ==================== PHASE 1: SETUP ==================== */}
      {phase === 'setup' && (
        <div className="space-y-6">
          {/* Instant "Quiz Me On Anything" Hero Bar */}
          <Card className="border-indigo-500/30 bg-gradient-to-br from-indigo-500/10 via-card to-purple-500/10 shadow-sm">
            <CardContent className="p-4 sm:p-5">
              <div className="flex flex-col gap-3 md:flex-row md:items-center">
                <div className="relative flex-1">
                  <Sparkles className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-500" />
                  <Input
                    value={anyTopicInput}
                    onChange={(e) => {
                      setAnyTopicInput(e.target.value);
                      setSourceTab('explore');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && anyTopicInput.trim()) {
                        startQuiz({ overrideTopic: anyTopicInput.trim(), overrideMode: 'explore' });
                      }
                    }}
                    placeholder="Type literally ANY topic... e.g. Ancient Rome, World Capitals, Coffee Brewing, Personal Finance, Cinema"
                    className="h-11 pl-10 pr-4 bg-background/80 border-border/80 text-sm"
                  />
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleSurpriseMe}
                    disabled={isLoading}
                    className="h-11 cursor-pointer"
                  >
                    <Shuffle className="mr-1.5 h-4 w-4 text-purple-500" />
                    Surprise Me
                  </Button>
                  <Button
                    type="button"
                    disabled={isLoading || !anyTopicInput.trim()}
                    onClick={() =>
                      startQuiz({ overrideTopic: anyTopicInput.trim(), overrideMode: 'explore' })
                    }
                    className="h-11 bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 text-white hover:opacity-95 cursor-pointer"
                  >
                    {isLoading ? (
                      <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    ) : (
                      <Zap className="mr-1.5 h-4 w-4" />
                    )}
                    Quick Start
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left 8 Cols: Universal Source Selector */}
            <div className="space-y-4 lg:col-span-8">
              {/* Source Tabs */}
              <div className="flex flex-wrap gap-2 rounded-xl border border-border bg-muted/40 p-1.5">
                {[
                  { id: 'explore' as const, label: 'Explore Topics', icon: Globe },
                  { id: 'notes' as const, label: 'Paste Notes / Upload File', icon: FileText },
                  { id: 'youtube' as const, label: 'YouTube Video', icon: Youtube },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = sourceTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSourceTab(tab.id)}
                      className={cn(
                        'flex flex-1 min-w-[145px] items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition cursor-pointer',
                        active
                          ? 'bg-background text-foreground shadow-xs ring-1 ring-border'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <Icon className={cn('h-4 w-4', active ? 'text-indigo-500' : '')} />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: Universal Categories & Topics */}
              {sourceTab === 'explore' && (
                <Card className="border-border/80">
                  <CardHeader className="pb-3">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <CardTitle className="text-base">Browse Everyday Topics</CardTitle>
                        <CardDescription>
                          Pick a category below or use the search bar for any subject.
                        </CardDescription>
                      </div>
                      <div className="relative w-full sm:w-56">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          value={topicSearch}
                          onChange={(e) => setTopicSearch(e.target.value)}
                          placeholder="Filter topics..."
                          className="h-9 pl-8 text-xs"
                        />
                      </div>
                    </div>

                    {/* Category Filter Pills */}
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setActiveCategory(cat)}
                          className={cn(
                            'rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer',
                            activeCategory === cat
                              ? 'bg-indigo-500 text-white shadow-xs'
                              : 'border border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground'
                          )}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </CardHeader>

                  <CardContent>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
                      {filteredTopics.map((item) => {
                        const Icon = item.icon;
                        const isSelected = !anyTopicInput.trim() && selectedTopic === item.name;
                        return (
                          <button
                            key={item.name}
                            type="button"
                            onClick={() => {
                              setSelectedTopic(item.name);
                              setAnyTopicInput('');
                            }}
                            className={cn(
                              'group flex items-start gap-3 rounded-xl border p-3 text-left transition cursor-pointer',
                              isSelected
                                ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/40'
                                : 'border-border/80 bg-background/50 hover:border-indigo-500/40 hover:bg-muted/60'
                            )}
                          >
                            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted/80">
                              <Icon className={cn('h-4.5 w-4.5', item.color)} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-semibold">{item.name}</div>
                              <div className="truncate text-[11px] text-muted-foreground">
                                {item.tag}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    {filteredTopics.length === 0 && (
                      <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                        No preset matched &ldquo;{topicSearch}&rdquo; — click below to quiz yourself on it directly!
                        <div className="mt-3">
                          <Button
                            size="sm"
                            onClick={() => {
                              setAnyTopicInput(topicSearch);
                              startQuiz({ overrideTopic: topicSearch, overrideMode: 'explore' });
                            }}
                            className="cursor-pointer"
                          >
                            Quiz on &ldquo;{topicSearch}&rdquo;
                          </Button>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* TAB 2: Notes & File Upload */}
              {sourceTab === 'notes' && (
                <Card className="border-border/80">
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-base">Turn Notes, Articles, or Files Into a Quiz</CardTitle>
                        <CardDescription>
                          Upload a `.pdf`, `.txt`, `.md`, `.csv`, `.json`, or `.html` file, or paste any text below.
                        </CardDescription>
                      </div>
                      <div>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".pdf,.txt,.md,.csv,.json,.html,.xml"
                          onChange={(e) => void handleFileUpload(e)}
                          className="hidden"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => fileInputRef.current?.click()}
                          className="cursor-pointer"
                        >
                          <Upload className="mr-1.5 h-3.5 w-3.5" />
                          Upload File
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {uploadedFileName && (
                      <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Loaded: {uploadedFileName} ({sourceText.length.toLocaleString()} chars)
                      </div>
                    )}
                    <Input
                      value={notesTitle}
                      onChange={(e) => setNotesTitle(e.target.value)}
                      placeholder="Quiz title (optional, e.g. Chapter 4 Summary, Meeting Notes)"
                    />
                    <textarea
                      value={sourceText}
                      onChange={(e) => setSourceText(e.target.value)}
                      rows={9}
                      placeholder="Paste any article, book excerpt, study guide, recipe notes, or documentation here..."
                      className="w-full rounded-xl border border-border bg-background p-3.5 text-sm outline-none focus:border-indigo-500 resize-y"
                    />
                  </CardContent>
                </Card>
              )}

              {/* TAB 3: YouTube Video to Quiz */}
              {sourceTab === 'youtube' && (
                <Card className="border-border/80">
                  <CardHeader>
                    <CardTitle className="text-base">YouTube Video to Interactive Quiz</CardTitle>
                    <CardDescription>
                      Paste any YouTube lecture, documentary, or explainer link with captions to test what you watched.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="relative">
                      <Youtube className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-red-500" />
                      <Input
                        value={youtubeUrl}
                        onChange={(e) => setYoutubeUrl(e.target.value)}
                        placeholder="https://www.youtube.com/watch?v=..."
                        className="h-11 pl-10"
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Tip: Works on any video with English or auto-generated captions. If a video disables captions, switch to the <strong>Paste Notes</strong> tab.
                    </p>
                  </CardContent>
                </Card>
              )}
            </div>

            {/* Right 4 Cols: Settings + Launch + Recent History */}
            <div className="space-y-4 lg:col-span-4">
              <Card className="border-border/80">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Quiz Settings</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Play Mode */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Play Mode
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPlayMode('learn')}
                        className={cn(
                          'rounded-xl border p-2.5 text-left transition cursor-pointer',
                          playMode === 'learn'
                            ? 'border-emerald-500 bg-emerald-500/10'
                            : 'border-border bg-background/50 hover:bg-muted/60'
                        )}
                      >
                        <div className="text-xs font-bold">Learn Mode</div>
                        <div className="text-[11px] text-muted-foreground">
                          Instant feedback + streaks
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlayMode('test')}
                        className={cn(
                          'rounded-xl border p-2.5 text-left transition cursor-pointer',
                          playMode === 'test'
                            ? 'border-indigo-500 bg-indigo-500/10'
                            : 'border-border bg-background/50 hover:bg-muted/60'
                        )}
                      >
                        <div className="text-xs font-bold">Test Mode</div>
                        <div className="text-[11px] text-muted-foreground">
                          Bookmark &amp; score at end
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Difficulty */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Difficulty
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {DIFFICULTIES.map((d) => (
                        <button
                          key={d.value}
                          type="button"
                          onClick={() => setDifficulty(d.value)}
                          className={cn(
                            'rounded-xl border p-2 text-left transition cursor-pointer',
                            difficulty === d.value
                              ? 'border-indigo-500 bg-indigo-500/10'
                              : 'border-border bg-background/50 hover:bg-muted/60'
                          )}
                        >
                          <div className="text-xs font-semibold">{d.label}</div>
                          <div className="text-[10px] text-muted-foreground">{d.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Question Count */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Questions
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                      {QUESTION_COUNTS.map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setCount(n)}
                          className={cn(
                            'rounded-lg border py-2 text-xs font-bold transition cursor-pointer',
                            count === n
                              ? 'border-indigo-500 bg-indigo-500 text-white'
                              : 'border-border bg-background/50 hover:bg-muted'
                          )}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Language */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Quiz Language
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {LANGUAGES.map((lang) => (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => setLanguage(lang)}
                          className={cn(
                            'rounded-full border px-2.5 py-1 text-xs font-medium transition cursor-pointer',
                            language === lang
                              ? 'border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                              : 'border-border bg-background/50 text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {lang}
                        </button>
                      ))}
                    </div>
                  </div>

                  <Button
                    type="button"
                    size="lg"
                    disabled={!canGenerate || isLoading}
                    onClick={() => startQuiz()}
                    className="w-full bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 text-white hover:opacity-95 cursor-pointer"
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Building Your Quiz...
                      </>
                    ) : (
                      <>
                        <Sparkles className="mr-2 h-4 w-4" />
                        Start {count}-Question Quiz
                      </>
                    )}
                  </Button>
                </CardContent>
              </Card>

              {/* Recent Quiz History */}
              <Card className="border-border/80">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="flex items-center gap-1.5 text-sm">
                      <History className="h-4 w-4 text-indigo-500" />
                      Recent Quizzes ({records.length})
                    </CardTitle>
                    {records.length > 0 && (
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                        Avg {avgHistoryAccuracy}%
                      </span>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  {records.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Complete a quiz to track your scores and progress over time.
                    </p>
                  ) : (
                    <div className="max-h-48 space-y-2 overflow-y-auto pr-1 scrollablerow">
                      {records.slice(0, 6).map((r) => (
                        <div
                          key={r.id}
                          className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/30 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 pr-2">
                            <div className="truncate font-semibold">{r.topic}</div>
                            <div className="text-[10px] capitalize text-muted-foreground">
                              {r.difficulty} · {r.score}/{r.total}
                            </div>
                          </div>
                          <span
                            className={cn(
                              'rounded-full px-2 py-0.5 font-bold',
                              r.accuracy >= 80
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : r.accuracy >= 50
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            )}
                          >
                            {r.accuracy}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      )}

      {/* ==================== PHASE 2: INTERACTIVE RUNNER ==================== */}
      {phase === 'running' && currentQuestion && (
        <div className="mx-auto max-w-4xl space-y-5">
          {/* Top Runner HUD */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-indigo-500/15 px-3 py-1 text-xs font-bold text-indigo-600 dark:text-indigo-300">
                {activeTopicLabel}
              </span>
              <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium capitalize text-muted-foreground">
                {difficulty} · {playMode === 'learn' ? 'Learn Mode' : 'Test Mode'}
              </span>
              {playMode === 'learn' && liveStreak >= 2 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-600 dark:text-amber-300">
                  <Flame className="h-3.5 w-3.5" />
                  {liveStreak} Streak
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 text-xs font-medium">
              <span className="inline-flex items-center gap-1 rounded-lg bg-muted px-2.5 py-1 font-mono">
                <Clock className="h-3.5 w-3.5 text-blue-500" />
                {formatDuration(elapsedSec)}
              </span>
              <span className="text-muted-foreground">
                Answered <strong className="text-foreground">{answeredCount}</strong> / {questions.length}
              </span>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-500 transition-all duration-300"
              style={{ width: `${((currentIdx + 1) / questions.length) * 100}%` }}
            />
          </div>

          {/* Question Navigator Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {questions.map((q, idx) => {
              const isCurrent = idx === currentIdx;
              const picked = chosen[idx];
              const isAnswered = picked !== undefined;
              const isCorrect = playMode === 'learn' && isAnswered && picked === q.correct;
              const isWrong = playMode === 'learn' && isAnswered && picked !== q.correct;
              const isBookmarked = Boolean(bookmarked[idx]);

              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setCurrentIdx(idx)}
                  className={cn(
                    'relative flex h-9 w-9 items-center justify-center rounded-lg border text-xs font-bold transition cursor-pointer',
                    isCurrent
                      ? 'border-indigo-500 bg-indigo-500 text-white shadow-sm'
                      : isCorrect
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        : isWrong
                          ? 'border-rose-500/50 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                          : isAnswered
                            ? 'border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-300'
                            : 'border-border bg-card text-muted-foreground hover:bg-muted'
                  )}
                >
                  {idx + 1}
                  {isBookmarked && (
                    <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-background" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Main Question Card */}
          <motion.div
            key={currentIdx}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
          >
            <Card className="border-border/80 shadow-sm">
              <CardHeader className="pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-indigo-500">
                      Question {currentIdx + 1} of {questions.length}
                    </span>
                    {currentQuestion.subtopic && (
                      <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                        {currentQuestion.subtopic}
                      </span>
                    )}
                  </div>

                  {/* Universal Lifelines & Bookmark */}
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={Boolean(revealedHints[currentIdx])}
                      onClick={() => setRevealedHints((prev) => ({ ...prev, [currentIdx]: true }))}
                      className="h-8 text-xs cursor-pointer"
                      title="Show AI Hint (H)"
                    >
                      <Lightbulb className="mr-1 h-3.5 w-3.5 text-amber-500" />
                      Hint
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={
                        fiftyUsesLeft <= 0 ||
                        Boolean(eliminatedMap[currentIdx]) ||
                        (playMode === 'learn' && chosen[currentIdx] !== undefined)
                      }
                      onClick={handleUseFiftyFifty}
                      className="h-8 text-xs cursor-pointer"
                      title="Eliminate 2 wrong answers"
                    >
                      <HelpCircle className="mr-1 h-3.5 w-3.5 text-purple-500" />
                      50/50 ({fiftyUsesLeft})
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setBookmarked((prev) => ({ ...prev, [currentIdx]: !prev[currentIdx] }))
                      }
                      className={cn(
                        'h-8 text-xs cursor-pointer',
                        bookmarked[currentIdx] && 'border-amber-500 bg-amber-500/10 text-amber-500'
                      )}
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                <CardTitle className="mt-3 text-lg sm:text-xl leading-relaxed">
                  {currentQuestion.question}
                </CardTitle>
              </CardHeader>

              <CardContent className="space-y-3">
                {/* Hint Box */}
                {revealedHints[currentIdx] && currentQuestion.hint && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs sm:text-sm text-amber-700 dark:text-amber-200">
                    <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                    <div>
                      <strong>Hint:</strong> {currentQuestion.hint}
                    </div>
                  </div>
                )}

                {/* Options */}
                <div className="space-y-2.5">
                  {currentQuestion.options.map((opt, oIdx) => {
                    const letter = String.fromCharCode(65 + oIdx);
                    const picked = chosen[currentIdx];
                    const isPicked = picked === oIdx;
                    const isEliminated = eliminatedMap[currentIdx]?.includes(oIdx);
                    const showLearnFeedback = playMode === 'learn' && picked !== undefined;
                    const isCorrectOpt = oIdx === currentQuestion.correct;

                    return (
                      <button
                        key={oIdx}
                        type="button"
                        disabled={isEliminated || (playMode === 'learn' && picked !== undefined)}
                        onClick={() => handleSelectOption(currentIdx, oIdx)}
                        className={cn(
                          'flex w-full items-center gap-3.5 rounded-xl border p-4 text-left text-sm transition',
                          isEliminated
                            ? 'cursor-not-allowed border-border/40 bg-muted/20 opacity-35 line-through'
                            : showLearnFeedback && isCorrectOpt
                              ? 'border-emerald-500 bg-emerald-500/15 text-foreground ring-1 ring-emerald-500/40'
                              : showLearnFeedback && isPicked && !isCorrectOpt
                                ? 'border-rose-500 bg-rose-500/15 text-foreground ring-1 ring-rose-500/40'
                                : isPicked
                                  ? 'border-indigo-500 bg-indigo-500/15 text-foreground ring-1 ring-indigo-500/40 cursor-pointer'
                                  : 'border-border bg-background/60 hover:border-indigo-500/50 hover:bg-muted/60 cursor-pointer'
                        )}
                      >
                        <span
                          className={cn(
                            'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-xs font-bold',
                            showLearnFeedback && isCorrectOpt
                              ? 'border-emerald-500 bg-emerald-500 text-white'
                              : showLearnFeedback && isPicked && !isCorrectOpt
                                ? 'border-rose-500 bg-rose-500 text-white'
                                : isPicked
                                  ? 'border-indigo-500 bg-indigo-500 text-white'
                                  : 'border-border bg-muted text-muted-foreground'
                          )}
                        >
                          {letter}
                        </span>
                        <span className="flex-1 leading-snug">{opt}</span>
                        {showLearnFeedback && isCorrectOpt && (
                          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />
                        )}
                        {showLearnFeedback && isPicked && !isCorrectOpt && (
                          <XCircle className="h-5 w-5 shrink-0 text-rose-500" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Instant Explanation in Learn Mode */}
                {playMode === 'learn' && chosen[currentIdx] !== undefined && currentQuestion.explanation && (
                  <div
                    className={cn(
                      'mt-3 rounded-xl border p-4 text-sm',
                      chosen[currentIdx] === currentQuestion.correct
                        ? 'border-emerald-500/35 bg-emerald-500/10'
                        : 'border-rose-500/35 bg-rose-500/10'
                    )}
                  >
                    <div className="mb-1 flex items-center gap-1.5 font-semibold">
                      {chosen[currentIdx] === currentQuestion.correct ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                          <span className="text-emerald-600 dark:text-emerald-400">Spot on!</span>
                        </>
                      ) : (
                        <>
                          <XCircle className="h-4 w-4 text-rose-500" />
                          <span className="text-rose-600 dark:text-rose-400">
                            Not quite — the right answer is {String.fromCharCode(65 + currentQuestion.correct)}.
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-muted-foreground leading-relaxed">
                      {currentQuestion.explanation}
                    </p>
                  </div>
                )}

                {/* Navigation Footer */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={currentIdx === 0}
                    onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                    className="cursor-pointer"
                  >
                    <ArrowLeft className="mr-1.5 h-4 w-4" />
                    Previous
                  </Button>

                  <span className="hidden text-[11px] text-muted-foreground sm:inline">
                    Shortcuts: <kbd className="rounded border border-border px-1">1-4</kbd> pick ·{' '}
                    <kbd className="rounded border border-border px-1">H</kbd> hint ·{' '}
                    <kbd className="rounded border border-border px-1">←/→</kbd> move
                  </span>

                  {currentIdx < questions.length - 1 ? (
                    <Button
                      type="button"
                      onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                      className="cursor-pointer"
                    >
                      Next
                      <ArrowRight className="ml-1.5 h-4 w-4" />
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      onClick={handleSubmitQuiz}
                      className="bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      <Award className="mr-1.5 h-4 w-4" />
                      Finish &amp; View Results
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </motion.div>
        </div>
      )}

      {/* ==================== PHASE 3: RESULTS & FLASHCARDS ==================== */}
      {phase === 'results' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Score Ring Summary */}
            <Card className="border-border/80 lg:col-span-4">
              <CardContent className="flex flex-col items-center p-6 text-center">
                <div className="relative flex h-40 w-40 items-center justify-center">
                  <svg className="h-full w-full -rotate-90" viewBox="0 0 120 120">
                    <circle
                      cx="60"
                      cy="60"
                      r="50"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="10"
                      className="text-muted"
                    />
                    <circle
                      cx="60"
                      cy="60"
                      r="50"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={314}
                      strokeDashoffset={314 - (314 * resultsStats.accuracy) / 100}
                      className={
                        resultsStats.accuracy >= 80
                          ? 'text-emerald-500'
                          : resultsStats.accuracy >= 50
                            ? 'text-amber-500'
                            : 'text-rose-500'
                      }
                    />
                  </svg>
                  <div className="absolute flex flex-col items-center">
                    <span className="text-3xl font-extrabold">{resultsStats.accuracy}%</span>
                    <span className="text-xs text-muted-foreground">
                      {resultsStats.correct} / {resultsStats.total}
                    </span>
                  </div>
                </div>

                <h2 className="mt-4 text-lg font-bold">{activeTopicLabel}</h2>
                <p className="text-xs text-muted-foreground">
                  Finished in {formatDuration(elapsedSec)} · {difficulty} difficulty
                </p>

                <div className="mt-5 grid w-full grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={copyScoreSummary}
                    className="cursor-pointer"
                  >
                    {copiedSummary ? (
                      <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    {copiedSummary ? 'Copied!' : 'Share Score'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={exportMarkdown}
                    className="cursor-pointer"
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    Export .MD
                  </Button>
                </div>

                <Button
                  type="button"
                  onClick={() => startQuiz({ overrideTopic: activeTopicLabel, overrideMode: 'explore' })}
                  className="mt-2.5 w-full bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                >
                  <RotateCcw className="mr-1.5 h-4 w-4" />
                  Play Another Round
                </Button>

                {resultsStats.weakSubtopics.length > 0 && (
                  <div className="mt-5 w-full space-y-2 border-t border-border pt-4 text-left">
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-500">
                      <TrendingDown className="h-3.5 w-3.5" />
                      Topics to Brush Up
                    </div>
                    {resultsStats.weakSubtopics.slice(0, 3).map(([sub, stat]) => (
                      <div
                        key={sub}
                        className="flex items-center justify-between rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs"
                      >
                        <span className="truncate font-medium pr-2">
                          {sub} ({stat.missed} missed)
                        </span>
                        <button
                          type="button"
                          onClick={() => startQuiz({ overrideTopic: sub, overrideMode: 'explore' })}
                          className="shrink-0 font-bold text-indigo-500 hover:underline cursor-pointer"
                        >
                          Practice →
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Right 8 Cols: Review / Flashcards / History Tabs */}
            <div className="space-y-4 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 p-1.5">
                <div className="flex gap-1.5">
                  {[
                    { id: 'review' as const, label: 'Answer Explanations', icon: Target },
                    { id: 'flashcards' as const, label: 'Study Flashcards', icon: Layers },
                    { id: 'history' as const, label: 'Past Scores', icon: History },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setResultsTab(tab.id)}
                        className={cn(
                          'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-medium transition cursor-pointer',
                          resultsTab === tab.id
                            ? 'bg-background text-foreground shadow-xs ring-1 ring-border'
                            : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        <Icon className="h-3.5 w-3.5 text-indigo-500" />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {resultsTab === 'review' && (
                  <div className="flex gap-1">
                    {(['all', 'wrong', 'correct'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setReviewFilter(f)}
                        className={cn(
                          'rounded-md px-2.5 py-1 text-xs font-medium capitalize cursor-pointer',
                          reviewFilter === f
                            ? 'bg-indigo-500 text-white'
                            : 'text-muted-foreground hover:bg-muted'
                        )}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Tab 1: Review */}
              {resultsTab === 'review' && (
                <div className="space-y-3">
                  {questions.map((q, idx) => {
                    const picked = chosen[idx];
                    const isRight = picked === q.correct;
                    if (reviewFilter === 'wrong' && isRight) return null;
                    if (reviewFilter === 'correct' && !isRight) return null;

                    return (
                      <Card
                        key={idx}
                        className={cn(
                          'border',
                          isRight ? 'border-emerald-500/35' : 'border-rose-500/35'
                        )}
                      >
                        <CardContent className="p-4 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-semibold text-sm sm:text-base">
                              Q{idx + 1}. {q.question}
                            </div>
                            {isRight ? (
                              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />
                            ) : (
                              <XCircle className="h-5 w-5 shrink-0 text-rose-500" />
                            )}
                          </div>

                          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 text-xs">
                            <div className="rounded-lg bg-emerald-500/10 px-3 py-2 text-emerald-700 dark:text-emerald-300">
                              <strong>Correct:</strong> {q.options[q.correct]}
                            </div>
                            {!isRight && (
                              <div className="rounded-lg bg-rose-500/10 px-3 py-2 text-rose-700 dark:text-rose-300">
                                <strong>Your answer:</strong>{' '}
                                {picked !== undefined ? q.options[picked] : 'Skipped'}
                              </div>
                            )}
                          </div>

                          {q.explanation && (
                            <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                              <strong className="text-foreground">Why: </strong>
                              {q.explanation}
                            </p>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}

              {/* Tab 2: Interactive Flashcard Review */}
              {resultsTab === 'flashcards' && questions.length > 0 && (
                <Card className="border-border/80">
                  <CardContent className="p-6 space-y-4">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        Card {flashIdx + 1} of {questions.length} · Click card to flip
                      </span>
                      <span className="rounded-full bg-muted px-2.5 py-0.5 font-medium">
                        {questions[flashIdx].subtopic || activeTopicLabel}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setFlashFlipped((f) => !f)}
                      className="flex min-h-[230px] w-full flex-col items-center justify-center rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-500/10 via-background to-purple-500/10 p-6 text-center transition hover:border-indigo-500/60 cursor-pointer"
                    >
                      <span className="mb-3 rounded-full bg-indigo-500/15 px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-500">
                        {flashFlipped ? 'Answer & Explanation' : 'Question'}
                      </span>
                      {!flashFlipped ? (
                        <p className="text-base sm:text-lg font-semibold leading-relaxed">
                          {questions[flashIdx].question}
                        </p>
                      ) : (
                        <div className="space-y-3">
                          <p className="text-base sm:text-lg font-bold text-emerald-500">
                            {questions[flashIdx].options[questions[flashIdx].correct]}
                          </p>
                          <p className="text-sm text-muted-foreground max-w-xl leading-relaxed">
                            {questions[flashIdx].explanation}
                          </p>
                        </div>
                      )}
                    </button>

                    <div className="flex items-center justify-between">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={flashIdx === 0}
                        onClick={() => {
                          setFlashIdx((i) => Math.max(0, i - 1));
                          setFlashFlipped(false);
                        }}
                        className="cursor-pointer"
                      >
                        <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
                        Prev Card
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setFlashFlipped((f) => !f)}
                        className="cursor-pointer"
                      >
                        Flip Card
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={flashIdx === questions.length - 1}
                        onClick={() => {
                          setFlashIdx((i) => Math.min(questions.length - 1, i + 1));
                          setFlashFlipped(false);
                        }}
                        className="cursor-pointer"
                      >
                        Next Card
                        <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Tab 3: Past History */}
              {resultsTab === 'history' && (
                <Card className="border-border/80">
                  <CardContent className="p-4 space-y-2">
                    {records.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/30 px-4 py-3 text-sm"
                      >
                        <div>
                          <div className="font-semibold">{r.topic}</div>
                          <div className="text-xs capitalize text-muted-foreground">
                            {r.difficulty} · {r.score}/{r.total} ·{' '}
                            {new Date(r.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                        <span className="rounded-full bg-indigo-500/15 px-3 py-1 text-xs font-bold text-indigo-600 dark:text-indigo-300">
                          {r.accuracy}%
                        </span>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

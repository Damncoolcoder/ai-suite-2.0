'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@clerk/nextjs';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  BrainCircuit,
  Code2,
  Cpu,
  FileSearch,
  Layers,
  MessageSquare,
  Podcast,
  ShieldCheck,
  Swords,
  Workflow,
  Zap,
} from 'lucide-react';
import LandingHero from '@/components/landing-hero';
import LandingNavbar from '@/components/landing-navbar';

const BENTO_FEATURES = [
  {
    title: 'Conversation 2.0',
    badge: 'SSE + VISION + VOICE',
    description:
      'Token-by-token streaming responses with image attachment analysis, speech-to-text voice input, and persistent multi-thread history.',
    href: '/conversation',
    icon: MessageSquare,
    gradient: 'from-violet-500/20 via-indigo-500/10 to-transparent',
    iconColor: 'text-violet-400',
    span: 'md:col-span-2',
  },
  {
    title: 'Code Studio & Live Sandbox',
    badge: 'INTERACTIVE PREVIEW',
    description:
      'Generate production TypeScript, Python, or single-file HTML/CSS/JS apps and run them immediately in an isolated live preview pane.',
    href: '/code',
    icon: Code2,
    gradient: 'from-emerald-500/20 via-teal-500/10 to-transparent',
    iconColor: 'text-emerald-400',
    span: 'md:col-span-1',
  },
  {
    title: 'Doc RAG Studio',
    badge: 'CITED RETRIEVAL',
    description:
      'Upload papers, notes, or specs, chunk them automatically, and query your personal knowledge base with scored inline chunk citations.',
    href: '/docs',
    icon: FileSearch,
    gradient: 'from-cyan-500/20 via-sky-500/10 to-transparent',
    iconColor: 'text-cyan-400',
    span: 'md:col-span-1',
  },
  {
    title: 'Autonomous Agent Workflows',
    badge: 'MULTI-STEP PIPELINE',
    description:
      'Chain specialized AI steps from a single goal — go from product spec to starter UI code and launch outreach automatically.',
    href: '/agent',
    icon: Workflow,
    gradient: 'from-amber-500/20 via-orange-500/10 to-transparent',
    iconColor: 'text-amber-400',
    span: 'md:col-span-1',
  },
  {
    title: 'Model Arena',
    badge: 'HEAD-TO-HEAD',
    description:
      'Benchmark two models side-by-side on the exact same prompt, compare response latency in milliseconds, and vote on winners.',
    href: '/arena',
    icon: Swords,
    gradient: 'from-rose-500/20 via-pink-500/10 to-transparent',
    iconColor: 'text-rose-400',
    span: 'md:col-span-1',
  },
  {
    title: 'Smart Quiz 2.0 & Podcast Briefs',
    badge: 'ADAPTIVE LEARNING',
    description:
      'Turn any topic into graded quizzes with subtopic mastery tracking, or distill long podcasts into chapters, quotes, and action items.',
    href: '/quiz',
    icon: BrainCircuit,
    gradient: 'from-blue-500/20 via-indigo-500/10 to-transparent',
    iconColor: 'text-blue-400',
    span: 'md:col-span-2',
  },
  {
    title: 'Telemetry & Prompt Library',
    badge: 'OBSERVABILITY',
    description:
      'Track provider usage, generation latency, quiz accuracy trends, Arena leaderboard results, and reusable prompt templates.',
    href: '/analytics',
    icon: BarChart3,
    gradient: 'from-indigo-500/20 via-purple-500/10 to-transparent',
    iconColor: 'text-indigo-400',
    span: 'md:col-span-1',
  },
];

const PROVIDERS = [
  {
    name: 'Google Gemini 3.5',
    tag: 'CLOUD FAST',
    detail: 'Flash & Flash-Lite models for low-latency reasoning and native multimodal vision.',
    icon: Zap,
    color: 'text-indigo-400',
  },
  {
    name: 'OpenAI GPT-4o Mini',
    tag: 'CLOUD VISION',
    detail: 'High-accuracy structured outputs, code synthesis, and vision understanding.',
    icon: Layers,
    color: 'text-emerald-400',
  },
  {
    name: 'Local Ollama',
    tag: '100% PRIVATE',
    detail: 'On-device inference via port 11434 with zero external data egress.',
    icon: ShieldCheck,
    color: 'text-cyan-400',
  },
  {
    name: 'Spring Boot AI',
    tag: 'JAVA BACKEND',
    detail: 'Seamless fallback routing to your local Spring AI microservice on port 8085.',
    icon: Cpu,
    color: 'text-amber-400',
  },
];

const LandingPage = () => {
  const { isSignedIn } = useAuth();

  return (
    <div className="min-h-full text-white pb-20">
      <LandingNavbar />
      <LandingHero />

      {/* Interactive Feature Bento Grid */}
      <section id="features" className="px-4 sm:px-6 py-12 space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-semibold uppercase tracking-wider text-indigo-300">
            <Podcast className="h-3.5 w-3.5" />
            11 Integrated AI Studios
          </div>
          <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-white">
            Engineered for Builders, Researchers &amp; Creators
          </h2>
          <p className="text-sm sm:text-base text-slate-400">
            Every tool shares one global model switcher, persistent workspace
            storage, and instant{' '}
            <span className="text-slate-200 font-medium">⌘K</span> navigation.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {BENTO_FEATURES.map((feat, idx) => {
            const Icon = feat.icon;
            return (
              <motion.div
                key={feat.title}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.3, delay: idx * 0.04 }}
                whileHover={{ y: -4 }}
                className={feat.span}
              >
                <Link
                  href={isSignedIn ? feat.href : '/sign-up'}
                  className={`group relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br ${feat.gradient} bg-white/[0.03] p-6 backdrop-blur-md hover:border-indigo-400/40 hover:shadow-xl hover:shadow-indigo-500/10 transition-all`}
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] group-hover:scale-105 transition-transform">
                        <Icon className={`h-5 w-5 ${feat.iconColor}`} />
                      </div>
                      <span className="rounded-full border border-white/10 bg-black/30 px-2.5 py-1 text-[10px] font-bold tracking-wider text-slate-300">
                        {feat.badge}
                      </span>
                    </div>

                    <div className="space-y-2">
                      <h3 className="text-lg font-bold text-white group-hover:text-indigo-200 transition-colors">
                        {feat.title}
                      </h3>
                      <p className="text-sm leading-relaxed text-slate-300/90">
                        {feat.description}
                      </p>
                    </div>
                  </div>

                  <div className="mt-6 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-300 group-hover:text-indigo-200">
                    <span>{isSignedIn ? 'Launch Studio' : 'Try in AI Suite 2.0'}</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Multi-Provider Architecture Strip */}
      <section id="architecture" className="px-4 sm:px-6 py-12">
        <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-slate-900/90 via-indigo-950/30 to-slate-900/90 p-6 sm:p-10 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2 max-w-xl">
              <span className="text-xs font-bold uppercase tracking-widest text-indigo-400">
                Smart Auto-Fallback Architecture
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold text-white">
                Resilient Multi-Provider Routing
              </h2>
              <p className="text-sm text-slate-400">
                Auto Smart Router dynamically picks the fastest healthy backend
                — or pin any model globally from the top bar.
              </p>
            </div>
            <Link href={isSignedIn ? '/dashboard' : '/sign-up'}>
              <span className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-4 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 transition-colors">
                {isSignedIn ? 'Inspect Live Provider Status' : 'Get Started Free'}
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {PROVIDERS.map((p) => {
              const Icon = p.icon;
              return (
                <div
                  key={p.name}
                  className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <Icon className={`h-5 w-5 ${p.color}`} />
                    <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] font-bold tracking-wider text-slate-300">
                      {p.tag}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-white">{p.name}</h3>
                  <p className="text-xs leading-relaxed text-slate-400">
                    {p.detail}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="px-4 sm:px-6 pt-6">
        <div className="relative overflow-hidden rounded-3xl border border-indigo-400/25 bg-gradient-to-r from-indigo-600/20 via-purple-600/20 to-pink-600/20 p-8 sm:p-12 text-center space-y-5">
          <h2 className="text-2xl sm:text-4xl font-extrabold text-white">
            Ready to step into AI Suite 2.0?
          </h2>
          <p className="mx-auto max-w-xl text-sm sm:text-base text-slate-300">
            Launch your multimodal workspace with streaming chat, live code
            previews, document RAG, and autonomous workflows.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Link href={isSignedIn ? '/dashboard' : '/sign-up'}>
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-full bg-white px-7 py-3 text-sm font-bold text-slate-950 shadow-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                {isSignedIn ? 'Open Command Center' : 'Create Free Account'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </Link>
            {!isSignedIn && (
              <Link href="/sign-in">
                <button
                  type="button"
                  className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-7 py-3 text-sm font-semibold text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  Sign In
                </button>
              </Link>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

export default LandingPage;

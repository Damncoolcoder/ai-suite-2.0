'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@clerk/nextjs';
import { motion } from 'framer-motion';
import TypewriterComponent from 'typewriter-effect';
import {
  ArrowRight,
  Cpu,
  Eye,
  FileSearch,
  Radio,
  Sparkles,
  Swords,
  Workflow,
} from 'lucide-react';

const CAPABILITY_PILLS = [
  { label: 'Multi-Provider Router', icon: Cpu, accent: 'text-indigo-400' },
  { label: 'SSE Streaming', icon: Radio, accent: 'text-emerald-400' },
  { label: 'Vision + Voice', icon: Eye, accent: 'text-fuchsia-400' },
  { label: 'Doc RAG', icon: FileSearch, accent: 'text-cyan-400' },
  { label: 'Agent Workflows', icon: Workflow, accent: 'text-amber-400' },
  { label: 'Model Arena', icon: Swords, accent: 'text-rose-400' },
];

const LandingHero = () => {
  const { isSignedIn } = useAuth();

  return (
    <section className="relative overflow-hidden pt-16 pb-20 sm:pt-24 sm:pb-28 px-4 sm:px-6 text-center">
      {/* Dark Aurora Glow Layers */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-[420px] w-[780px] rounded-full bg-gradient-to-r from-indigo-600/30 via-purple-600/25 to-pink-600/25 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-32 left-1/4 h-[240px] w-[320px] rounded-full bg-cyan-500/15 blur-3xl"
      />

      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
        className="relative z-10 mx-auto max-w-4xl space-y-7"
      >
        {/* 2.0 Shimmer Badge */}
        <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-4 py-1.5 text-xs sm:text-sm font-medium text-indigo-200 shadow-lg shadow-indigo-500/10 backdrop-blur-md">
          <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
          <span>Introducing</span>
          <span className="rounded-full bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white">
            AI SUITE 2.0
          </span>
          <span className="hidden sm:inline text-slate-300">
            • Multimodal AI Command Center
          </span>
        </div>

        {/* Display Title */}
        <div className="space-y-3 text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-extrabold tracking-tight text-white">
          <h1 className="leading-[1.08]">One Workspace for</h1>
          <div className="min-h-[1.2em] text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 via-purple-400 to-pink-500">
            <TypewriterComponent
              options={{
                strings: [
                  'Multimodal Chat.',
                  'Live Code Sandboxes.',
                  'Document RAG.',
                  'Agent Workflows.',
                  'Model Arena Battles.',
                  'Smart Study Labs.',
                ],
                autoStart: true,
                loop: true,
              }}
            />
          </div>
        </div>

        {/* Subtitle */}
        <p className="mx-auto max-w-2xl text-sm sm:text-base md:text-lg font-normal leading-relaxed text-slate-300">
          Switch seamlessly between Gemini 2.5, GPT-4o Mini, local Ollama, and
          Spring AI with token-by-token SSE streaming, cited document retrieval,
          autonomous multi-step agents, and live telemetry.
        </p>

        {/* CTA Row */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 pt-2">
          <Link href={isSignedIn ? '/dashboard' : '/sign-up'}>
            <button
              type="button"
              className="group inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 px-7 py-3.5 text-sm sm:text-base font-semibold text-white shadow-xl shadow-indigo-500/30 hover:scale-[1.03] active:scale-[0.99] transition-all cursor-pointer"
            >
              {isSignedIn ? 'Open Dashboard' : 'Launch AI Suite 2.0 Free'}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </button>
          </Link>

          <Link href={isSignedIn ? '/arena' : '/sign-in'}>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-7 py-3.5 text-sm sm:text-base font-medium text-slate-100 backdrop-blur-md hover:bg-white/10 hover:border-white/25 transition-all cursor-pointer"
            >
              {isSignedIn ? 'Try Model Arena' : 'Sign In to Workspace'}
            </button>
          </Link>
        </div>

        <p className="text-xs text-slate-400">
          Press{' '}
          <kbd className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-[11px] text-slate-300">
            ⌘K
          </kbd>{' '}
          inside the workspace to jump anywhere • Works with cloud & 100% local Ollama
        </p>

        {/* Live Capability Pills */}
        <div className="pt-6 flex flex-wrap items-center justify-center gap-2.5">
          {CAPABILITY_PILLS.map((pill) => {
            const Icon = pill.icon;
            return (
              <div
                key={pill.label}
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs sm:text-sm font-medium text-slate-200 backdrop-blur-md hover:border-indigo-400/40 hover:bg-white/[0.08] transition-colors"
              >
                <Icon className={`h-3.5 w-3.5 ${pill.accent}`} />
                <span>{pill.label}</span>
              </div>
            );
          })}
        </div>
      </motion.div>
    </section>
  );
};

export default LandingHero;

'use client';

import React, { useState } from 'react';
import { Montserrat } from 'next/font/google';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  BrainCircuit,
  Code2,
  FileSearch,
  ImageIcon,
  LayoutDashboard,
  MailPlus,
  MessageSquare,
  Music,
  Podcast,
  RefreshCw,
  Swords,
  Video,
  Workflow,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAIWorkspace } from './theme-provider';

const montserrat = Montserrat({
  weight: ['600', '700'],
  subsets: ['latin'],
});

interface NavRoute {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  badge?: string;
}

interface NavSection {
  title: string;
  routes: NavRoute[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Core Studio',
    routes: [
      {
        label: 'Dashboard',
        href: '/dashboard',
        icon: LayoutDashboard,
        color: 'text-sky-500',
      },
      {
        label: 'Conversation 2.0',
        href: '/conversation',
        icon: MessageSquare,
        color: 'text-violet-500',
        badge: 'SSE',
      },
      {
        label: 'Code Studio',
        href: '/code',
        icon: Code2,
        color: 'text-emerald-500',
        badge: 'LIVE',
      },
      {
        label: 'Doc RAG',
        href: '/docs',
        icon: FileSearch,
        color: 'text-cyan-500',
        badge: 'RAG',
      },
    ],
  },
  {
    title: 'AI 2.0 Labs',
    routes: [
      {
        label: 'Agent Workflows',
        href: '/agent',
        icon: Workflow,
        color: 'text-amber-500',
        badge: 'AUTO',
      },
      {
        label: 'Model Arena',
        href: '/arena',
        icon: Swords,
        color: 'text-rose-500',
        badge: 'VS',
      },
      {
        label: 'Smart Quiz 2.0',
        href: '/quiz',
        icon: BrainCircuit,
        color: 'text-blue-500',
      },
      {
        label: 'Podcast 2.0',
        href: '/podcast',
        icon: Podcast,
        color: 'text-orange-500',
      },
    ],
  },
  {
    title: 'Create & Insights',
    routes: [
      {
        label: 'Email Composer',
        href: '/email',
        icon: MailPlus,
        color: 'text-red-400',
      },
      {
        label: 'Image Studio',
        href: '/image',
        icon: ImageIcon,
        color: 'text-pink-500',
        badge: 'BETA',
      },
      {
        label: 'Music Studio',
        href: '/music',
        icon: Music,
        color: 'text-teal-500',
        badge: 'BETA',
      },
      {
        label: 'Video Studio',
        href: '/video',
        icon: Video,
        color: 'text-orange-400',
        badge: 'BETA',
      },
      {
        label: 'Telemetry & Prompts',
        href: '/analytics',
        icon: BarChart3,
        color: 'text-indigo-500',
      },
    ],
  },
];

interface SidebarProps {
  onNavigate?: () => void;
}

const Sidebar = ({ onNavigate }: SidebarProps) => {
  const pathname = usePathname();
  const { providerStatus, refreshProviderStatus } = useAIWorkspace();
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshProviderStatus();
    } finally {
      setTimeout(() => setRefreshing(false), 350);
    }
  };

  const providers = [
    {
      name: 'Gemini',
      online: Boolean(providerStatus?.gemini?.configured),
    },
    {
      name: 'OpenAI',
      online: Boolean(providerStatus?.openai?.configured),
    },
    {
      name: 'Ollama',
      online: Boolean(providerStatus?.ollama?.reachable),
    },
    {
      name: 'Spring',
      online: Boolean(providerStatus?.spring?.reachable),
    },
  ];

  const activeDefault = providerStatus?.activeDefault || 'Checking...';
  const onlineCount = providers.filter((p) => p.online).length;

  return (
    <aside className="flex h-full flex-col border-r border-slate-200/80 dark:border-white/10 bg-slate-50/95 dark:bg-[#0b1120] text-slate-900 dark:text-slate-100 select-none">
      {/* Brand Header */}
      <div className="px-4 pt-5 pb-4 border-b border-slate-200/70 dark:border-white/[0.06]">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="flex items-center gap-3 group"
        >
          <div className="relative h-9 w-9 shrink-0 rounded-xl bg-gradient-to-br from-indigo-500/20 via-purple-500/20 to-pink-500/20 p-1.5 ring-1 ring-indigo-500/30 transition-transform group-hover:scale-105">
            <div className="relative h-full w-full">
              <Image fill src="/logo.png" alt="AI Suite Logo" className="object-contain" />
            </div>
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <h1
              className={cn(
                'text-lg font-bold tracking-tight text-slate-900 dark:text-white',
                montserrat.className
              )}
            >
              AI Suite
            </h1>
            <span className="inline-flex items-center rounded-full bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white shadow-sm shadow-indigo-500/30">
              2.0
            </span>
          </div>
        </Link>
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_SECTIONS.map((section) => (
          <div key={section.title} className="space-y-1">
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
              {section.title}
            </div>
            {section.routes.map((route) => {
              const isActive =
                pathname === route.href ||
                (route.href !== '/dashboard' && pathname?.startsWith(`${route.href}/`));
              const Icon = route.icon;

              return (
                <Link
                  key={route.href}
                  href={route.href}
                  onClick={onNavigate}
                  className={cn(
                    'relative group flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition-all duration-150',
                    isActive
                      ? 'bg-gradient-to-r from-indigo-500/15 via-purple-500/10 to-transparent text-slate-950 dark:text-white ring-1 ring-indigo-500/25 shadow-sm shadow-indigo-500/10'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/[0.06] hover:text-slate-950 dark:hover:text-white'
                  )}
                >
                  {isActive && (
                    <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-1 rounded-r-full bg-gradient-to-b from-indigo-500 via-purple-500 to-pink-500 shadow-[0_0_10px_rgba(99,102,241,0.8)]" />
                  )}
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-110',
                        route.color
                      )}
                    />
                    <span className="truncate">{route.label}</span>
                  </div>
                  {route.badge && (
                    <span
                      className={cn(
                        'ml-2 rounded-md px-1.5 py-0.5 text-[9px] font-bold tracking-wider transition-colors',
                        route.badge === 'BETA'
                          ? 'bg-gradient-to-r from-indigo-500/20 via-purple-500/20 to-pink-500/20 text-indigo-600 dark:text-pink-300 ring-1 ring-purple-500/30'
                          : isActive
                          ? 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-300'
                          : 'bg-slate-200/80 dark:bg-white/[0.06] text-slate-500 dark:text-slate-400'
                      )}
                    >
                      {route.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom Live Provider Status Card */}
      <div className="p-3 border-t border-slate-200/70 dark:border-white/[0.06]">
        <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-3 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Zap className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Provider Router
              </span>
            </div>
            <button
              type="button"
              onClick={handleRefresh}
              title="Refresh provider status"
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-700 dark:hover:text-white transition-colors cursor-pointer"
            >
              <RefreshCw
                className={cn('h-3 w-3', refreshing && 'animate-spin text-indigo-500')}
              />
            </button>
          </div>

          <div className="flex items-center justify-between text-xs mb-2.5">
            <span className="text-slate-500 dark:text-slate-400">Active</span>
            <span className="font-semibold capitalize text-slate-900 dark:text-white truncate max-w-[130px]">
              {activeDefault}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {providers.map((p) => (
              <div
                key={p.name}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200/70 dark:border-white/[0.06] bg-slate-50/80 dark:bg-black/20 px-2 py-1"
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full shrink-0',
                    p.online
                      ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)]'
                      : 'bg-slate-300 dark:bg-slate-600'
                  )}
                />
                <span
                  className={cn(
                    'text-[11px] font-medium truncate',
                    p.online
                      ? 'text-slate-700 dark:text-slate-200'
                      : 'text-slate-400 dark:text-slate-500'
                  )}
                >
                  {p.name}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400 dark:text-slate-500">
            <span>{providerStatus ? `${onlineCount}/4 ready` : 'Probing...'}</span>
            <span className="text-indigo-500/90 font-medium">Auto-Fallback</span>
          </div>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;

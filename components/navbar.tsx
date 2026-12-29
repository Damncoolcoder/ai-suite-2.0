'use client';

import React, { useEffect, useState } from 'react';
import { UserButton } from '@clerk/nextjs';
import { Cpu, KeyRound, Moon, Search, Sun } from 'lucide-react';
import MobileSidebar from './mobile-sidebar';
import { useAIWorkspace } from './theme-provider';
import { MODEL_OPTIONS } from '@/lib/types';
import { BYOK_STORAGE_KEY, loadByokKeys } from '@/lib/byok';
import { ApiKeyModal } from './api-key-modal';
import { Button } from './ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';

const Navbar = () => {
  const {
    theme,
    toggleTheme,
    selectedModelId,
    selectedModel,
    setSelectedModelId,
    setCommandOpen,
  } = useAIWorkspace();

  const [mounted, setMounted] = useState(false);
  const [apiKeyModalOpen, setApiKeyModalOpen] = useState(false);
  const [hasCustomByokKey, setHasCustomByokKey] = useState(false);

  useEffect(() => {
    setMounted(true);
    const refreshByok = () => {
      const k = loadByokKeys();
      setHasCustomByokKey(Boolean(k.geminiApiKey || k.hfApiKey || k.openaiApiKey));
    };
    refreshByok();
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === BYOK_STORAGE_KEY || ev.key === null) {
        refreshByok();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/60 bg-background/80 backdrop-blur-xl supports-[backdrop-filter]:bg-background/70">
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
        {/* Left: Mobile Sidebar + Ctrl+K Quick Search */}
        <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
          <MobileSidebar />

          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="group flex items-center justify-between gap-3 w-full max-w-md rounded-xl border border-border/80 bg-muted/50 hover:bg-muted/90 hover:border-indigo-500/40 px-3 py-2 text-sm text-muted-foreground transition-all cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Search className="h-4 w-4 text-muted-foreground group-hover:text-indigo-500 transition-colors shrink-0" />
              <span className="truncate text-xs sm:text-sm">
                Search tools, models, prompts...
              </span>
            </div>
            <kbd className="hidden sm:inline-flex items-center gap-0.5 rounded-md border border-border bg-background/80 px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground shrink-0">
              ⌘K
            </kbd>
          </button>
        </div>

        {/* Right: Live Model Switcher + Theme Toggle + UserButton */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {mounted ? (
            <Select value={selectedModelId} onValueChange={setSelectedModelId}>
              <SelectTrigger
                size="sm"
                className="h-9 w-[155px] sm:w-[215px] rounded-xl border-border/80 bg-muted/40 hover:bg-muted/70 text-xs sm:text-sm font-medium"
                aria-label="Select AI Model"
              >
                <div className="flex items-center gap-2 truncate">
                  <Cpu className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                  <SelectValue placeholder="Select model">
                    <span className="truncate">{selectedModel.label}</span>
                  </SelectValue>
                </div>
              </SelectTrigger>
              <SelectContent align="end" className="w-[290px] rounded-xl">
                {MODEL_OPTIONS.map((m) => (
                  <SelectItem key={m.id} value={m.id} className="py-2 rounded-lg">
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm">{m.label}</span>
                        <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-indigo-600 dark:text-indigo-300">
                          {m.badge}
                        </span>
                      </div>
                      <span className="text-[11px] text-muted-foreground line-clamp-1">
                        {m.description}
                      </span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <div className="h-9 w-[155px] sm:w-[215px] rounded-xl border border-border/60 bg-muted/40" />
          )}

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setApiKeyModalOpen(true)}
            className="relative h-9 w-9 rounded-xl border border-border/60 bg-muted/40 hover:bg-muted/80 cursor-pointer"
            aria-label={
              hasCustomByokKey
                ? 'Manage API Keys (custom key active)'
                : 'Manage API Keys (BYOK)'
            }
            title={
              hasCustomByokKey
                ? 'API Keys (BYOK) — Custom key active'
                : 'API Keys (BYOK)'
            }
          >
            <KeyRound
              className={
                mounted && hasCustomByokKey
                  ? 'h-4 w-4 text-emerald-500'
                  : 'h-4 w-4 text-muted-foreground'
              }
            />
            {mounted && hasCustomByokKey && (
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-background"
              />
            )}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            className="h-9 w-9 rounded-xl border border-border/60 bg-muted/40 hover:bg-muted/80 cursor-pointer"
            aria-label={
              mounted && theme === 'dark'
                ? 'Switch to light mode'
                : 'Switch to dark mode'
            }
            title={
              mounted && theme === 'dark'
                ? 'Switch to light mode'
                : 'Switch to dark mode'
            }
          >
            {mounted ? (
              theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-indigo-500" />
              )
            ) : (
              <Sun className="h-4 w-4 opacity-50" />
            )}
          </Button>

          <div className="flex items-center justify-center min-h-[28px] min-w-[28px]">
            <UserButton />
          </div>
        </div>
      </div>

      <ApiKeyModal
        open={apiKeyModalOpen}
        onOpenChange={setApiKeyModalOpen}
        onKeysChange={setHasCustomByokKey}
      />
    </header>
  );
};

export default Navbar;

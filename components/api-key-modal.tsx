'use client';

import React, { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ByokKeys, loadByokKeys, saveByokKeys } from '@/lib/byok';
import { useAIWorkspace } from './theme-provider';
import { Button } from './ui/button';
import { cn } from '@/lib/utils';

export interface ApiKeyModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onKeysChange?: (hasAnyKey: boolean) => void;
}

interface KeyFieldConfig {
  id: keyof ByokKeys;
  label: string;
  placeholder: string;
  helper: string;
  linkLabel: string;
  linkHref: string;
  accentClass: string;
}

const KEY_FIELDS: KeyFieldConfig[] = [
  {
    id: 'geminiApiKey',
    label: 'Gemini API Key',
    placeholder: 'AIzaSy...',
    helper:
      'Powers all 12 studios (Chat, Code, RAG, Quiz, Podcast, Agent, Arena, Email, Image, Song, and Video) plus Storyboard Director & Nano Banana 2.',
    linkLabel: 'Get free key at Google AI Studio',
    linkHref: 'https://aistudio.google.com/apikey',
    accentClass: 'text-indigo-500 dark:text-indigo-400',
  },
  {
    id: 'hfApiKey',
    label: 'Hugging Face Token',
    placeholder: 'hf_...',
    helper: 'Powers FLUX image synthesis, scene visuals, and MusicGen song generation.',
    linkLabel: 'Create token on Hugging Face',
    linkHref: 'https://huggingface.co/settings/tokens',
    accentClass: 'text-amber-500 dark:text-amber-400',
  },
  {
    id: 'openaiApiKey',
    label: 'OpenAI API Key',
    placeholder: 'sk-...',
    helper:
      'Optional: unlocks GPT-4o models and OpenAI fallback across all 12 studios (Chat, Code, RAG, Quiz, Podcast, Agent, Arena, Email, Image, Song, and Video).',
    linkLabel: 'Manage keys on OpenAI',
    linkHref: 'https://platform.openai.com/api-keys',
    accentClass: 'text-emerald-500 dark:text-emerald-400',
  },
];

function hasConfiguredKeys(keys: ByokKeys): boolean {
  return Boolean(
    keys.geminiApiKey?.trim() || keys.hfApiKey?.trim() || keys.openaiApiKey?.trim()
  );
}

export function ApiKeyModal({ open, onOpenChange, onKeysChange }: ApiKeyModalProps) {
  const { refreshProviderStatus } = useAIWorkspace();
  const [keys, setKeys] = useState<ByokKeys>({
    geminiApiKey: '',
    hfApiKey: '',
    openaiApiKey: '',
  });
  const [savedKeys, setSavedKeys] = useState<ByokKeys>({});
  const [visibleFields, setVisibleFields] = useState<Record<keyof ByokKeys, boolean>>({
    geminiApiKey: false,
    hfApiKey: false,
    openaiApiKey: false,
  });
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      const loaded = loadByokKeys();
      setKeys({
        geminiApiKey: loaded.geminiApiKey || '',
        hfApiKey: loaded.hfApiKey || '',
        openaiApiKey: loaded.openaiApiKey || '',
      });
      setSavedKeys(loaded);
      setVisibleFields({
        geminiApiKey: false,
        hfApiKey: false,
        openaiApiKey: false,
      });
      setStatusMessage(null);
    }
  }, [open]);

  const anyActiveSaved = hasConfiguredKeys(savedKeys);
  const activeCount = [
    savedKeys.geminiApiKey,
    savedKeys.hfApiKey,
    savedKeys.openaiApiKey,
  ].filter((v) => Boolean(v?.trim())).length;

  const toggleVisibility = (field: keyof ByokKeys) => {
    setVisibleFields((prev) => ({ ...prev, [field]: !prev[field] }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: ByokKeys = {
      geminiApiKey: (keys.geminiApiKey || '').trim(),
      hfApiKey: (keys.hfApiKey || '').trim(),
      openaiApiKey: (keys.openaiApiKey || '').trim(),
    };
    saveByokKeys(cleaned);
    setKeys(cleaned);
    setSavedKeys(cleaned);
    const active = hasConfiguredKeys(cleaned);
    onKeysChange?.(active);
    void refreshProviderStatus();
    setStatusMessage(
      active
        ? 'API keys saved to your browser. All 12 studios will use them immediately.'
        : 'Saved. Using default server keys.'
    );
  };

  const handleClearAll = () => {
    const empty: ByokKeys = {
      geminiApiKey: '',
      hfApiKey: '',
      openaiApiKey: '',
    };
    saveByokKeys(empty);
    setKeys(empty);
    setSavedKeys(empty);
    onKeysChange?.(false);
    void refreshProviderStatus();
    setStatusMessage('All custom keys cleared from browser storage.');
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card text-card-foreground shadow-2xl outline-none overflow-hidden">
          {/* Header */}
          <div className="relative border-b border-border/70 bg-gradient-to-br from-indigo-500/10 via-violet-500/[0.06] to-transparent px-6 py-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/20 to-violet-500/20 ring-1 ring-indigo-500/30">
                  <KeyRound className="h-5 w-5 text-indigo-500 dark:text-indigo-400" />
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Dialog.Title className="text-base font-bold tracking-tight text-foreground">
                      API Keys (BYOK)
                    </Dialog.Title>
                    {anyActiveSaved && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        {activeCount} Custom {activeCount === 1 ? 'Key' : 'Keys'} Active
                      </span>
                    )}
                  </div>
                  <Dialog.Description className="text-xs leading-relaxed text-muted-foreground">
                    If the server&apos;s default key expires, paste any free Gemini API key (
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-indigo-500 dark:text-indigo-400 underline underline-offset-2 hover:opacity-80"
                    >
                      aistudio.google.com/apikey
                    </a>
                    ), OpenAI key, or Hugging Face token here — pasted keys power{' '}
                    <strong className="text-foreground">all 12 studios</strong> (Chat, Code, RAG,
                    Quiz, Podcast, Agent, Arena, Email, Image, Song, and Video) instantly with no
                    rebuild needed!
                  </Dialog.Description>
                </div>
              </div>

              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close API Keys dialog"
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>
          </div>

          {/* Form Body */}
          <form onSubmit={handleSave} className="p-6 space-y-5">
            {/* Local-only privacy note */}
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.07] px-3.5 py-2.5 text-xs text-muted-foreground">
              <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
              <span>
                Keys are stored <strong className="text-foreground">only in your browser&apos;s localStorage</strong> and sent per-request via HTTPS headers. Never persisted on our server.
              </span>
            </div>

            {/* Key Inputs */}
            <div className="space-y-4">
              {KEY_FIELDS.map((field) => {
                const value = keys[field.id] || '';
                const isSavedActive = Boolean(savedKeys[field.id]?.trim());
                const isVisible = visibleFields[field.id];

                return (
                  <div key={field.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor={`byok-${field.id}`}
                          className="text-xs font-semibold text-foreground"
                        >
                          {field.label}
                        </label>
                        {isSavedActive && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-300">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            Active
                          </span>
                        )}
                      </div>
                      <a
                        href={field.linkHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cn(
                          'inline-flex items-center gap-1 text-[11px] font-medium hover:underline underline-offset-2',
                          field.accentClass
                        )}
                      >
                        {field.linkLabel}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    <div className="relative">
                      <input
                        id={`byok-${field.id}`}
                        type={isVisible ? 'text' : 'password'}
                        value={value}
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={field.placeholder}
                        onChange={(e) => {
                          setKeys((prev) => ({ ...prev, [field.id]: e.target.value }));
                          setStatusMessage(null);
                        }}
                        className="w-full rounded-xl border border-border bg-background/90 pl-3.5 pr-10 py-2.5 text-xs font-mono text-foreground placeholder:text-muted-foreground/70 outline-none focus:border-indigo-500/60 focus:ring-2 focus:ring-indigo-500/20 transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => toggleVisibility(field.id)}
                        aria-label={isVisible ? `Hide ${field.label}` : `Show ${field.label}`}
                        title={isVisible ? 'Hide key' : 'Show key'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                      >
                        {isVisible ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>

                    <p className="text-[11px] text-muted-foreground">{field.helper}</p>
                  </div>
                );
              })}
            </div>

            {statusMessage && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-600 dark:text-emerald-300">
                <Check className="h-4 w-4 shrink-0" />
                <span>{statusMessage}</span>
              </div>
            )}

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/70">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleClearAll}
                disabled={!anyActiveSaved && !hasConfiguredKeys(keys)}
                className="rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-300 border-border/80 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                Clear All
              </Button>

              <div className="flex items-center gap-2">
                <Dialog.Close asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="rounded-xl cursor-pointer"
                  >
                    Close
                  </Button>
                </Dialog.Close>
                <Button
                  type="submit"
                  size="sm"
                  className="rounded-xl bg-gradient-to-r from-indigo-500 via-violet-500 to-purple-500 text-white font-semibold hover:opacity-95 shadow-sm cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                  Save Keys
                </Button>
              </div>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export default ApiKeyModal;

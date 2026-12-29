'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { MODEL_OPTIONS, type ModelOption, type ProviderStatusResponse } from '@/lib/types';
import { getByokHeaders } from '@/lib/byok';
import {
  loadSelectedModelId,
  loadTheme,
  saveSelectedModelId,
  saveTheme,
} from '@/lib/storage';

const LEGACY_MODEL_ID_MAP: Record<string, string> = {
  'gemini-2.5-flash': 'gemini-3.5-flash',
  'gemini-2.5-flash-lite': 'gemini-3.5-flash-lite',
  'gemini-2.0-flash': 'gemini-flash-latest',
};

interface AIWorkspaceContextValue {
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  setTheme: (t: 'dark' | 'light') => void;
  selectedModelId: string;
  selectedModel: ModelOption;
  setSelectedModelId: (id: string) => void;
  providerStatus: ProviderStatusResponse | null;
  refreshProviderStatus: () => Promise<void>;
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
}

const AIWorkspaceContext = createContext<AIWorkspaceContextValue | null>(null);

export function AIWorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { isSignedIn } = useAuth();
  const [theme, setThemeState] = useState<'dark' | 'light'>('dark');
  const [selectedModelId, setSelectedModelIdState] = useState<string>('auto');
  const [providerStatus, setProviderStatus] = useState<ProviderStatusResponse | null>(null);
  const [commandOpen, setCommandOpen] = useState<boolean>(false);

  useEffect(() => {
    const t = loadTheme();
    setThemeState(t);
    document.documentElement.classList.toggle('dark', t === 'dark');

    const rawId = loadSelectedModelId();
    const migrated = LEGACY_MODEL_ID_MAP[rawId] || rawId;
    const validId = MODEL_OPTIONS.some((m) => m.id === migrated) ? migrated : 'auto';
    setSelectedModelIdState(validId);
    if (validId !== rawId) {
      saveSelectedModelId(validId);
    }
  }, []);

  const setTheme = useCallback((t: 'dark' | 'light') => {
    setThemeState(t);
    saveTheme(t);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', t === 'dark');
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  }, [theme, setTheme]);

  const setSelectedModelId = useCallback((id: string) => {
    setSelectedModelIdState(id);
    saveSelectedModelId(id);
  }, []);

  const refreshProviderStatus = useCallback(async () => {
    if (!isSignedIn) return;
    try {
      const res = await fetch('/api/v2/status', {
        cache: 'no-store',
        headers: getByokHeaders(),
      });
      if (res.ok) {
        const data = (await res.json()) as ProviderStatusResponse;
        setProviderStatus(data);
      }
    } catch {
      // ignore offline status fetch
    }
  }, [isSignedIn]);

  useEffect(() => {
    if (isSignedIn) {
      refreshProviderStatus();
    }
  }, [isSignedIn, refreshProviderStatus]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const selectedModel = useMemo(
    () => MODEL_OPTIONS.find((m) => m.id === selectedModelId) || MODEL_OPTIONS[0],
    [selectedModelId]
  );

  const value = useMemo(
    () => ({
      theme,
      toggleTheme,
      setTheme,
      selectedModelId,
      selectedModel,
      setSelectedModelId,
      providerStatus,
      refreshProviderStatus,
      commandOpen,
      setCommandOpen,
    }),
    [
      theme,
      toggleTheme,
      setTheme,
      selectedModelId,
      selectedModel,
      setSelectedModelId,
      providerStatus,
      refreshProviderStatus,
      commandOpen,
    ]
  );

  return <AIWorkspaceContext.Provider value={value}>{children}</AIWorkspaceContext.Provider>;
}

export function useAIWorkspace(): AIWorkspaceContextValue {
  const ctx = useContext(AIWorkspaceContext);
  if (!ctx) {
    throw new Error('useAIWorkspace must be used inside AIWorkspaceProvider');
  }
  return ctx;
}

// Shared BYOK (Bring Your Own Key) helper for both client headers and server route handlers.
// Keys entered in the UI stay strictly in browser localStorage and are forwarded per-request via headers.

export const BYOK_STORAGE_KEY = 'aisuite2_byok_keys';

export interface ByokKeys {
  geminiApiKey?: string;
  openaiApiKey?: string;
  hfApiKey?: string;
}

export function loadByokKeys(): ByokKeys {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(BYOK_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as ByokKeys;
    return {
      geminiApiKey: (parsed.geminiApiKey || '').trim(),
      openaiApiKey: (parsed.openaiApiKey || '').trim(),
      hfApiKey: (parsed.hfApiKey || '').trim(),
    };
  } catch {
    return {};
  }
}

export function saveByokKeys(keys: ByokKeys): void {
  if (typeof window === 'undefined') return;
  try {
    const cleaned: ByokKeys = {
      geminiApiKey: (keys.geminiApiKey || '').trim(),
      openaiApiKey: (keys.openaiApiKey || '').trim(),
      hfApiKey: (keys.hfApiKey || '').trim(),
    };
    window.localStorage.setItem(BYOK_STORAGE_KEY, JSON.stringify(cleaned));
  } catch {
    // ignore storage errors
  }
}

export function getByokHeaders(): Record<string, string> {
  const keys = loadByokKeys();
  const headers: Record<string, string> = {};
  if (keys.geminiApiKey) headers['x-gemini-api-key'] = keys.geminiApiKey;
  if (keys.openaiApiKey) headers['x-openai-api-key'] = keys.openaiApiKey;
  if (keys.hfApiKey) headers['x-hf-api-key'] = keys.hfApiKey;
  return headers;
}

export function resolveServerKey(req: Request, headerName: string, envName: string): string {
  const fromHeader = (req.headers.get(headerName) || '').trim();
  if (fromHeader) return fromHeader;
  return (process.env[envName] || '').trim();
}

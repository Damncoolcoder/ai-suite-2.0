import type { ProviderId, ProviderStatusResponse } from './types';

export interface RouterMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  imageDataUrl?: string;
}

export interface GenerateOptions {
  messages: RouterMessage[];
  systemPrompt?: string;
  provider?: ProviderId;
  model?: string;
  temperature?: number;
  jsonMode?: boolean;
  maxTokens?: number;
  geminiApiKey?: string;
  openaiApiKey?: string;
}

export interface GenerateResult {
  text: string;
  provider: string;
  model: string;
  latencyMs: number;
}

const GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-flash-latest',
  'gemini-3.1-flash-lite',
  'gemini-3-flash-preview',
];

const LEGACY_GEMINI_MODEL_MAP: Record<string, string> = {
  'gemini-2.5-flash': 'gemini-3.5-flash',
  'gemini-2.5-flash-lite': 'gemini-3.5-flash-lite',
  'gemini-2.0-flash': 'gemini-flash-latest',
  'gemini-1.5-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-pro': 'gemini-3.5-flash',
};

function normalizeGeminiModel(model?: string): string {
  if (!model || model === 'auto') return 'gemini-3.5-flash';
  const mapped = LEGACY_GEMINI_MODEL_MAP[model];
  if (mapped) return mapped;
  return model.startsWith('gemini') || model.startsWith('gemma') ? model : 'gemini-3.5-flash';
}

function getEnv(key: string): string {
  return (process.env[key] || '').trim();
}

function parseDataUrl(dataUrl?: string): { mimeType: string; data: string } | null {
  if (!dataUrl || !dataUrl.startsWith('data:')) return null;
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

export async function getProviderStatus(overrides?: {
  geminiApiKey?: string;
  openaiApiKey?: string;
}): Promise<ProviderStatusResponse> {
  const geminiKey = (overrides?.geminiApiKey || '').trim() || getEnv('GEMINI_API_KEY');
  const openaiKey = (overrides?.openaiApiKey || '').trim() || getEnv('OPENAI_API_KEY');
  const ollamaUrl = getEnv('OLLAMA_URL') || 'http://127.0.0.1:11434';
  const springUrl = getEnv('SPRING_BACKEND_URL') || 'http://127.0.0.1:8085';

  let ollamaReachable = false;
  let ollamaModels: string[] = [];
  try {
    const res = await fetch(`${ollamaUrl}/api/tags`, {
      signal: AbortSignal.timeout(1500),
      cache: 'no-store',
    });
    if (res.ok) {
      ollamaReachable = true;
      const data = await res.json();
      ollamaModels = Array.isArray(data?.models)
        ? data.models.map((m: { name?: string }) => m.name || '').filter(Boolean)
        : [];
    }
  } catch {
    ollamaReachable = false;
  }

  let springReachable = false;
  try {
    const res = await fetch(springUrl, {
      signal: AbortSignal.timeout(1200),
      cache: 'no-store',
    });
    springReachable = res.status < 600;
  } catch {
    springReachable = false;
  }

  const activeDefault = geminiKey
    ? 'gemini-3.5-flash'
    : openaiKey
      ? 'gpt-4o-mini'
      : ollamaModels.length > 0
        ? `ollama:${ollamaModels[0]}`
        : springReachable
          ? 'spring-ai'
          : 'none';

  return {
    gemini: { configured: Boolean(geminiKey), defaultModel: 'gemini-3.5-flash' },
    openai: { configured: Boolean(openaiKey), defaultModel: 'gpt-4o-mini' },
    ollama: { reachable: ollamaReachable, models: ollamaModels },
    spring: { reachable: springReachable, url: springUrl },
    activeDefault,
  };
}

function buildGeminiPayload(opts: GenerateOptions) {
  const contents = opts.messages
    .filter((m) => m.role !== 'system')
    .map((m) => {
      const parts: Array<Record<string, unknown>> = [];
      if (m.content) parts.push({ text: m.content });
      const img = parseDataUrl(m.imageDataUrl);
      if (img) {
        parts.push({ inline_data: { mime_type: img.mimeType, data: img.data } });
      }
      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: parts.length > 0 ? parts : [{ text: ' ' }],
      };
    });

  const systemTexts = [
    opts.systemPrompt,
    ...opts.messages.filter((m) => m.role === 'system').map((m) => m.content),
  ].filter(Boolean);

  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature: opts.temperature ?? 0.65,
      maxOutputTokens: opts.maxTokens ?? 4096,
      ...(opts.jsonMode ? { responseMimeType: 'application/json' } : {}),
    },
  };

  if (systemTexts.length > 0) {
    body.systemInstruction = { parts: [{ text: systemTexts.join('\n\n') }] };
  }

  return body;
}

async function callGemini(opts: GenerateOptions): Promise<GenerateResult> {
  const apiKey = (opts.geminiApiKey || '').trim() || getEnv('GEMINI_API_KEY');
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured');

  const preferred = normalizeGeminiModel(opts.model);
  const candidates = [preferred, ...GEMINI_FALLBACK_MODELS.filter((m) => m !== preferred)];
  const body = buildGeminiPayload(opts);

  let lastError = 'Gemini request failed';
  for (const model of candidates) {
    const started = Date.now();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      lastError = `Gemini ${model} (${res.status}): ${errText.slice(0, 220)}`;
      if (res.status === 404 || res.status === 429 || res.status === 503) {
        continue;
      }
      throw new Error(lastError);
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p: { text?: string }) => p.text || '').join('').trim();
    if (!text) {
      lastError = `Gemini ${model} returned an empty response`;
      continue;
    }
    return {
      text,
      provider: 'gemini',
      model,
      latencyMs: Date.now() - started,
    };
  }
  throw new Error(lastError);
}

async function callOpenAI(opts: GenerateOptions): Promise<GenerateResult> {
  const apiKey = (opts.openaiApiKey || '').trim() || getEnv('OPENAI_API_KEY');
  if (!apiKey) throw new Error('OPENAI_API_KEY is not configured');

  const model = opts.model && opts.model !== 'auto' ? opts.model : 'gpt-4o-mini';
  const started = Date.now();
  const messages: Array<Record<string, unknown>> = [];
  if (opts.systemPrompt) {
    messages.push({ role: 'system', content: opts.systemPrompt });
  }
  for (const m of opts.messages) {
    if (m.imageDataUrl) {
      messages.push({
        role: m.role,
        content: [
          { type: 'text', text: m.content || 'Analyze this image.' },
          { type: 'image_url', image_url: { url: m.imageDataUrl } },
        ],
      });
    } else {
      messages.push({ role: m.role, content: m.content });
    }
  }

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: opts.temperature ?? 0.65,
      max_tokens: opts.maxTokens ?? 4096,
      ...(opts.jsonMode ? { response_format: { type: 'json_object' } } : {}),
    }),
    signal: AbortSignal.timeout(45000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`OpenAI ${model} (${res.status}): ${errText.slice(0, 220)}`);
  }

  const data = await res.json();
  const text = (data?.choices?.[0]?.message?.content || '').trim();
  if (!text) throw new Error('OpenAI returned an empty response');

  return {
    text,
    provider: 'openai',
    model,
    latencyMs: Date.now() - started,
  };
}

async function callOllama(opts: GenerateOptions): Promise<GenerateResult> {
  const ollamaUrl = getEnv('OLLAMA_URL') || 'http://127.0.0.1:11434';
  const started = Date.now();
  let model = opts.model && opts.model !== 'auto' ? opts.model : 'llama3.2:3b';

  const tagsRes = await fetch(`${ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(2500) });
  if (!tagsRes.ok) throw new Error('Ollama is not reachable');
  const tagsData = await tagsRes.json();
  const installed: string[] = Array.isArray(tagsData?.models)
    ? tagsData.models.map((m: { name?: string }) => m.name || '').filter(Boolean)
    : [];

  if (installed.length === 0) {
    throw new Error('Ollama is running but no models are installed. Run: ollama pull llama3.2:3b');
  }
  if (!installed.includes(model)) {
    model = installed[0];
  }

  const messages = [
    ...(opts.systemPrompt ? [{ role: 'system', content: opts.systemPrompt }] : []),
    ...opts.messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  const res = await fetch(`${ollamaUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, stream: false }),
    signal: AbortSignal.timeout(90000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Ollama (${res.status}): ${errText.slice(0, 220)}`);
  }

  const data = await res.json();
  const text = (data?.message?.content || '').trim();
  if (!text) throw new Error('Ollama returned an empty response');

  return {
    text,
    provider: 'ollama',
    model,
    latencyMs: Date.now() - started,
  };
}

async function callSpring(opts: GenerateOptions): Promise<GenerateResult> {
  const springUrl = getEnv('SPRING_BACKEND_URL') || 'http://127.0.0.1:8085';
  const started = Date.now();
  const lastUser = [...opts.messages].reverse().find((m) => m.role === 'user')?.content || '';
  const combined = opts.systemPrompt ? `${opts.systemPrompt}\n\n${lastUser}` : lastUser;

  const res = await fetch(`${springUrl}/chat?message=${encodeURIComponent(combined)}`, {
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Spring AI backend (${res.status}): ${errText.slice(0, 220)}`);
  }
  const text = (await res.text()).trim();
  return {
    text,
    provider: 'spring',
    model: 'spring-ai-ollama',
    latencyMs: Date.now() - started,
  };
}

export async function generateText(opts: GenerateOptions): Promise<GenerateResult> {
  const requested = opts.provider || 'auto';

  if (requested === 'gemini') return callGemini(opts);
  if (requested === 'openai') return callOpenAI(opts);
  if (requested === 'ollama') return callOllama(opts);
  if (requested === 'spring') return callSpring(opts);

  const errors: string[] = [];
  if ((opts.geminiApiKey || '').trim() || getEnv('GEMINI_API_KEY')) {
    try {
      return await callGemini({ ...opts, model: normalizeGeminiModel(opts.model) });
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  if ((opts.openaiApiKey || '').trim() || getEnv('OPENAI_API_KEY')) {
    try {
      return await callOpenAI({ ...opts, model: 'gpt-4o-mini' });
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  try {
    return await callOllama({ ...opts, model: 'llama3.2:3b' });
  } catch (e) {
    errors.push(e instanceof Error ? e.message : String(e));
  }
  try {
    return await callSpring(opts);
  } catch (e) {
    errors.push(e instanceof Error ? e.message : String(e));
  }

  throw new Error(
    `No AI provider succeeded. Configure GEMINI_API_KEY, OPENAI_API_KEY, or pull an Ollama model (ollama pull llama3.2:3b). Details: ${errors.join(' | ')}`
  );
}

export function streamTextSSE(opts: GenerateOptions): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const send = (controller: ReadableStreamDefaultController<Uint8Array>, payload: Record<string, unknown>) => {
    controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
  };

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const started = Date.now();
      const apiKey = (opts.geminiApiKey || '').trim() || getEnv('GEMINI_API_KEY');
      const useGeminiStream =
        Boolean(apiKey) &&
        (!opts.provider || opts.provider === 'auto' || opts.provider === 'gemini');

      if (useGeminiStream) {
        const preferred = normalizeGeminiModel(opts.model);
        const candidates = [preferred, ...GEMINI_FALLBACK_MODELS.filter((m) => m !== preferred)];
        const body = buildGeminiPayload(opts);

        for (const model of candidates) {
          try {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
            const res = await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
              signal: AbortSignal.timeout(60000),
            });

            if (!res.ok || !res.body) {
              if (res.status === 404 || res.status === 429 || res.status === 503) continue;
              break;
            }

            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';
            let emittedAny = false;

            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split('\n');
              buffer = lines.pop() || '';
              for (const rawLine of lines) {
                const line = rawLine.trim();
                if (!line.startsWith('data:')) continue;
                const jsonStr = line.slice(5).trim();
                if (!jsonStr || jsonStr === '[DONE]') continue;
                try {
                  const parsed = JSON.parse(jsonStr);
                  const parts = parsed?.candidates?.[0]?.content?.parts || [];
                  const delta = parts.map((p: { text?: string }) => p.text || '').join('');
                  if (delta) {
                    emittedAny = true;
                    send(controller, { delta });
                  }
                } catch {
                  // skip partial chunk
                }
              }
            }

            if (emittedAny) {
              send(controller, {
                done: true,
                provider: 'gemini',
                model,
                latencyMs: Date.now() - started,
              });
              controller.close();
              return;
            }
          } catch {
            // fall through to next candidate or generateText fallback
          }
        }
      }

      // Universal fallback: run generateText and emit smooth streamed chunks
      try {
        const result = await generateText(opts);
        const chunkSize = 48;
        for (let i = 0; i < result.text.length; i += chunkSize) {
          send(controller, { delta: result.text.slice(i, i + chunkSize) });
        }
        send(controller, {
          done: true,
          provider: result.provider,
          model: result.model,
          latencyMs: result.latencyMs,
        });
      } catch (err) {
        send(controller, {
          error: err instanceof Error ? err.message : 'Generation failed',
        });
      } finally {
        controller.close();
      }
    },
  });
}

export function extractJsonFromText<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBracket = cleaned.indexOf('[');
    const firstBrace = cleaned.indexOf('{');
    const start =
      firstBracket !== -1 && (firstBrace === -1 || firstBracket < firstBrace)
        ? firstBracket
        : firstBrace;
    const end =
      start === firstBracket ? cleaned.lastIndexOf(']') : cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    }
    throw new Error('Could not parse structured JSON from model output');
  }
}

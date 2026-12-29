export type ProviderId = 'auto' | 'gemini' | 'openai' | 'ollama' | 'spring';

export interface ModelOption {
  id: string;
  label: string;
  provider: ProviderId;
  model: string;
  badge: string;
  description: string;
  supportsVision?: boolean;
}

export const MODEL_OPTIONS: ModelOption[] = [
  {
    id: 'auto',
    label: 'Auto Smart Router',
    provider: 'auto',
    model: 'auto',
    badge: 'AUTO',
    description: 'Automatically selects the fastest available provider (Gemini → OpenAI → Ollama → Spring)',
    supportsVision: true,
  },
  {
    id: 'gemini-3.5-flash',
    label: 'Gemini 3.5 Flash',
    provider: 'gemini',
    model: 'gemini-3.5-flash',
    badge: 'FAST',
    description: 'Flagship balance of reasoning, speed, and multimodal vision',
    supportsVision: true,
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
    badge: 'ULTRA',
    description: 'Ultra-low-latency generation for rapid chat, quizzes, and workflows',
    supportsVision: true,
  },
  {
    id: 'gemini-flash-latest',
    label: 'Gemini Flash Latest',
    provider: 'gemini',
    model: 'gemini-flash-latest',
    badge: 'VISION',
    description: 'Always-current multimodal Gemini Flash alias',
    supportsVision: true,
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash-Lite',
    provider: 'gemini',
    model: 'gemini-3.1-flash-lite',
    badge: 'LITE',
    description: 'Compact high-speed model ideal for Arena comparisons',
    supportsVision: true,
  },
  {
    id: 'openai-gpt-4o-mini',
    label: 'GPT-4o Mini',
    provider: 'openai',
    model: 'gpt-4o-mini',
    badge: 'OPENAI',
    description: 'Fast OpenAI chat and vision model',
    supportsVision: true,
  },
  {
    id: 'ollama-local',
    label: 'Local Ollama',
    provider: 'ollama',
    model: 'llama3.2:3b',
    badge: 'LOCAL',
    description: '100% private on-device LLM via Ollama (port 11434)',
    supportsVision: false,
  },
  {
    id: 'spring-ai',
    label: 'Spring AI Backend',
    provider: 'spring',
    model: 'spring-ollama',
    badge: 'JAVA',
    description: 'Routes through the local Spring Boot backend (port 8085)',
    supportsVision: false,
  },
];

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  imageDataUrl?: string;
  model?: string;
  provider?: string;
  latencyMs?: number;
  createdAt: number;
}

export interface ChatThread {
  id: string;
  title: string;
  tool: 'conversation' | 'code';
  messages: ChatMessage[];
  updatedAt: number;
}

export interface DocChunk {
  id: string;
  index: number;
  text: string;
}

export interface DocItem {
  id: string;
  name: string;
  size: number;
  content: string;
  chunks: DocChunk[];
  createdAt: number;
}

export interface RagCitation {
  chunkIndex: number;
  docName: string;
  excerpt: string;
  score: number;
}

export interface QuizQuestionV2 {
  question: string;
  options: string[];
  correct: number;
  hint?: string;
  explanation?: string;
  subtopic?: string;
}

export interface QuizRecord {
  id: string;
  topic: string;
  difficulty: string;
  score: number;
  total: number;
  accuracy: number;
  createdAt: number;
}

export interface PodcastBrief {
  id: string;
  url: string;
  title: string;
  executiveSummary: string;
  chapters: { timestamp: string; title: string; summary: string }[];
  keyTakeaways: string[];
  quotes: string[];
  actionItems: string[];
  transcriptExcerpt?: string;
  createdAt: number;
}

export interface UsageEvent {
  id: string;
  tool: string;
  provider: string;
  model: string;
  latencyMs: number;
  promptChars: number;
  responseChars: number;
  createdAt: number;
}

export interface ArenaVote {
  id: string;
  prompt: string;
  leftModel: string;
  rightModel: string;
  winner: 'left' | 'right' | 'tie';
  leftMs: number;
  rightMs: number;
  createdAt: number;
}

export interface WorkflowStepResult {
  id: string;
  title: string;
  tool: string;
  status: 'pending' | 'running' | 'done' | 'error';
  output: string;
  provider?: string;
  model?: string;
  latencyMs?: number;
}

export interface WorkflowRun {
  id: string;
  preset: string;
  goal: string;
  steps: WorkflowStepResult[];
  createdAt: number;
}

export interface PromptTemplate {
  id: string;
  title: string;
  category: 'conversation' | 'code' | 'docs' | 'email' | 'agent';
  prompt: string;
  description: string;
}

export interface ProviderStatusResponse {
  gemini: { configured: boolean; defaultModel: string };
  openai: { configured: boolean; defaultModel: string };
  ollama: { reachable: boolean; models: string[] };
  spring: { reachable: boolean; url: string };
  activeDefault: string;
}

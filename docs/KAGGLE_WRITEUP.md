# AI Suite 2.0: Building a Resilient, Multi-Provider Multimodal AI Workspace (12 Studios, Cited PDF RAG, Live Code Sandbox & BYOK Architecture)

**Author:** Syed Imaaz Ali ([GitHub: @Damncoolcoder](https://github.com/Damncoolcoder/ai-suite-2.0) · [Kaggle: @imaazali](https://www.kaggle.com/imaazali))  
**Repository:** https://github.com/Damncoolcoder/ai-suite-2.0

---

## 1. Executive Summary & Problem Statement

Most AI web applications suffer from three recurring production pitfalls:
1. **Single-Provider Lock-In & Key Fragility:** Hardcoding one LLM model or API key causes the entire product to fail the moment a model version retires, hits a rate limit, or an evaluation key expires.
2. **Fragmented Workflows:** Users bounce between separate apps for streaming chat, UI prototyping, chatting with PDFs, studying from YouTube lectures, evaluating models side-by-side, and generating media.
3. **Stateless, Ungrounded Demos:** Refreshing the browser wipes threads and scores, while LLM answers over user documents lack verifiable chunk citations.

**AI Suite 2.0** solves all three by uniting **12 specialized AI studios** inside one cohesive **Next.js 15 + TypeScript + Clerk + Spring Boot** platform backed by a **Multi-Provider AI Router**, **Universal Browser-Local BYOK (Bring Your Own Key)**, zero-dependency **PDF + BM25 Cited RAG**, an isolated **Live HTML/CSS/JS Code Sandbox**, and **expiration-proof media fallback chains**.

![AI Suite 2.0 Command Center](https://raw.githubusercontent.com/Damncoolcoder/ai-suite-2.0/main/docs/screenshots/02_command_center.png)

---

## 2. System Architecture & Key Engineering Decisions

### 2.1 Multi-Provider AI Router + Legacy Model Migration (`lib/ai-router.ts`)
Rather than coupling UI components to a single SDK, all 11 `/api/v2/*` endpoints route through a unified server-side router supporting:
- **Google Gemini 3.5 Flash / 3.5 Flash-Lite / Flash Latest / 3.1 Flash-Lite** (native `streamGenerateContent?alt=sse` streaming + multimodal vision)
- **OpenAI GPT-4o Mini** (optional cloud secondary)
- **Local Ollama** (`127.0.0.1:11434`, auto-detecting installed local models for 100% private offline inference)
- **Hardened Spring Boot + Spring AI Backend** (`backend/`, port `8085`, with all v1 hardcoded tokens removed in favor of environment variables)

A built-in `normalizeGeminiModel()` mapper automatically migrates retired model IDs saved in `localStorage` (e.g., `gemini-2.5-flash` → `gemini-3.5-flash`), preventing silent `404` failures across model generations.

### 2.2 Universal BYOK (Bring Your Own Key) Without Redeployment (`lib/byok.ts`)
To make public demos resilient even when server API keys expire:
- Users can click the **API Keys** button in the top navbar to supply personal Gemini, Hugging Face, or OpenAI keys.
- Keys stay **strictly in browser `localStorage`** and are forwarded per-request via `x-gemini-api-key`, `x-openai-api-key`, and `x-hf-api-key` headers across **all 12 studios**.
- Exported **JSON Workspace Backups** explicitly strip all API keys by design.

![Landing 2.0 & Architecture](https://raw.githubusercontent.com/Damncoolcoder/ai-suite-2.0/main/docs/screenshots/01_landing_hero.png)

---

## 3. Core AI Studios Deep Dive

### 3.1 Conversation Studio 2.0 — SSE Streaming, Vision & Hands-Free Voice
- Token-by-token **Server-Sent Events (SSE)** streaming with `AbortController` stop support and per-message provider/model/latency badges.
- **Multimodal Vision**: Drag-and-drop, paste, or upload architecture diagrams and screenshots directly into the chat payload.
- **Hands-Free Voice Mode**: Built on the browser **Web Speech API** (zero extra API cost) — speak naturally, auto-submit on pause, and listen to spoken AI responses automatically.

![Conversation Studio 2.0](https://raw.githubusercontent.com/Damncoolcoder/ai-suite-2.0/main/docs/screenshots/03_conversation_vision.png)

### 3.2 Interactive Code Studio 2.0 + Live HTML/CSS/JS Sandbox
- Persistent coding threads with language presets, full `.hljs-*` syntax highlighting, and 1-click **Explain**, **Refactor**, **Find Bugs**, **Write Unit Tests**, and **Optimize Big-O** action chips.
- Automatically detects self-contained ````html```` code blocks and renders them live in an isolated split-pane `<iframe sandbox="allow-scripts" srcDoc={...} />` with Refresh and `.html` download.

![Code Studio & Live Sandbox](https://raw.githubusercontent.com/Damncoolcoder/ai-suite-2.0/main/docs/screenshots/04_code_sandbox.png)

### 3.3 Document RAG Studio — Zero-Dependency PDF Extraction & BM25 Cited Retrieval
- Includes a lightweight, zero-dependency browser **PDF text extractor** (`lib/file-extract.ts`, handling `FlateDecode` streams via native `DecompressionStream` and `Tj`/`TJ` PDF text operators) alongside `.md`, `.txt`, `.csv`, and `.json`.
- Splits documents into overlapping ~900-character chunks and ranks them with a hybrid **BM25 + TF-IDF + phrase-boost** retriever (`app/api/v2/rag/route.ts`).
- Enforces strict grounded prompting so every answer includes inline `[Source #N]` markers paired with expandable **Retrieved Source Chunk** cards and match-% scores.

![Document RAG Studio](https://raw.githubusercontent.com/Damncoolcoder/ai-suite-2.0/main/docs/screenshots/05_doc_rag_citations.png)

---

## 4. AI 2.0 Labs: Agents, Evaluation Arena, Universal Quiz & Podcast

### 4.1 Agentic Workflow Studio (3-Step Chained Execution)
Chains three specialized LLM calls sequentially—passing each step's structured output as context to the next—for **Product Launch Blueprint** (*Spec → Starter HTML Prototype → Launch Email*), **Lecture Study Kit**, **System Architect**, or **Custom Goals**, with per-step latency telemetry and 1-click Markdown export.

![Agentic Workflow Studio](https://raw.githubusercontent.com/Damncoolcoder/ai-suite-2.0/main/docs/screenshots/06_agent_workflows.png)

### 4.2 Model Arena — Parallel Side-by-Side Benchmarking
Runs two chosen models or personas concurrently via `Promise.allSettled` (`app/api/v2/arena/route.ts`), measuring exact response latency (`ms`) and throughput (`chars/sec`), collecting human preference votes (`Left Wins` / `Tie` / `Right Wins`), and plotting a persistent **Win-Rate Leaderboard**.

![Model Arena](https://raw.githubusercontent.com/Damncoolcoder/ai-suite-2.0/main/docs/screenshots/07_model_arena.png)

### 4.3 Universal Smart Quiz & Podcast Condenser 2.0
- **Universal Smart Quiz** (`/quiz`): Designed for everyday learners of all backgrounds—20 curated topics across 6 categories (*General Knowledge, Science & Space, History & Culture, Business & Life, Arts & Language, Tech & AI*), an instant **Any-Topic** bar, **`.pdf` / Notes upload**, **YouTube-to-Quiz**, **Learn Mode** (instant feedback + streaks) vs **Test Mode**, **AI Hint & 50/50** lifelines, 6 languages, interactive **Study Flashcards**, and `.md` export.
- **Podcast Condenser 2.0** (`/podcast`): Self-contained Node.js YouTube caption extraction (removing v1's external Flask server dependency) + transcript paste fallback, timestamped chapters, quotes, action checklists, and **Ask the Episode** grounded Q&A.

![Universal Smart Quiz Results](https://raw.githubusercontent.com/Damncoolcoder/ai-suite-2.0/main/docs/screenshots/09_smart_quiz_results.png)

---

## 5. Upgraded Beta Creative Studios (Accurate & Expiration-Proof)

### 5.1 Image Studio 2.0 — Exact Prompt Fidelity + Nano Banana Pro / 3 / 2
- Defaults to **exact prompt fidelity** (`autoEnhance: false`, style `None`) so the model respects user intent verbatim, while offering an optional Magic Wand prompt enhancer and 6 style presets.
- Passes native `imageConfig: { aspectRatio }` across **`gemini-3-pro-image` (Nano Banana Pro) → `gemini-nano-banana-3` → `gemini-3.1-flash-image` (Nano Banana 2) → `gemini-2.5-flash-image`** → OpenAI → HF FLUX → **Pollinations.ai FLUX (free, no-key permanent fallback)**.

![Image Studio 2.0](https://raw.githubusercontent.com/Damncoolcoder/ai-suite-2.0/main/docs/screenshots/08_creative_media_image.png)

### 5.2 Song & Music Studio 2.0 — Google Lyria Sung Songs + Offline 5-Track Web Audio Synth
- **Full AI Song Mode**: Calls **Google Lyria (`lyria-3-pro-preview` / `lyria-3-clip-preview` / `lyria-3.5` / `lyria-4`)** to generate complete songs with **real singing vocals** and instrumentation from custom or AI-written lyrics.
- **Interactive 5-Track Synth Studio (Permanent Zero-Key Fallback)**: Composes synced Chords, Melody, Bass, Drums, and Gemini TTS vocals played live via a zero-dependency **Web Audio API Synthesizer** with a 60 FPS `AnalyserNode` spectrum visualizer, live BPM slider, per-stem mutes, and 16-bit PCM **`.WAV`** offline rendering (`OfflineAudioContext`).

![Song and Music Studio 2.0](https://raw.githubusercontent.com/Damncoolcoder/ai-suite-2.0/main/docs/screenshots/10_music_synth_studio.png)

### 5.3 Video Studio 2.0 — Real AI Scene Imagery + Ken Burns `.WebM` Export
- Generates a multi-scene cinematic storyboard and **renders a real AI image for every scene in parallel** (Nano Banana 2 → free permanent Pollinations FLUX fallback).
- Plays scenes at 30 FPS on an HTML5 `<canvas>` with smooth **Ken Burns pan/zoom**, crossfades, toggleable subtitles, synced Web Speech voiceover, per-scene visual regeneration, and 1-click **`.WebM`** export via `canvas.captureStream(30)` + `MediaRecorder`.

---

## 6. Verification, Telemetry & Workspace Portability

- **Clean Production Verification**: `npx tsc --noEmit` (0 errors), `next build` (all 23 static/dynamic routes & 11 `/api/v2/*` API endpoints passing), and Spring Boot Maven `BUILD SUCCESS` with all v1 hardcoded secrets removed.
- **Observability & Portability** (`/analytics`): Recharts telemetry for studio usage and quiz mastery progression, a customizable **Prompt Library** with 1-click studio launch, and **1-Click JSON Workspace Backup & Restore**.

---

**Explore the full source code & setup instructions:**  
👉 **GitHub Repository:** https://github.com/Damncoolcoder/ai-suite-2.0

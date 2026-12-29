# AI Suite 2.0 — Full-Stack Multimodal AI Workspace

[![Next.js 15](https://img.shields.io/badge/Next.js-15.2-000000?style=flat-square&logo=nextdotjs)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Spring Boot](https://img.shields.io/badge/Spring%20Boot-3.4-6DB33F?style=flat-square&logo=springboot&logoColor=white)](https://spring.io/projects/spring-boot)
[![Clerk Auth](https://img.shields.io/badge/Auth-Clerk-6C47FF?style=flat-square)](https://clerk.com)
[![Multi-Provider](https://img.shields.io/badge/AI%20Router-Gemini%20%7C%20OpenAI%20%7C%20Ollama%20%7C%20Spring-4f46e5?style=flat-square)](#multi-provider-router--universal-byok-manager)

**Author:** Syed Imaaz Ali ([@Damncoolcoder](https://github.com/Damncoolcoder) · [Kaggle](https://www.kaggle.com/imaazali))

A full-stack, multi-provider AI workspace built with **Next.js 15**, **React 18**, **Tailwind CSS v4**, **Clerk**, and a companion **Spring Boot + Spring AI** backend (`backend/`) — uniting **12 specialized AI studios**, real-time SSE streaming, client-side PDF & BM25 Document RAG, autonomous 3-step agent pipelines, head-to-head Model Arena evaluation, real AI song/image/video studios, a universal **BYOK (Bring Your Own Key)** manager, and one-click **JSON Workspace Backup & Restore**.

---

## Visual Tour

![AI Suite 2.0 Command Center](docs/screenshots/02_command_center.png)

| Landing 2.0 & Architecture | Conversation Studio 2.0 (SSE + Vision + Voice) |
|---|---|
| ![Landing Hero](docs/screenshots/01_landing_hero.png) | ![Conversation Studio](docs/screenshots/03_conversation_vision.png) |

| Interactive Code Studio + Live HTML/JS Sandbox | Document RAG Studio (PDF + BM25 Citations) |
|---|---|
| ![Code Sandbox](docs/screenshots/04_code_sandbox.png) | ![Doc RAG](docs/screenshots/05_doc_rag_citations.png) |

| Agentic Workflow Studio (3-Step Pipelines) | Model Arena (Side-by-Side Benchmarking) |
|---|---|
| ![Agent Workflows](docs/screenshots/06_agent_workflows.png) | ![Model Arena](docs/screenshots/07_model_arena.png) |

| Image Studio 2.0 (Nano Banana Pro / 3 / 2) | Universal Smart Quiz (Any Topic, PDF & YouTube) |
|---|---|
| ![Image Studio](docs/screenshots/08_creative_media_image.png) | ![Smart Quiz](docs/screenshots/09_smart_quiz_results.png) |

| Song & Music Studio 2.0 (Google Lyria + Offline 5-Track Synth) |
|---|
| ![Music Studio](docs/screenshots/10_music_synth_studio.png) |

---

## 12-Studio Feature Matrix

| # | Studio | Route | Key Capabilities |
|---|--------|-------|------------------|
| 1 | **Conversation 2.0** | `/conversation` | Real-time **SSE token streaming**, multimodal **Vision** image attach/drop/paste, **Hands-Free Voice Mode** (Speech-to-Text auto-send + TTS auto-read), and persistent multi-thread history. |
| 2 | **Code Studio 2.0** | `/code` | Syntax-highlighted code generation, 1-click **Explain / Refactor / Find Bugs / Unit Tests / Big-O**, screenshot-to-code, and an isolated **Live HTML/CSS/JS Preview Sandbox** (`<iframe>`). |
| 3 | **Document RAG Studio** | `/docs` | Zero-dependency **`.pdf`**, `.md`, `.txt`, `.csv`, `.json` upload, overlapping chunking, hybrid **BM25 + TF-IDF** retrieval, and grounded answers with inline `[Source #N]` citations and relevance bars. |
| 4 | **Agentic Workflow Studio** | `/agent` | Sequential 3-step cross-tool AI pipelines (*Product Launch Blueprint*, *Lecture Study Kit*, *System Architect*, *Custom Goal*) with live step traces, history, and `.md` export. |
| 5 | **Model Arena** | `/arena` | Parallel side-by-side model & persona evaluation measuring latency (`ms`) and speed (`chars/sec`), with human preference voting and a persistent **Win-Rate Leaderboard**. |
| 6 | **Universal Smart Quiz** | `/quiz` | Built for everyone: 20 everyday topics across 6 categories + **Any-Topic** bar + **Surprise Me** + **`.pdf`/Notes upload** + **YouTube-to-Quiz**, **Learn Mode** vs **Test Mode**, **Hint & 50/50** lifelines, 6 languages, flippable **Flashcards**, and `.md` export. |
| 7 | **Podcast Condenser 2.0** | `/podcast` | Self-contained YouTube caption extraction + transcript paste fallback, executive summary, clickable timestamped chapters, key quotes, action checklists, and **Ask the Episode** Q&A. |
| 8 | **Email Composer 2.0** | `/email` | Tone & length controls, editable Subject + Body, 1-click smart follow-up refinements, `mailto:` launch, and optional **SMTP** delivery via Spring Boot. |
| 9 | **Image Studio 2.0** *(Beta)* | `/image` | Exact-prompt fidelity (optional AI Prompt Enhancer), native aspect ratios, **Nano Banana Pro / 3 / 2** → OpenAI → HF FLUX → free permanent **Pollinations.ai** fallback, Lightbox Zoom, and persistent gallery. |
| 10 | **Song & Music Studio 2.0** *(Beta)* | `/music` | **Full AI Song Mode** (sung lyrics & studio vocals via **Google Lyria 3 / 3.5 / 4**) + **Interactive 5-Track Web Audio Synth** (Chords, Melody, Bass, Drums, AI Vocals) with 60 FPS visualizer and 16-bit PCM **`.WAV`** export. |
| 11 | **Video Studio 2.0** *(Beta)* | `/video` | Multi-scene AI storyboard director generating **real AI scene imagery** per scene (Nano Banana 2 → free Pollinations fallback), 30 FPS HTML5 Canvas **Ken Burns** motion + crossfades + voiceover + **`.WebM`** video export. |
| 12 | **Telemetry, Prompts & Backup** | `/analytics` | Recharts studio usage & quiz mastery charts, reusable **Prompt Library** with 1-click studio launch (`?q=`), and **1-Click JSON Workspace Backup & Restore** (API keys excluded). |

---

## System Architecture

```mermaid
flowchart LR
  UI["Next.js 15 App Router + React 18\n12 Studios • Ctrl+K • Dark/Light • BYOK Modal"]
  Auth["Clerk Auth\n(middleware.ts)"]
  API["Unified /api/v2/* Layer\nSSE Streaming • BM25 RAG • PDF • Media"]
  Router["Multi-Provider AI Router\n(lib/ai-router.ts + lib/byok.ts)"]
  Gemini["Google Gemini 3.5\nNano Banana Pro/3/2 • Lyria 3/4 • TTS"]
  OpenAI["OpenAI / HF / Pollinations\n(Optional & Free Fallbacks)"]
  Local["Local Ollama (11434)\n& Hardened Spring Boot (8085)"]

  UI --> Auth --> API --> Router
  Router --> Gemini
  Router --> OpenAI
  Router --> Local
```

---

## Multi-Provider Router & Universal BYOK Manager

AI Suite 2.0 routes seamlessly across **Google Gemini 3.5**, **OpenAI**, **Hugging Face**, **Local Ollama**, and **Spring Boot AI** from a single top-bar selector—with automatic fallback and zero vendor lock-in.

- **Universal Navbar BYOK (Bring Your Own Key)**: Click the **Key** icon in the top bar to drop in a personal Gemini (`aistudio.google.com/apikey`), Hugging Face, or OpenAI key anytime.
- Keys stay **strictly in browser `localStorage`** (`aisuite2_byok_keys`), are sent per-request via `x-gemini-api-key` / `x-openai-api-key` / `x-hf-api-key` headers across **all 12 studios**, and are **automatically excluded** from exported JSON backups.

---

## Quick Start

### 1. Prerequisites
- **Node.js 20+** and `npm`
- A free [Clerk](https://clerk.com) app for sign-in
- A free [Google AI Studio Gemini API Key](https://aistudio.google.com/apikey) (or local [Ollama](https://ollama.com))

### 2. Configure Environment Variables
```bash
cp .env.example .env.local
```
Fill in `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, and `GEMINI_API_KEY` (or leave AI keys blank and enter them via the Navbar BYOK modal).

### 3. Launch the Frontend
```bash
npm install
npm run dev
```
Open **http://localhost:3000** in Chrome or Edge.

### 4. Optional: Companion Hardened Spring Boot Backend (`backend/`)
```bash
cd backend
./mvnw spring-boot:run
```
Runs on port `8085` (configured in `backend/src/main/resources/application.properties` with zero hardcoded secrets).

---

## Deploying to Vercel

1. Import `Damncoolcoder/ai-suite-2.0` on [Vercel](https://vercel.com/new).
2. Add your Clerk keys (`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`) and optional `GEMINI_API_KEY` in **Project Settings → Environment Variables**.
3. Deploy — all `/api/v2/*` streaming and multimodal routes run cleanly as Next.js App Router functions, and any visitor can bring their own API key via the Navbar BYOK modal.

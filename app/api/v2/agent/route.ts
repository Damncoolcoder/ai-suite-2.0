import { NextResponse } from 'next/server';
import { z } from 'zod';
import { generateText } from '@/lib/ai-router';
import { resolveServerKey } from '@/lib/byok';
import type { ProviderId, WorkflowStepResult } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ProviderSchema = z.enum(['auto', 'gemini', 'openai', 'ollama', 'spring']);

const AgentRequestSchema = z.object({
  goal: z.string().trim().min(1, 'Workflow goal is required'),
  preset: z.string().optional(),
  context: z.string().optional(),
  provider: ProviderSchema.optional(),
  model: z.string().optional(),
});

interface StepBlueprint {
  title: string;
  tool: string;
  systemPrompt: string;
  buildPrompt: (goal: string, context: string, previousOutputs: string) => string;
}

const PRESET_PIPELINES: Record<string, StepBlueprint[]> = {
  'youtube-study': [
    {
      title: 'Research & Concept Breakdown',
      tool: 'research',
      systemPrompt:
        'You are a Principal Educator and Research Analyst. Produce structured, clear Markdown with core concepts, mental models, definitions, and common pitfalls.',
      buildPrompt: (goal, context) =>
        `Goal: ${goal}${context ? `\n\nAdditional Context / Transcript:\n${context}` : ''}\n\nProduce a thorough Research & Concept Breakdown covering: 1) Core Thesis, 2) Key Concepts & Mental Models, 3) Real-World Examples, and 4) Common Misconceptions.`,
    },
    {
      title: '5-Question Self-Check Quiz',
      tool: 'quiz',
      systemPrompt:
        'You are an Assessment Designer. Build sharp multiple-choice self-check questions grounded directly in the prior concept breakdown.',
      buildPrompt: (goal, _context, prev) =>
        `Original Goal: ${goal}\n\nPrior Step Output:\n${prev}\n\nCreate a 5-Question Self-Check Quiz (multiple choice A–D) based directly on the concept breakdown above. Include an Answer Key & Brief Explanations section at the bottom.`,
    },
    {
      title: 'Study Guide & Team Email',
      tool: 'email',
      systemPrompt:
        'You are an Executive Knowledge Manager. Turn technical learning notes and quiz insights into a concise study cheat sheet and a ready-to-send team sharing email.',
      buildPrompt: (goal, _context, prev) =>
        `Original Goal: ${goal}\n\nPrior Steps Output:\n${prev}\n\nCreate:\n1) A 1-page Study Guide Cheat Sheet (key formulas/rules, 7-day spaced-repetition plan).\n2) A polished Team Share Email (with Subject line and concise bullet highlights) so the learner can share insights with colleagues.`,
    },
  ],
  'product-launch': [
    {
      title: 'Technical Product Spec',
      tool: 'spec',
      systemPrompt:
        'You are a Principal Product Manager and Systems Architect. Write crisp, unambiguous product specifications with concrete user flows, requirements, and KPIs.',
      buildPrompt: (goal, context) =>
        `Product Goal: ${goal}${context ? `\n\nContext / Constraints:\n${context}` : ''}\n\nWrite a concise Technical Product Spec including: 1) Problem & Target Persona, 2) Core User Stories & MVP Scope, 3) Functional & Non-Functional Requirements, 4) Data Model / API Sketch, and 5) Launch Success Metrics.`,
    },
    {
      title: 'Interactive HTML/CSS/JS Starter Prototype',
      tool: 'code',
      systemPrompt:
        'You are a Senior Frontend Prototyper. Output a SINGLE self-contained ```html fenced code block with complete <!DOCTYPE html>, inline <style>, and inline <script> so it renders immediately in a live preview sandbox.',
      buildPrompt: (goal, _context, prev) =>
        `Product Goal: ${goal}\n\nTechnical Product Spec:\n${prev}\n\nBuild an interactive, visually polished HTML/CSS/JS starter prototype implementing the core MVP flow from the spec above. Provide it as a single self-contained \`\`\`html code block with realistic interactive state and clean modern dark/glass UI.`,
    },
    {
      title: 'Launch Announcement Email',
      tool: 'email',
      systemPrompt:
        'You are a Product Marketing Lead. Write compelling, zero-fluff launch announcements focused on customer value and clear calls to action.',
      buildPrompt: (goal, _context, prev) =>
        `Product Goal: ${goal}\n\nSpec & Prototype Summary:\n${prev}\n\nDraft a ready-to-send Launch Announcement Email including: 1) 3 high-converting Subject line options, 2) Crisp email body highlighting the core value and key features, 3) Primary CTA, and 4) A short social/Slack launch blurb.`,
    },
  ],
  'code-architect': [
    {
      title: 'Architecture & Trade-off Analysis',
      tool: 'architecture',
      systemPrompt:
        'You are a Distinguished Software Architect. Analyze system design decisions rigorously, comparing alternatives, failure modes, scalability, and security.',
      buildPrompt: (goal, context) =>
        `Engineering Goal: ${goal}${context ? `\n\nContext / Stack:\n${context}` : ''}\n\nProduce an Architecture & Trade-off Analysis covering: 1) Proposed Component Architecture (with ASCII diagram), 2) Key Design Trade-offs (comparison table), 3) Security, Performance & Reliability Risks, and 4) Recommended Tech Choices.`,
    },
    {
      title: 'Production Reference Implementation',
      tool: 'code',
      systemPrompt:
        'You are a Staff Engineer writing clean, well-typed, production-grade code in fenced Markdown blocks with explicit language tags and solid error handling.',
      buildPrompt: (goal, _context, prev) =>
        `Engineering Goal: ${goal}\n\nArchitecture Decisions:\n${prev}\n\nWrite a clean Production Reference Implementation for the core modules/endpoints described in the architecture above. Use clear types, validation, structured error handling, and fenced code blocks with language tags.`,
    },
    {
      title: 'Test Plan & Deployment Checklist',
      tool: 'qa',
      systemPrompt:
        'You are a Principal SRE & QA Engineer. Write concrete test cases, observability checks, and a zero-downtime deployment runbook.',
      buildPrompt: (goal, _context, prev) =>
        `Engineering Goal: ${goal}\n\nArchitecture & Implementation:\n${prev}\n\nCreate a Test Plan & Deployment Checklist covering: 1) Unit & Integration Test Cases (including edge cases), 2) Load/Security Verification, 3) Rollout & Rollback Checklist, and 4) Key Metrics & Alerts to Monitor Post-Deploy.`,
    },
  ],
  custom: [
    {
      title: 'Strategic Plan & Decomposition',
      tool: 'plan',
      systemPrompt:
        'You are a Strategic Chief of Staff. Decompose ambiguous goals into clear objectives, workstreams, assumptions, and concrete milestones.',
      buildPrompt: (goal, context) =>
        `Goal: ${goal}${context ? `\n\nContext:\n${context}` : ''}\n\nCreate a Strategic Plan & Decomposition covering: 1) Clarified Objective & Success Criteria, 2) Phased Workstreams & Milestones, 3) Key Risks & Mitigations, and 4) Resource/Dependency Map.`,
    },
    {
      title: 'Deep Execution Deliverable',
      tool: 'execute',
      systemPrompt:
        'You are a Senior Domain Specialist. Produce a detailed, immediately usable execution artifact based on the strategic plan—no vague high-level fluff.',
      buildPrompt: (goal, _context, prev) =>
        `Goal: ${goal}\n\nStrategic Plan:\n${prev}\n\nProduce the Deep Execution Deliverable: build out the primary concrete work product (templates, workflows, code, copy, or analytical framework) required to execute Phase 1 immediately.`,
    },
    {
      title: 'Executive Summary & Next Actions',
      tool: 'summary',
      systemPrompt:
        'You are an Executive Communications Lead. Synthesize complex plans and deliverables into a crisp briefing with owners, timelines, and immediate next actions.',
      buildPrompt: (goal, _context, prev) =>
        `Goal: ${goal}\n\nPlan & Deliverable:\n${prev}\n\nWrite an Executive Summary & Next Actions brief containing: 1) TL;DR Executive Summary, 2) Top 5 Prioritized Next Actions (with suggested timeline), 3) Open Decisions Needed, and 4) Ready-to-Send Stakeholder Update.`,
    },
  ],
};

function summarizePriorSteps(steps: WorkflowStepResult[]): string {
  return steps
    .filter((s) => s.status === 'done' && s.output)
    .map((s, idx) => {
      const clipped =
        s.output.length > 6500 ? `${s.output.slice(0, 6500)}\n...[truncated]` : s.output;
      return `=== Step ${idx + 1}: ${s.title} ===\n${clipped}`;
    })
    .join('\n\n');
}

export async function POST(req: Request) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = AgentRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return NextResponse.json(
        { error: issue ? `${issue.path.join('.') || 'request'}: ${issue.message}` : 'Invalid agent request' },
        { status: 400 }
      );
    }

    const { goal, preset, context, provider, model } = parsed.data;
    const geminiApiKey = resolveServerKey(req, 'x-gemini-api-key', 'GEMINI_API_KEY');
    const openaiApiKey = resolveServerKey(req, 'x-openai-api-key', 'OPENAI_API_KEY');
    const normalizedPreset = (preset || 'custom').trim().toLowerCase();
    const blueprints = PRESET_PIPELINES[normalizedPreset] || PRESET_PIPELINES.custom;
    const trimmedContext = (context || '').trim().slice(0, 12000);

    const pipelineStart = Date.now();
    const steps: WorkflowStepResult[] = [];
    let resolvedProvider: string = provider || 'auto';
    let resolvedModel = model || 'auto';
    let firstError = '';

    for (let i = 0; i < blueprints.length; i++) {
      const bp = blueprints[i];
      const stepId = `step-${i + 1}`;
      const prevContext = summarizePriorSteps(steps);
      const userPrompt = bp.buildPrompt(goal, trimmedContext, prevContext);

      try {
        const res = await generateText({
          messages: [{ role: 'user', content: userPrompt }],
          systemPrompt: bp.systemPrompt,
          provider: provider as ProviderId | undefined,
          model,
          temperature: 0.55,
          geminiApiKey,
          openaiApiKey,
        });

        resolvedProvider = res.provider;
        resolvedModel = res.model;

        steps.push({
          id: stepId,
          title: bp.title,
          tool: bp.tool,
          status: 'done',
          output: res.text,
          provider: res.provider,
          model: res.model,
          latencyMs: res.latencyMs,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Step execution failed';
        if (!firstError) firstError = msg;
        steps.push({
          id: stepId,
          title: bp.title,
          tool: bp.tool,
          status: 'error',
          output: `Step failed: ${msg}`,
          provider: resolvedProvider,
          model: resolvedModel,
          latencyMs: 0,
        });
        // If step 1 fails completely, don't waste calls on dependent steps
        if (i === 0) {
          for (let j = i + 1; j < blueprints.length; j++) {
            steps.push({
              id: `step-${j + 1}`,
              title: blueprints[j].title,
              tool: blueprints[j].tool,
              status: 'error',
              output: 'Skipped because Step 1 failed.',
            });
          }
          break;
        }
      }
    }

    const totalLatencyMs = Date.now() - pipelineStart;
    const anySucceeded = steps.some((s) => s.status === 'done');

    if (!anySucceeded) {
      return NextResponse.json(
        {
          error: firstError || 'All agent workflow steps failed',
          steps,
          totalLatencyMs,
          provider: resolvedProvider,
          model: resolvedModel,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      steps,
      totalLatencyMs,
      provider: resolvedProvider,
      model: resolvedModel,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Agent workflow failed';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

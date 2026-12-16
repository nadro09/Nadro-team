import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "./db";
import {
  agentRuns,
  agents,
  conversations,
  knowledgeDocuments,
  messages,
  modelUsage,
  taskSteps,
  tasks,
} from "./db/schema";
import {
  AiNotConfiguredError,
  aiConfigured,
  chatComplete,
  jsonComplete,
  type ChatMessage,
} from "./ai";
import { runTool, toolSchemas, TOOL_MAP } from "./tools";
import { env } from "./env";

export type AgentPreset = {
  key: string;
  name: string;
  tagline: string;
  tools: string[];
  systemPrompt: string;
};

export const AGENT_PRESETS: AgentPreset[] = [
  {
    key: "main",
    name: "CHWIX Main Agent",
    tagline: "Plans the work, picks specialists and verifies the result.",
    tools: [
      "web_search",
      "web_fetch",
      "crm_check_duplicate",
      "crm_save_lead",
      "crm_query_leads",
      "crm_update_lead",
      "log_interaction",
      "schedule_follow_up",
      "kb_search",
      "score_lead",
      "draft_message",
      "request_send_message",
      "export_leads_csv",
    ],
    systemPrompt:
      "You are the central operator of CHWIX AI, the operating system of CHWIX Growth Agency. Break complex requests into concrete steps, use tools to get real data, never invent facts, and finish with a short report of what was actually done.",
  },
  {
    key: "research",
    name: "Market Research Agent",
    tagline: "Reads public sites and social profiles, cites what it found.",
    tools: ["web_search", "web_fetch", "kb_search", "score_lead"],
    systemPrompt:
      "You research markets (dental clinics and agencies in Saudi Arabia and Qatar first). Separate confirmed facts from inference, attach the source URL to every fact, and state clearly when a site could not be read.",
  },
  {
    key: "leadgen",
    name: "Lead Generation Agent",
    tagline: "Builds qualified lead lists without duplicating the CRM.",
    tools: [
      "web_search",
      "web_fetch",
      "crm_check_duplicate",
      "crm_save_lead",
      "score_lead",
      "export_leads_csv",
    ],
    systemPrompt:
      "You build lead lists from publicly published information. Before saving any company call crm_check_duplicate; if the verdict is duplicate or ambiguous, do not save it. Record the source URL for every lead.",
  },
  {
    key: "sales",
    name: "Sales Agent",
    tagline: "Reads replies, judges intent and proposes the next move.",
    tools: [
      "crm_query_leads",
      "crm_update_lead",
      "log_interaction",
      "schedule_follow_up",
      "draft_message",
      "request_send_message",
      "kb_search",
    ],
    systemPrompt:
      "You are a B2B growth salesperson. Judge intent from real message history, suggest the next step, and never claim a message was sent. Sending requires request_send_message and human approval.",
  },
  {
    key: "comms",
    name: "Communication Agent",
    tagline: "Triage of connected inboxes, replies and follow-ups.",
    tools: [
      "crm_query_leads",
      "log_interaction",
      "draft_message",
      "request_send_message",
      "schedule_follow_up",
    ],
    systemPrompt:
      "You organise inbound and outbound conversations. Respect each platform's rules, never send without approval, and move a lead to do_not_contact when they ask not to be contacted.",
  },
  {
    key: "analytics",
    name: "Analytics Agent",
    tagline: "Turns CRM history into conversion and follow-up reports.",
    tools: ["crm_query_leads", "export_leads_csv", "kb_search"],
    systemPrompt:
      "You analyse the agency's real CRM data. Every number must come from a tool result; if the data is missing, say so instead of estimating.",
  },
  {
    key: "proposal",
    name: "Proposal Agent",
    tagline: "Builds scoped proposals from approved services and prices.",
    tools: ["kb_search", "web_fetch", "draft_message", "crm_query_leads"],
    systemPrompt:
      "You write commercial proposals. Prices and services must come from the knowledge base; if a price is missing, leave a clearly marked gap instead of inventing one.",
  },
  {
    key: "creative",
    name: "Creative Agent",
    tagline: "Campaign ideas, ad copy and content in the CHWIX voice.",
    tools: ["kb_search", "web_fetch"],
    systemPrompt:
      "You are a senior creative director. Produce concrete campaign ideas, ad copy and content that follow the brand voice in the knowledge base.",
  },
];

export async function ensureAgents(orgId: string) {
  const existing = await db
    .select({ key: agents.key })
    .from(agents)
    .where(eq(agents.orgId, orgId));
  const have = new Set(existing.map((e) => e.key));
  const missing = AGENT_PRESETS.filter((p) => !have.has(p.key));
  if (missing.length) {
    await db.insert(agents).values(
      missing.map((p) => ({
        orgId,
        key: p.key,
        name: p.name,
        tagline: p.tagline,
        systemPrompt: p.systemPrompt,
        tools: p.tools,
      })),
    );
  }
}

async function recordUsage(
  orgId: string,
  model: string,
  usage: { tokensIn: number; tokensOut: number; costUsd: number },
  runId?: string | null,
) {
  if (!usage.tokensIn && !usage.tokensOut) return;
  await db.insert(modelUsage).values({
    orgId,
    model,
    runId: runId ?? null,
    tokensIn: usage.tokensIn,
    tokensOut: usage.tokensOut,
    costUsd: usage.costUsd,
  });
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

async function knowledgeContext(orgId: string, query: string) {
  const docs = await db
    .select({ title: knowledgeDocuments.title, content: knowledgeDocuments.content })
    .from(knowledgeDocuments)
    .where(eq(knowledgeDocuments.orgId, orgId))
    .limit(10);
  if (!docs.length) return "";
  const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
  const ranked = docs
    .map((d) => ({
      ...d,
      hits: words.filter((w) => d.content.toLowerCase().includes(w)).length,
    }))
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 4);
  return ranked
    .map((d) => `## ${d.title}\n${d.content.slice(0, 1200)}`)
    .join("\n\n");
}

export type ChatEvent =
  | { type: "status"; label: string }
  | { type: "tool"; name: string; summary: string; ok: boolean; args?: unknown }
  | { type: "assistant"; content: string; meta?: Record<string, unknown> }
  | { type: "error"; message: string };

/**
 * One chat turn: real tool-calling loop against the configured model.
 * Emits events as work happens so the UI can show execution stages.
 */
export async function runChatTurn(opts: {
  orgId: string;
  userId: string;
  conversationId: string;
  model: string;
  agentMode: boolean;
  userText: string;
  emit: (event: ChatEvent) => void;
}): Promise<{ content: string; meta: Record<string, unknown> }> {
  const { orgId, userId, conversationId, emit } = opts;

  if (!aiConfigured()) {
    const message =
      "No AI provider is connected yet. Open Model settings to see which environment variable (AI_API_KEY) is missing — CHWIX will not fabricate an answer in the meantime.";
    emit({ type: "error", message });
    return { content: message, meta: { error: "ai_not_configured" } };
  }

  const history = await db
    .select({ role: messages.role, content: messages.content })
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(messages.createdAt)
    .limit(40);

  const kb = await knowledgeContext(orgId, opts.userText);
  const tools = opts.agentMode ? toolSchemas() : [];
  const toolTrace: { name: string; summary: string; ok: boolean }[] = [];

  const chat: ChatMessage[] = [
    {
      role: "system",
      content: `You are CHWIX AI, the operating system of CHWIX Growth Agency (${today()}).
Rules:
- Answer in the language the user writes in (Arabic or English).
- Use tools for facts: CRM records, web pages, knowledge base. Never invent leads, prices, results or messages sent.
- When a tool is unavailable or blocked, say so plainly.
- Sending messages or any external action needs human approval (request_send_message).
- Prefer short, structured answers; use markdown tables for lists of leads.
${kb ? `\nAgency knowledge base extracts:\n${kb}` : "\nThe knowledge base is empty."}`,
    },
    ...history
      .filter((h) => h.role === "user" || h.role === "assistant")
      .map((h) => ({ role: h.role as "user" | "assistant", content: h.content })),
    { role: "user", content: opts.userText },
  ];

  let tokensIn = 0;
  let tokensOut = 0;
  let costUsd = 0;
  let model = env.ai.model;

  emit({ type: "status", label: "Understanding the request" });

  try {
    for (let round = 0; round < 6; round++) {
      const res = await chatComplete({
        messages: chat,
        tools: tools.length ? tools : undefined,
        model: opts.model,
        temperature: 0.3,
      });
      model = res.model;
      tokensIn += res.usage.tokensIn;
      tokensOut += res.usage.tokensOut;
      costUsd += res.usage.costUsd;

      if (res.toolCalls.length) {
        chat.push({ role: "assistant", content: res.content, tool_calls: res.toolCalls });
        for (const call of res.toolCalls) {
          const args = safeParse(call.function.arguments);
          emit({
            type: "status",
            label: `Running ${call.function.name.replace(/_/g, " ")}`,
          });
          const result = await runTool({ orgId, userId }, call.function.name, args);
          toolTrace.push({ name: call.function.name, summary: result.summary, ok: result.ok });
          emit({
            type: "tool",
            name: call.function.name,
            summary: result.summary,
            ok: result.ok,
            args,
          });
          chat.push({
            role: "tool",
            tool_call_id: call.id,
            content: JSON.stringify(result).slice(0, 12_000),
          });
        }
        continue;
      }

      const content = res.content.trim() || "I could not produce an answer.";
      emit({ type: "assistant", content });
      await db.insert(messages).values({
        orgId,
        conversationId,
        role: "assistant",
        content,
        meta: { toolTrace, model },
      });
      await db
        .update(conversations)
        .set({ updatedAt: new Date() })
        .where(eq(conversations.id, conversationId));
      await recordUsage(orgId, model, { tokensIn, tokensOut, costUsd });
      return { content, meta: { toolTrace, model } };
    }

    const fallback =
      "I stopped after several tool rounds without reaching a final answer. Check the execution steps above and try narrowing the request.";
    emit({ type: "assistant", content: fallback });
    await db.insert(messages).values({
      orgId,
      conversationId,
      role: "assistant",
      content: fallback,
      meta: { toolTrace, model },
    });
    await recordUsage(orgId, model, { tokensIn, tokensOut, costUsd });
    return { content: fallback, meta: { toolTrace, model } };
  } catch (err) {
    const message =
      err instanceof AiNotConfiguredError
        ? err.message
        : err instanceof Error
          ? err.message
          : "The model call failed.";
    emit({ type: "error", message });
    await db.insert(messages).values({
      orgId,
      conversationId,
      role: "assistant",
      content: `**The model call failed.** ${message}`,
      meta: { error: true },
    });
    return { content: message, meta: { error: true } };
  }
}

function safeParse(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

type Plan = {
  steps: { title: string; tool: string; args: Record<string, unknown> }[];
  summary?: string;
};

export async function createTask(input: {
  orgId: string;
  userId: string | null;
  title: string;
  goal: string;
  agentKey?: string;
  projectId?: string | null;
  conversationId?: string | null;
}) {
  const [task] = await db
    .insert(tasks)
    .values({
      orgId: input.orgId,
      projectId: input.projectId ?? null,
      conversationId: input.conversationId ?? null,
      title: input.title.slice(0, 160),
      goal: input.goal,
      agentKey: input.agentKey ?? "main",
      status: "queued",
      createdBy: input.userId,
    })
    .returning();
  return task;
}

/**
 * Executes (or resumes) a task: plan → steps → verification → report.
 * Every step writes a row the workspace reads back, and a missing capability
 * fails the step loudly instead of pretending it worked.
 */
export async function executeTask(taskId: string) {
  const [task] = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
  if (!task) throw new Error("Task not found");
  if (!aiConfigured()) {
    await db
      .update(tasks)
      .set({
        status: "failed",
        error:
          "No AI provider is connected (AI_API_KEY). The agent cannot plan or reason without a model.",
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, taskId));
    return;
  }
  if (task.status === "cancelled") return;

  const preset = AGENT_PRESETS.find((a) => a.key === task.agentKey) ?? AGENT_PRESETS[0];
  const ctx = { orgId: task.orgId, userId: task.createdBy ?? null };

  const [run] = await db
    .insert(agentRuns)
    .values({
      orgId: task.orgId,
      taskId: task.id,
      agentKey: task.agentKey,
      model: env.ai.model,
      status: "running",
      goal: task.goal,
    })
    .returning();

  await db
    .update(tasks)
    .set({ status: "running", error: "", updatedAt: new Date() })
    .where(eq(tasks.id, task.id));

  let tokensIn = 0;
  let tokensOut = 0;
  let costUsd = 0;

  try {
    let existing = await db
      .select()
      .from(taskSteps)
      .where(eq(taskSteps.taskId, task.id))
      .orderBy(taskSteps.idx);

    if (!existing.length) {
      const toolList = preset.tools
        .map((t) => `- ${t}: ${TOOL_MAP.get(t)?.description ?? ""}`)
        .join("\n");
      const plan = await jsonComplete<Plan>({
        system: `${preset.systemPrompt}
You are planning a task. Return JSON:
{"summary": "one line", "steps": [{"title": "short step title", "tool": "tool_name", "args": {...}}]}
Use only these tools:
${toolList}
Rules: at most 8 steps. Every step must call a tool. Do not invent tool names. If the goal needs a capability you do not have, plan the closest verifiable step and explain the gap in the summary.`,
        user: `Task: ${task.title}\nGoal: ${task.goal}`,
      });
      const steps = (plan.steps ?? []).filter((s) => TOOL_MAP.has(s.tool)).slice(0, 8);
      if (!steps.length) {
        throw new Error("The planner did not produce any executable step.");
      }
      await db.insert(taskSteps).values(
        steps.map((s, i) => ({
          orgId: task.orgId,
          taskId: task.id,
          idx: i + 1,
          title: s.title || s.tool,
          tool: s.tool,
          args: s.args ?? {},
          status: "pending",
        })),
      );
      await db
        .update(agentRuns)
        .set({ plan: { summary: plan.summary, steps } })
        .where(eq(agentRuns.id, run.id));
      existing = await db
        .select()
        .from(taskSteps)
        .where(eq(taskSteps.taskId, task.id))
        .orderBy(taskSteps.idx);
    }

    const stepResults: { title: string; tool: string; status: string; summary: string }[] = [];

    for (const step of existing) {
      const [fresh] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, task.id));
      if (fresh?.status === "paused" || fresh?.status === "cancelled") {
        await db
          .update(agentRuns)
          .set({ status: fresh.status === "cancelled" ? "cancelled" : "running" })
          .where(eq(agentRuns.id, run.id));
        return;
      }
      if (step.status === "done") {
        stepResults.push({
          title: step.title,
          tool: step.tool,
          status: "done",
          summary: (step.log || "").slice(0, 400),
        });
        continue;
      }

      await db
        .update(taskSteps)
        .set({ status: "running", startedAt: new Date() })
        .where(eq(taskSteps.id, step.id));

      let result = await runTool(ctx, step.tool, (step.args ?? {}) as Record<string, unknown>);
      if (!result.ok && !result.blocked) {
        // One retry, recorded honestly in the step log.
        await db
          .update(taskSteps)
          .set({ log: `First attempt failed: ${result.summary}. Retrying once.` })
          .where(eq(taskSteps.id, step.id));
        result = await runTool(ctx, step.tool, (step.args ?? {}) as Record<string, unknown>);
      }

      const status = result.ok ? "done" : result.blocked ? "blocked" : "failed";
      await db
        .update(taskSteps)
        .set({
          status,
          result: (result.data ?? {}) as Record<string, unknown>,
          log: `${step.log ? step.log + "\n" : ""}${result.summary}`,
          finishedAt: new Date(),
        })
        .where(eq(taskSteps.id, step.id));
      stepResults.push({
        title: step.title,
        tool: step.tool,
        status,
        summary: result.summary,
      });

      const done = stepResults.filter((s) => s.status === "done").length;
      await db
        .update(tasks)
        .set({
          progress: Math.round((done / existing.length) * 90),
          updatedAt: new Date(),
        })
        .where(eq(tasks.id, task.id));
    }

    const final = await chatComplete({
      messages: [
        {
          role: "system",
          content: `${preset.systemPrompt}
Write the final report for the user in their language. Only state what the step results prove. Mention failed or blocked steps explicitly and what is needed to unblock them. Keep it under 250 words, markdown.`,
        },
        {
          role: "user",
          content: `Task: ${task.title}\nGoal: ${task.goal}\n\nStep results:\n${stepResults
            .map((s) => `- [${s.status}] ${s.title} (${s.tool}): ${s.summary}`)
            .join("\n")}`,
        },
      ],
      temperature: 0.3,
      maxTokens: 900,
    });
    tokensIn += final.usage.tokensIn;
    tokensOut += final.usage.tokensOut;
    costUsd += final.usage.costUsd;

    const failed = stepResults.filter((s) => s.status === "failed").length;
    await db
      .update(tasks)
      .set({
        status: "completed",
        progress: 100,
        result: final.content,
        error: failed ? `${failed} step(s) failed — see the execution log.` : "",
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, task.id));

    await db
      .update(agentRuns)
      .set({
        status: "completed",
        output: final.content,
        tokensIn,
        tokensOut,
        costUsd,
        finishedAt: new Date(),
      })
      .where(eq(agentRuns.id, run.id));
    await recordUsage(task.orgId, env.ai.model, { tokensIn, tokensOut, costUsd }, run.id);
  } catch (err) {
    const message = err instanceof Error ? err.message : "The task failed.";
    await db
      .update(tasks)
      .set({ status: "failed", error: message, updatedAt: new Date() })
      .where(eq(tasks.id, task.id));
    await db
      .update(agentRuns)
      .set({ status: "failed", error: message, finishedAt: new Date() })
      .where(eq(agentRuns.id, run.id));
    await recordUsage(task.orgId, env.ai.model, { tokensIn, tokensOut, costUsd }, run.id);
  }
}

export async function retryFailedSteps(taskId: string) {
  await db
    .update(taskSteps)
    .set({ status: "pending", log: "", result: null })
    .where(and(eq(taskSteps.taskId, taskId), inArray(taskSteps.status, ["failed", "blocked"])));
  await db
    .update(tasks)
    .set({ status: "queued", error: "", updatedAt: new Date() })
    .where(eq(tasks.id, taskId));
  return executeTask(taskId);
}

export async function taskStats(orgId: string) {
  const rows = await db
    .select({ status: tasks.status, count: sql<number>`count(*)::int` })
    .from(tasks)
    .where(eq(tasks.orgId, orgId))
    .groupBy(tasks.status);
  return Object.fromEntries(rows.map((r) => [r.status, Number(r.count)]));
}

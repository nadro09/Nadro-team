import { and, desc, eq, ilike, isNull, lte, or, sql } from "drizzle-orm";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { db } from "./db";
import {
  approvalRequests,
  companies,
  files,
  followUps,
  integrations,
  knowledgeDocuments,
  leads,
} from "./db/schema";
import { findDuplicateCandidates, leadContext, recordInteraction, saveLead } from "./crm";
import { analyzePage } from "./web";
import { env } from "./env";
import { chatComplete } from "./ai";
import { scoreLead } from "./scoring";
import type { ToolSchema } from "./ai";

export type ToolContext = { orgId: string; userId: string | null };

export type ToolResult = {
  ok: boolean;
  summary: string;
  data?: unknown;
  /** Set when the step cannot run because a capability is missing. */
  blocked?: string;
};

export type Tool = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  /** External side effects must be approved by a human first. */
  requiresApproval?: boolean;
  run: (ctx: ToolContext, args: Record<string, unknown>) => Promise<ToolResult>;
};

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
const obj = <T>(v: unknown, fallback: T): T =>
  v && typeof v === "object" ? (v as T) : fallback;

const webFetch: Tool = {
  name: "web_fetch",
  description:
    "Fetch a public website and extract its title, description, visible text, contact emails/phones, social profiles and basic technical signals. Use it to research a company's digital presence.",
  parameters: {
    type: "object",
    properties: { url: { type: "string", description: "Public http(s) URL" } },
    required: ["url"],
  },
  async run(_ctx, args) {
    const url = str(args.url);
    if (!url) return { ok: false, summary: "A url is required." };
    const page = await analyzePage(url);
    if (!page.ok) {
      return {
        ok: false,
        summary: `Could not read ${url}: ${page.error ?? "unknown error"}`,
        data: page,
      };
    }
    return {
      ok: true,
      summary: `Read ${page.finalUrl} — "${page.title ?? "untitled"}", ${page.emails?.length ?? 0} email(s), ${
        Object.keys(page.socials ?? {}).length
      } social profile(s).`,
      data: {
        title: page.title,
        description: page.description,
        emails: page.emails,
        phones: page.phones,
        socials: page.socials,
        https: page.https,
        hasViewport: page.hasViewport,
        hasBooking: page.hasBooking,
        copyrightYear: page.copyrightYear,
        text: page.text?.slice(0, 4000),
      },
    };
  },
};

const webSearch: Tool = {
  name: "web_search",
  description:
    "Search the public web for companies or facts. Requires a search API key; when it is missing the tool reports that instead of inventing results.",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string" },
      limit: { type: "number", description: "Max results (1-10)" },
    },
    required: ["query"],
  },
  async run(_ctx, args) {
    const query = str(args.query);
    if (!env.search.configured) {
      return {
        ok: false,
        blocked: "search_api_key_missing",
        summary:
          "Web search is not configured. Add SEARCH_API_KEY (Tavily) in Model settings to enable live search results.",
      };
    }
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: env.search.apiKey,
        query,
        max_results: Math.min(10, Math.max(1, num(args.limit) || 5)),
        search_depth: "basic",
      }),
    });
    if (!res.ok) {
      return { ok: false, summary: `Search provider returned ${res.status}.` };
    }
    const json = (await res.json()) as {
      results?: { title: string; url: string; content: string }[];
    };
    const results = (json.results ?? []).map((r) => ({
      title: r.title,
      url: r.url,
      snippet: r.content?.slice(0, 400),
    }));
    return {
      ok: true,
      summary: `${results.length} search result(s) for "${query}".`,
      data: results,
    };
  },
};

const crmCheckDuplicate: Tool = {
  name: "crm_check_duplicate",
  description:
    "Check the agency CRM before adding a company. Matches on website domain, phone number and normalised name, and reports prior contact history.",
  parameters: {
    type: "object",
    properties: {
      name: { type: "string" },
      website: { type: "string" },
      phone: { type: "string" },
    },
    required: ["name"],
  },
  async run(ctx, args) {
    const result = await findDuplicateCandidates(ctx.orgId, {
      name: str(args.name),
      website: str(args.website),
      phone: str(args.phone),
    });
    const label =
      result.verdict === "new"
        ? "No existing record found — this is a new company."
        : result.verdict === "duplicate"
          ? `Already in the CRM: ${result.matches[0]?.name} (${result.matches[0]?.reason}).`
          : `${result.matches.length} possible match(es) need a human decision.`;
    return { ok: true, summary: label, data: result };
  },
};

const crmSaveLead: Tool = {
  name: "crm_save_lead",
  description:
    "Save a researched company as a CRM lead. Refuses to create a duplicate: it returns the existing record when the company is already known, and asks for review when the match is uncertain.",
  parameters: {
    type: "object",
    properties: {
      name: { type: "string" },
      website: { type: "string" },
      phone: { type: "string" },
      email: { type: "string" },
      country: { type: "string" },
      city: { type: "string" },
      industry: { type: "string" },
      contactName: { type: "string" },
      contactTitle: { type: "string" },
      source: { type: "string" },
      sourceUrl: { type: "string" },
      socials: { type: "object" },
    },
    required: ["name"],
  },
  async run(ctx, args) {
    const result = await saveLead(ctx.orgId, {
      name: str(args.name),
      website: str(args.website),
      phone: str(args.phone),
      email: str(args.email),
      country: str(args.country),
      city: str(args.city),
      industry: str(args.industry),
      contactName: str(args.contactName) || undefined,
      contactTitle: str(args.contactTitle) || undefined,
      source: str(args.source) || "agent",
      sourceUrl: str(args.sourceUrl),
      socials: obj<Record<string, string>>(args.socials, {}),
    });
    if (result.created) {
      return {
        ok: true,
        summary: `Saved "${str(args.name)}" as a new lead (score ${result.score}).`,
        data: result,
      };
    }
    if (result.verdict === "ambiguous") {
      return {
        ok: true,
        summary: `Not saved: possible duplicate of ${result.matches[0]?.name}. Human review required.`,
        data: result,
      };
    }
    return {
      ok: true,
      summary: `Not saved: "${str(args.name)}" already exists in the CRM as lead ${result.leadId}.`,
      data: result,
    };
  },
};

const crmQueryLeads: Tool = {
  name: "crm_query_leads",
  description:
    "Query the agency CRM with real filters: status, minimum score, replies, and leads that have not replied within N days.",
  parameters: {
    type: "object",
    properties: {
      status: { type: "string" },
      minScore: { type: "number" },
      noReplyDays: { type: "number", description: "Leads contacted but silent for N days" },
      limit: { type: "number" },
    },
  },
  async run(ctx, args) {
    const conditions = [eq(leads.orgId, ctx.orgId)];
    if (str(args.status)) conditions.push(eq(leads.status, str(args.status)));
    if (num(args.minScore)) conditions.push(sql`${leads.score} >= ${num(args.minScore)}`);
    if (num(args.noReplyDays)) {
      conditions.push(isNull(leads.lastReplyAt));
      conditions.push(
        lte(
          leads.lastContactedAt,
          new Date(Date.now() - num(args.noReplyDays) * 24 * 60 * 60 * 1000),
        ),
      );
      conditions.push(sql`${leads.lastContactedAt} is not null`);
    }
    const rows = await db
      .select({
        leadId: leads.id,
        status: leads.status,
        score: leads.score,
        name: companies.name,
        city: companies.city,
        country: companies.country,
        website: companies.website,
        phone: companies.phone,
        lastContactedAt: leads.lastContactedAt,
        lastReplyAt: leads.lastReplyAt,
      })
      .from(leads)
      .innerJoin(companies, eq(companies.id, leads.companyId))
      .where(and(...conditions))
      .orderBy(desc(leads.score))
      .limit(Math.min(100, num(args.limit) || 20));
    return {
      ok: true,
      summary: `${rows.length} lead(s) matched the query.`,
      data: rows.map((r) => ({
        ...r,
        lastContactedAt: r.lastContactedAt?.toISOString() ?? null,
        lastReplyAt: r.lastReplyAt?.toISOString() ?? null,
      })),
    };
  },
};

const crmUpdateLead: Tool = {
  name: "crm_update_lead",
  description: "Update a lead's pipeline status or owner-visible notes target.",
  parameters: {
    type: "object",
    properties: {
      leadId: { type: "string" },
      status: { type: "string" },
    },
    required: ["leadId"],
  },
  async run(ctx, args) {
    const leadId = str(args.leadId);
    const status = str(args.status);
    if (!leadId || !status) return { ok: false, summary: "leadId and status are required." };
    const [updated] = await db
      .update(leads)
      .set({
        status,
        doNotContact: status === "do_not_contact",
        updatedAt: new Date(),
      })
      .where(and(eq(leads.orgId, ctx.orgId), eq(leads.id, leadId)))
      .returning();
    if (!updated) return { ok: false, summary: "Lead not found in this organisation." };
    return { ok: true, summary: `Lead moved to ${status}.`, data: { leadId, status } };
  },
};

const logInteraction: Tool = {
  name: "log_interaction",
  description:
    "Record a real message in a lead's contact history. Use direction=outbound only for messages actually sent, inbound for replies received.",
  parameters: {
    type: "object",
    properties: {
      leadId: { type: "string" },
      channel: { type: "string", description: "email | instagram | whatsapp | facebook | phone" },
      direction: { type: "string", description: "outbound | inbound" },
      subject: { type: "string" },
      content: { type: "string" },
    },
    required: ["leadId", "content"],
  },
  async run(ctx, args) {
    const leadId = str(args.leadId);
    const direction = str(args.direction) === "inbound" ? "inbound" : "outbound";
    if (!leadId) return { ok: false, summary: "leadId is required." };
    const row = await recordInteraction({
      orgId: ctx.orgId,
      leadId,
      channel: str(args.channel) || "email",
      direction,
      subject: str(args.subject),
      content: str(args.content),
      userId: ctx.userId,
    });
    return {
      ok: true,
      summary: `Logged ${direction} ${str(args.channel) || "email"} message on the lead.`,
      data: { interactionId: row?.id },
    };
  },
};

const scheduleFollowUp: Tool = {
  name: "schedule_follow_up",
  description: "Schedule a follow-up for a lead at a specific date.",
  parameters: {
    type: "object",
    properties: {
      leadId: { type: "string" },
      dueAt: { type: "string", description: "ISO date/time" },
      channel: { type: "string" },
      note: { type: "string" },
    },
    required: ["leadId", "dueAt"],
  },
  async run(ctx, args) {
    const leadId = str(args.leadId);
    const due = new Date(str(args.dueAt));
    if (!leadId || Number.isNaN(due.getTime())) {
      return { ok: false, summary: "leadId and a valid dueAt are required." };
    }
    const [row] = await db
      .insert(followUps)
      .values({
        orgId: ctx.orgId,
        leadId,
        dueAt: due,
        channel: str(args.channel) || "email",
        note: str(args.note),
      })
      .returning();
    await db
      .update(leads)
      .set({ nextFollowUpAt: due, status: "follow_up_due", updatedAt: new Date() })
      .where(and(eq(leads.orgId, ctx.orgId), eq(leads.id, leadId)));
    return {
      ok: true,
      summary: `Follow-up scheduled for ${due.toISOString().slice(0, 10)}.`,
      data: { followUpId: row?.id },
    };
  },
};

const kbSearch: Tool = {
  name: "kb_search",
  description:
    "Search the agency knowledge base (services, packages, approved pricing, brand voice, templates). Always use it before writing prices or service claims.",
  parameters: {
    type: "object",
    properties: { query: { type: "string" } },
    required: ["query"],
  },
  async run(ctx, args) {
    const q = str(args.query);
    if (!q) return { ok: false, summary: "A query is required." };
    const rows = await db
      .select({ id: knowledgeDocuments.id, title: knowledgeDocuments.title, category: knowledgeDocuments.category, content: knowledgeDocuments.content })
      .from(knowledgeDocuments)
      .where(
        and(
          eq(knowledgeDocuments.orgId, ctx.orgId),
          or(
            ilike(knowledgeDocuments.title, `%${q}%`),
            ilike(knowledgeDocuments.content, `%${q}%`),
          ),
        ),
      )
      .limit(5);
    return {
      ok: true,
      summary: rows.length
        ? `${rows.length} knowledge document(s) found.`
        : "No knowledge base entry matched. Do not invent pricing or services.",
      data: rows.map((r) => ({ ...r, content: r.content.slice(0, 1500) })),
    };
  },
};

const readFileTool: Tool = {
  name: "read_file",
  description: "Read the extracted text of a file uploaded to this organisation.",
  parameters: {
    type: "object",
    properties: { fileId: { type: "string" } },
    required: ["fileId"],
  },
  async run(ctx, args) {
    const [row] = await db
      .select()
      .from(files)
      .where(and(eq(files.orgId, ctx.orgId), eq(files.id, str(args.fileId))))
      .limit(1);
    if (!row) return { ok: false, summary: "File not found." };
    return {
      ok: true,
      summary: `Read "${row.name}" (${row.extractedText.length} characters extracted).`,
      data: { name: row.name, text: row.extractedText.slice(0, 8000) },
    };
  },
};

const scoreLeadTool: Tool = {
  name: "score_lead",
  description:
    "Recompute a lead's opportunity score from its stored facts (site, contacts, socials) and save it.",
  parameters: {
    type: "object",
    properties: { leadId: { type: "string" } },
    required: ["leadId"],
  },
  async run(ctx, args) {
    const ctxData = await leadContext(ctx.orgId, str(args.leadId));
    if (!ctxData) return { ok: false, summary: "Lead not found." };
    const { lead, company } = ctxData;
    const analysis = (lead.scoreBreakdown ?? {}) as Record<string, number>;
    const result = scoreLead({
      website: company.website,
      phone: company.phone,
      email: company.email,
      city: company.city,
      country: company.country,
      industry: company.industry,
      socials: company.socials,
      site: {
        reachable: Boolean(company.website),
        hasViewport: Boolean(analysis.mobileReady),
        hasBooking: Boolean(analysis.booking),
        https: company.website.startsWith("https"),
      },
    });
    await db
      .update(leads)
      .set({ score: result.score, scoreBreakdown: result.breakdown, updatedAt: new Date() })
      .where(and(eq(leads.orgId, ctx.orgId), eq(leads.id, lead.id)));
    return { ok: true, summary: `Lead scored ${result.score}/100.`, data: result };
  },
};

const draftMessage: Tool = {
  name: "draft_message",
  description:
    "Draft a personalised outreach or follow-up message for a lead using the knowledge base and the lead's real history. Returns the draft text; it does not send anything.",
  parameters: {
    type: "object",
    properties: {
      leadId: { type: "string" },
      channel: { type: "string" },
      goal: { type: "string" },
      language: { type: "string", description: "en | ar" },
    },
    required: ["leadId"],
  },
  async run(ctx, args) {
    const ctxData = await leadContext(ctx.orgId, str(args.leadId));
    if (!ctxData) return { ok: false, summary: "Lead not found." };
    const { lead, company, history } = ctxData;
    const kb = await db
      .select({ title: knowledgeDocuments.title, content: knowledgeDocuments.content })
      .from(knowledgeDocuments)
      .where(eq(knowledgeDocuments.orgId, ctx.orgId))
      .limit(12);
    const kbText = kb.map((k) => `# ${k.title}\n${k.content}`).join("\n\n").slice(0, 6000);
    const historyText = history
      .slice(0, 5)
      .map(
        (h) =>
          `${h.occurredAt.toISOString().slice(0, 10)} ${h.direction} ${h.channel}: ${h.content.slice(0, 300)}`,
      )
      .join("\n");
    try {
      const res = await chatComplete({
        messages: [
          {
            role: "system",
            content: `You are a senior growth-agency sales writer at CHWIX Growth Agency.
Write one concise outreach message. Use only facts from the knowledge base; never invent prices, results or services.
Return JSON: {"subject": string, "body": string, "reasoning": string}.`,
          },
          {
            role: "user",
            content: `Lead: ${company.name}
Country: ${company.country} | City: ${company.city}
Website: ${company.website || "none"} | Phone: ${company.phone || "none"}
Score: ${lead.score}/100 | Status: ${lead.status}
Channel: ${str(args.channel) || "email"} | Language: ${str(args.language) || "en"}
Goal: ${str(args.goal) || "Book a short intro call"}

Previous contact:
${historyText || "No previous contact."}

Knowledge base:
${kbText}`,
          },
        ],
        json: true,
        temperature: 0.5,
        maxTokens: 900,
      });
      const parsed = JSON.parse(
        res.content.slice(res.content.indexOf("{"), res.content.lastIndexOf("}") + 1),
      ) as { subject?: string; body?: string; reasoning?: string };
      return {
        ok: true,
        summary: `Draft prepared for ${company.name}.`,
        data: { ...parsed, tokensIn: res.usage.tokensIn, tokensOut: res.usage.tokensOut },
      };
    } catch (err) {
      return {
        ok: false,
        summary: err instanceof Error ? err.message : "Drafting failed.",
      };
    }
  },
};

const requestSendMessage: Tool = {
  name: "request_send_message",
  description:
    "Request approval to send a message on a connected channel. Nothing is sent until a human approves, and no message leaves the platform unless the channel integration is connected.",
  parameters: {
    type: "object",
    properties: {
      leadId: { type: "string" },
      channel: { type: "string" },
      subject: { type: "string" },
      content: { type: "string" },
    },
    required: ["leadId", "content"],
  },
  requiresApproval: true,
  async run(ctx, args) {
    const leadId = str(args.leadId);
    const channel = str(args.channel) || "email";
    const [integration] = await db
      .select({ status: integrations.status })
      .from(integrations)
      .where(and(eq(integrations.orgId, ctx.orgId), eq(integrations.provider, channel)))
      .limit(1);
    const connected = integration?.status === "connected";
    const [row] = await db
      .insert(approvalRequests)
      .values({
        orgId: ctx.orgId,
        leadId,
        type: "send_message",
        title: `Send ${channel} message`,
        description: connected
          ? "The channel is connected. Approving will send the message."
          : `The ${channel} channel is not connected, so approving records the message as an approved draft in the lead history instead of sending it.`,
        payload: { leadId, channel, subject: str(args.subject), content: str(args.content), connected },
        requestedBy: ctx.userId,
      })
      .returning();
    return {
      ok: true,
      summary: `Approval requested (${row?.id}). Nothing was sent.`,
      data: { approvalId: row?.id, channelConnected: connected },
    };
  },
};

const exportLeads: Tool = {
  name: "export_leads_csv",
  description: "Export the CRM lead list to a CSV file stored in the organisation's files.",
  parameters: {
    type: "object",
    properties: {
      status: { type: "string" },
      minScore: { type: "number" },
    },
  },
  async run(ctx, args) {
    const conditions = [eq(leads.orgId, ctx.orgId)];
    if (str(args.status)) conditions.push(eq(leads.status, str(args.status)));
    if (num(args.minScore)) conditions.push(sql`${leads.score} >= ${num(args.minScore)}`);
    const rows = await db
      .select({
        name: companies.name,
        country: companies.country,
        city: companies.city,
        website: companies.website,
        phone: companies.phone,
        email: companies.email,
        status: leads.status,
        score: leads.score,
        source: leads.source,
        lastContactedAt: leads.lastContactedAt,
        nextFollowUpAt: leads.nextFollowUpAt,
      })
      .from(leads)
      .innerJoin(companies, eq(companies.id, leads.companyId))
      .where(and(...conditions))
      .orderBy(desc(leads.score));
    const header = "name,country,city,website,phone,email,status,score,source,last_contacted,next_follow_up";
    const csv = [
      header,
      ...rows.map((r) =>
        [
          r.name,
          r.country,
          r.city,
          r.website,
          r.phone,
          r.email,
          r.status,
          String(r.score),
          r.source,
          r.lastContactedAt?.toISOString().slice(0, 10) ?? "",
          r.nextFollowUpAt?.toISOString().slice(0, 10) ?? "",
        ]
          .map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`)
          .join(","),
      ),
    ].join("\n");
    const dir = env.uploadDir;
    await mkdir(dir, { recursive: true });
    const key = `leads-${Date.now()}.csv`;
    await writeFile(path.join(dir, key), csv, "utf8");
    const [row] = await db
      .insert(files)
      .values({
        orgId: ctx.orgId,
        name: key,
        mime: "text/csv",
        size: csv.length,
        storageKey: key,
        extractedText: csv.slice(0, 2000),
        uploadedBy: ctx.userId,
      })
      .returning();
    return {
      ok: true,
      summary: `Exported ${rows.length} lead(s) to ${key}.`,
      data: { fileId: row?.id, rows: rows.length },
    };
  },
};

export const TOOLS: Tool[] = [
  webFetch,
  webSearch,
  crmCheckDuplicate,
  crmSaveLead,
  crmQueryLeads,
  crmUpdateLead,
  logInteraction,
  scheduleFollowUp,
  kbSearch,
  readFileTool,
  scoreLeadTool,
  draftMessage,
  requestSendMessage,
  exportLeads,
];

export const TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]));

export function toolSchemas(names?: string[]): ToolSchema[] {
  const list = names?.length ? TOOLS.filter((t) => names.includes(t.name)) : TOOLS;
  return list.map((t) => ({
    type: "function" as const,
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
}

export async function runTool(
  ctx: ToolContext,
  name: string,
  args: Record<string, unknown>,
): Promise<ToolResult> {
  const tool = TOOL_MAP.get(name);
  if (!tool) return { ok: false, summary: `Unknown tool "${name}".` };
  try {
    return await tool.run(ctx, args);
  } catch (err) {
    return {
      ok: false,
      summary: `Tool "${name}" failed: ${err instanceof Error ? err.message : "unknown error"}`,
    };
  }
}

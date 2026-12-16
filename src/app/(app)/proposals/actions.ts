"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { knowledgeDocuments, proposals } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { logActivity } from "@/lib/audit";
import { AiRequestError, aiConfigured, chatComplete } from "@/lib/ai";

const PROPOSAL_STATUSES = ["draft", "sent", "won", "lost"] as const;

const sectionSchema = z.string().max(20000).default("");

const createSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  clientName: z.string().trim().max(200).default(""),
  leadId: z
    .string()
    .uuid()
    .optional()
    .nullable()
    .transform((v) => (v === "" || v === "none" ? null : v)),
  scope: sectionSchema,
  deliverables: sectionSchema,
  pricing: sectionSchema,
  timeline: sectionSchema,
  kpis: sectionSchema,
});

const statusSchema = z.enum(PROPOSAL_STATUSES);

function toBack(param: string, message: string): never {
  redirect(`/proposals?${param}=${encodeURIComponent(message)}`);
}

export async function createProposal(formData: FormData) {
  const user = await requireUser();
  const parsed = createSchema.safeParse({
    title: formData.get("title"),
    clientName: formData.get("clientName") ?? "",
    leadId: formData.get("leadId"),
    scope: formData.get("scope") ?? "",
    deliverables: formData.get("deliverables") ?? "",
    pricing: formData.get("pricing") ?? "",
    timeline: formData.get("timeline") ?? "",
    kpis: formData.get("kpis") ?? "",
  });
  if (!parsed.success) {
    toBack("error", parsed.error.issues[0]?.message ?? "Invalid proposal details");
  }
  const data = parsed.data;

  const [row] = await db
    .insert(proposals)
    .values({
      orgId: user.orgId,
      leadId: data.leadId,
      title: data.title,
      clientName: data.clientName,
      status: "draft",
      scope: data.scope,
      deliverables: data.deliverables,
      pricing: data.pricing,
      timeline: data.timeline,
      kpis: data.kpis,
      createdBy: user.id,
    })
    .returning({ id: proposals.id });

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "proposal.created",
    entity: "proposal",
    entityId: row.id,
    meta: { title: data.title },
  });

  revalidatePath("/proposals");
  revalidatePath(`/proposals/${row.id}`);
  redirect(`/proposals/${row.id}`);
}

export async function updateProposal(formData: FormData) {
  const user = await requireUser();
  const id = z.string().uuid().safeParse(formData.get("id") ?? "");
  if (!id.success) toBack("error", "Invalid proposal id");

  const parsed = createSchema.safeParse({
    title: formData.get("title"),
    clientName: formData.get("clientName") ?? "",
    leadId: formData.get("leadId"),
    scope: formData.get("scope") ?? "",
    deliverables: formData.get("deliverables") ?? "",
    pricing: formData.get("pricing") ?? "",
    timeline: formData.get("timeline") ?? "",
    kpis: formData.get("kpis") ?? "",
  });
  if (!parsed.success) {
    redirect(`/proposals/${id.data}?error=${encodeURIComponent(
      parsed.error.issues[0]?.message ?? "Invalid proposal details",
    )}`);
  }
  const data = parsed.data;

  const updated = await db
    .update(proposals)
    .set({
      leadId: data.leadId,
      title: data.title,
      clientName: data.clientName,
      scope: data.scope,
      deliverables: data.deliverables,
      pricing: data.pricing,
      timeline: data.timeline,
      kpis: data.kpis,
      updatedAt: new Date(),
    })
    .where(and(eq(proposals.id, id.data), eq(proposals.orgId, user.orgId)))
    .returning({ id: proposals.id });

  if (!updated.length) redirect("/proposals");

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "proposal.updated",
    entity: "proposal",
    entityId: id.data,
  });

  revalidatePath("/proposals");
  revalidatePath(`/proposals/${id.data}`);
  redirect(`/proposals/${id.data}?saved=1`);
}

export async function setProposalStatus(formData: FormData) {
  const user = await requireUser();
  const id = z.string().uuid().safeParse(formData.get("id") ?? "");
  const status = statusSchema.safeParse(formData.get("status"));
  if (!id.success || !status.success) toBack("error", "Invalid status change");

  const updated = await db
    .update(proposals)
    .set({ status: status.data, updatedAt: new Date() })
    .where(and(eq(proposals.id, id.data), eq(proposals.orgId, user.orgId)))
    .returning({ id: proposals.id });

  if (!updated.length) redirect("/proposals");

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: `proposal.status.${status.data}`,
    entity: "proposal",
    entityId: id.data,
  });

  revalidatePath("/proposals");
  revalidatePath(`/proposals/${id.data}`);
}

/**
 * Drafts ONLY the scope section from knowledge base content. The model is
 * explicitly told never to invent pricing — the pricing field is left
 * untouched and must be filled in by a human.
 */
export async function draftScopeWithAi(formData: FormData) {
  const user = await requireUser();
  const id = z.string().uuid().safeParse(formData.get("id") ?? "");
  if (!id.success) toBack("error", "Invalid proposal id");

  const back = (param: string, message: string) =>
    redirect(`/proposals/${id.data}?${param}=${encodeURIComponent(message)}`);

  const [proposal] = await db
    .select()
    .from(proposals)
    .where(and(eq(proposals.id, id.data), eq(proposals.orgId, user.orgId)))
    .limit(1);
  if (!proposal) redirect("/proposals");

  if (!aiConfigured()) {
    back(
      "ai",
      "No AI provider is connected, so nothing was generated. Add an AI API key in Model settings to enable AI drafting.",
    );
  }

  const docs = await db
    .select({ title: knowledgeDocuments.title, content: knowledgeDocuments.content })
    .from(knowledgeDocuments)
    .where(eq(knowledgeDocuments.orgId, user.orgId))
    .limit(20);

  const knowledge = docs.length
    ? docs
        .map((d) => `# ${d.title}\n${d.content.slice(0, 4000)}`)
        .join("\n\n---\n\n")
        .slice(0, 24000)
    : "No knowledge base documents are available. Draft from the brief only and keep claims general.";

  let result;
  try {
    result = await chatComplete({
      temperature: 0.4,
      maxTokens: 1600,
      messages: [
        {
          role: "system",
          content:
            "You draft the SCOPE section of an agency proposal. You may only use facts, services and terminology found in the provided knowledge base; if something is not covered, keep it general instead of inventing specifics. NEVER invent, estimate or mention prices, budgets or commercial terms — pricing is written by a human and is out of scope for you. Return plain text with short paragraphs and bullet points.",
        },
        {
          role: "user",
          content: `Proposal title: ${proposal.title}
Client: ${proposal.clientName || "Unknown"}
Current scope notes: ${proposal.scope || "(empty)"}
Deliverables notes: ${proposal.deliverables || "(empty)"}

Knowledge base:
${knowledge}

Write the scope section for this proposal based strictly on the knowledge base above. Do not include pricing or payment terms.`,
        },
      ],
    });
  } catch (err) {
    if (err instanceof AiRequestError) {
      back("ai", `AI drafting failed: ${err.message}. The proposal was not modified.`);
    }
    throw err;
  }

  const scope = result.content.trim();
  if (!scope) {
    back("ai", "The AI provider returned an empty draft. The proposal was not modified.");
  }

  await db
    .update(proposals)
    .set({ scope, updatedAt: new Date() })
    .where(and(eq(proposals.id, id.data), eq(proposals.orgId, user.orgId)));

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "proposal.scope.ai_drafted",
    entity: "proposal",
    entityId: id.data,
    meta: { model: result.model },
  });

  revalidatePath(`/proposals/${id.data}`);
  revalidatePath("/proposals");
  redirect(`/proposals/${id.data}?ai=generated`);
}
"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { crmNotes, followUps, leads } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { recordInteraction } from "@/lib/crm";
import { logActivity } from "@/lib/audit";

export async function addNote(formData: FormData) {
  const user = await requireUser();
  const leadId = String(formData.get("leadId") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (!leadId || !body) return;
  const [lead] = await db
    .select({ id: leads.id })
    .from(leads)
    .where(and(eq(leads.id, leadId), eq(leads.orgId, user.orgId)))
    .limit(1);
  if (!lead) return;
  await db.insert(crmNotes).values({ orgId: user.orgId, leadId, body: body.slice(0, 4000), createdBy: user.id });
  await logActivity({ orgId: user.orgId, userId: user.id, action: "lead.note", entity: "lead", entityId: leadId });
  revalidatePath(`/crm/leads/${leadId}`);
}

const interactionSchema = z.object({
  leadId: z.string().uuid(),
  channel: z.string().min(1),
  direction: z.enum(["outbound", "inbound"]),
  subject: z.string().max(300).optional(),
  content: z.string().min(1).max(8000),
});

export async function logInteractionAction(formData: FormData) {
  const user = await requireUser();
  const parsed = interactionSchema.safeParse({
    leadId: formData.get("leadId"),
    channel: formData.get("channel"),
    direction: formData.get("direction"),
    subject: formData.get("subject") ?? "",
    content: formData.get("content"),
  });
  if (!parsed.success) return;
  await recordInteraction({
    orgId: user.orgId,
    leadId: parsed.data.leadId,
    channel: parsed.data.channel,
    direction: parsed.data.direction,
    subject: parsed.data.subject ?? "",
    content: parsed.data.content,
    userId: user.id,
  });
  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "lead.interaction",
    entity: "lead",
    entityId: parsed.data.leadId,
    meta: { direction: parsed.data.direction, channel: parsed.data.channel },
  });
  revalidatePath(`/crm/leads/${parsed.data.leadId}`);
  revalidatePath("/inbox");
  revalidatePath("/follow-ups");
}

export async function scheduleFollowUpAction(formData: FormData) {
  const user = await requireUser();
  const leadId = String(formData.get("leadId") ?? "");
  const dueRaw = String(formData.get("dueAt") ?? "");
  const channel = String(formData.get("channel") ?? "email");
  const note = String(formData.get("note") ?? "");
  const due = new Date(dueRaw);
  if (!leadId || Number.isNaN(due.getTime())) return;

  const [lead] = await db
    .select({ id: leads.id })
    .from(leads)
    .where(and(eq(leads.id, leadId), eq(leads.orgId, user.orgId)))
    .limit(1);
  if (!lead) return;

  await db.insert(followUps).values({ orgId: user.orgId, leadId, dueAt: due, channel, note });
  await db
    .update(leads)
    .set({ nextFollowUpAt: due, status: "follow_up_due", updatedAt: new Date() })
    .where(and(eq(leads.id, leadId), eq(leads.orgId, user.orgId)));
  revalidatePath(`/crm/leads/${leadId}`);
  revalidatePath("/follow-ups");
}

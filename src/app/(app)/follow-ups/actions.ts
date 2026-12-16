"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { activityLogs, followUps, leads } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { recordInteraction } from "@/lib/crm";

import { MESSAGE_CHANNELS } from "@/lib/channels";

const followUpIdSchema = z.string().uuid();

const createSchema = z.object({
  leadId: z.string().uuid(),
  channel: z.enum(MESSAGE_CHANNELS),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a due date."),
  note: z.string().trim().max(2000).optional(),
});

type FollowUpRow = {
  id: string;
  leadId: string;
  channel: string;
  note: string;
  dueAt: Date;
};

async function loadFollowUp(orgId: string, followUpId: string): Promise<FollowUpRow | null> {
  const [row] = await db
    .select({
      id: followUps.id,
      leadId: followUps.leadId,
      channel: followUps.channel,
      note: followUps.note,
      dueAt: followUps.dueAt,
    })
    .from(followUps)
    .where(and(eq(followUps.orgId, orgId), eq(followUps.id, followUpId)))
    .limit(1);
  return row ?? null;
}

async function leadInOrg(orgId: string, leadId: string) {
  const [lead] = await db
    .select({ id: leads.id, doNotContact: leads.doNotContact })
    .from(leads)
    .where(and(eq(leads.orgId, orgId), eq(leads.id, leadId)))
    .limit(1);
  return lead ?? null;
}

/**
 * Mark a follow-up as sent: write the real outbound interaction through
 * recordInteraction (which stamps lastContactedAt, bumps the follow-up count
 * and moves early-stage leads to `contacted`), then close the follow-up and
 * clear the lead's next-follow-up pointer.
 */
export async function markFollowUpSent(formData: FormData) {
  const user = await requireUser();
  const parsed = followUpIdSchema.safeParse(formData.get("followUpId"));
  if (!parsed.success) return;
  const followUp = await loadFollowUp(user.orgId, parsed.data);
  if (!followUp) return;
  const lead = await leadInOrg(user.orgId, followUp.leadId);
  if (!lead || lead.doNotContact) return;

  const interaction = await recordInteraction({
    orgId: user.orgId,
    leadId: followUp.leadId,
    channel: followUp.channel,
    direction: "outbound",
    subject: "Follow-up",
    content: followUp.note || "Follow-up sent.",
    userId: user.id,
  });

  await db
    .update(followUps)
    .set({ status: "sent", interactionId: interaction?.id ?? null })
    .where(and(eq(followUps.orgId, user.orgId), eq(followUps.id, followUp.id)));

  await db
    .update(leads)
    .set({ nextFollowUpAt: null, updatedAt: new Date() })
    .where(and(eq(leads.orgId, user.orgId), eq(leads.id, followUp.leadId)));

  await db.insert(activityLogs).values({
    orgId: user.orgId,
    userId: user.id,
    action: "follow_up.sent",
    entity: "follow_up",
    entityId: followUp.id,
  });

  revalidatePath("/follow-ups");
  revalidatePath("/inbox");
  revalidatePath(`/leads/${followUp.leadId}`);
}

/** Push a pending follow-up out by three days. */
export async function snoozeFollowUp(formData: FormData) {
  const user = await requireUser();
  const parsed = followUpIdSchema.safeParse(formData.get("followUpId"));
  if (!parsed.success) return;
  const followUp = await loadFollowUp(user.orgId, parsed.data);
  if (!followUp) return;

  const snoozedAt = new Date(followUp.dueAt.getTime() + 3 * 24 * 60 * 60 * 1000);

  await db
    .update(followUps)
    .set({ dueAt: snoozedAt })
    .where(and(eq(followUps.orgId, user.orgId), eq(followUps.id, followUp.id)));

  await db.insert(activityLogs).values({
    orgId: user.orgId,
    userId: user.id,
    action: "follow_up.snoozed",
    entity: "follow_up",
    entityId: followUp.id,
  });

  revalidatePath("/follow-ups");
}

/** Cancel a pending follow-up without logging any interaction. */
export async function cancelFollowUp(formData: FormData) {
  const user = await requireUser();
  const parsed = followUpIdSchema.safeParse(formData.get("followUpId"));
  if (!parsed.success) return;
  const followUp = await loadFollowUp(user.orgId, parsed.data);
  if (!followUp) return;

  await db
    .update(followUps)
    .set({ status: "cancelled" })
    .where(and(eq(followUps.orgId, user.orgId), eq(followUps.id, followUp.id)));

  await db.insert(activityLogs).values({
    orgId: user.orgId,
    userId: user.id,
    action: "follow_up.cancelled",
    entity: "follow_up",
    entityId: followUp.id,
  });

  revalidatePath("/follow-ups");
}

/** Schedule a follow-up for a lead and point the lead at its next due date. */
export async function createFollowUp(formData: FormData) {
  const user = await requireUser();
  const raw = {
    leadId: formData.get("leadId"),
    channel: formData.get("channel"),
    dueDate: formData.get("dueDate"),
    note: formData.get("note") ?? undefined,
  };
  const parsed = createSchema.safeParse({
    ...raw,
    leadId: typeof raw.leadId === "string" ? raw.leadId : "",
    channel: typeof raw.channel === "string" ? raw.channel : "",
    dueDate: typeof raw.dueDate === "string" ? raw.dueDate : "",
    note: typeof raw.note === "string" && raw.note.trim() ? raw.note.trim() : undefined,
  });
  if (!parsed.success) return;
  const { leadId, channel, dueDate, note } = parsed.data;
  const lead = await leadInOrg(user.orgId, leadId);
  if (!lead || lead.doNotContact) return;

  const dueAt = new Date(`${dueDate}T09:00:00`);

  await db.insert(followUps).values({
    orgId: user.orgId,
    leadId,
    dueAt,
    channel,
    status: "pending",
    note: note ?? "",
  });

  await db
    .update(leads)
    .set({
      nextFollowUpAt: dueAt,
      status: sql`case when ${leads.status} in ('new','researched','ready_to_contact','contacted') then 'follow_up_due' else ${leads.status} end`,
      updatedAt: new Date(),
    })
    .where(and(eq(leads.orgId, user.orgId), eq(leads.id, leadId)));

  await db.insert(activityLogs).values({
    orgId: user.orgId,
    userId: user.id,
    action: "follow_up.created",
    entity: "lead",
    entityId: leadId,
  });

  revalidatePath("/follow-ups");
  revalidatePath("/inbox");
  revalidatePath(`/leads/${leadId}`);
}
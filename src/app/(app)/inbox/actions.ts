"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { activityLogs, followUps, leads } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { recordInteraction } from "@/lib/crm";

import { MESSAGE_CHANNELS } from "@/lib/channels";

export type InboxActionState = { ok?: boolean; error?: string } | null;

const channelSchema = z.enum(MESSAGE_CHANNELS);

const replySchema = z.object({
  leadId: z.string().uuid(),
  channel: channelSchema,
  content: z.string().trim().min(1, "Write the reply content.").max(8000),
});

const leadIdSchema = z.string().uuid();

async function logActivity(
  orgId: string,
  userId: string,
  action: string,
  entityId: string,
) {
  await db.insert(activityLogs).values({
    orgId,
    userId,
    action,
    entity: "lead",
    entityId,
  });
}

async function assertLead(orgId: string, leadId: string) {
  const [lead] = await db
    .select({ id: leads.id })
    .from(leads)
    .where(and(eq(leads.orgId, orgId), eq(leads.id, leadId)))
    .limit(1);
  return lead ?? null;
}

/**
 * Log an inbound reply from the lead. This is the real persistence path:
 * recordInteraction writes the interaction row and updates lead timestamps,
 * status and pending follow-ups in one go.
 */
export async function logInboundReply(
  _prev: InboxActionState,
  formData: FormData,
): Promise<InboxActionState> {
  const user = await requireUser();
  const parsed = replySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid reply." };
  }
  const { leadId, channel, content } = parsed.data;
  const lead = await assertLead(user.orgId, leadId);
  if (!lead) return { error: "Lead not found." };

  await recordInteraction({
    orgId: user.orgId,
    leadId,
    channel,
    direction: "inbound",
    content,
    userId: user.id,
  });
  await logActivity(user.orgId, user.id, "inbox.reply_logged", leadId);
  revalidatePath("/inbox");
  revalidatePath(`/leads/${leadId}`);
  return { ok: true };
}

/**
 * Flag the lead as do-not-contact, stop the pipeline and cancel every pending
 * follow-up so no agent or human nudges them again.
 */
export async function markDoNotContact(formData: FormData) {
  const user = await requireUser();
  const parsed = leadIdSchema.safeParse(formData.get("leadId"));
  if (!parsed.success) return;
  const leadId = parsed.data;
  const lead = await assertLead(user.orgId, leadId);
  if (!lead) return;

  await db
    .update(leads)
    .set({
      doNotContact: true,
      status: "do_not_contact",
      nextFollowUpAt: null,
      updatedAt: new Date(),
    })
    .where(and(eq(leads.orgId, user.orgId), eq(leads.id, leadId)));

  await db
    .update(followUps)
    .set({ status: "cancelled" })
    .where(
      and(
        eq(followUps.orgId, user.orgId),
        eq(followUps.leadId, leadId),
        eq(followUps.status, "pending"),
      ),
    );

  await logActivity(user.orgId, user.id, "lead.do_not_contact", leadId);
  revalidatePath("/inbox");
  revalidatePath("/follow-ups");
  revalidatePath(`/leads/${leadId}`);
}

/**
 * Mark the conversation as replied without writing a new message: stamp
 * lastReplyAt, promote the status where it makes sense and cancel pending
 * follow-ups.
 */
export async function markReplied(formData: FormData) {
  const user = await requireUser();
  const parsed = leadIdSchema.safeParse(formData.get("leadId"));
  if (!parsed.success) return;
  const leadId = parsed.data;
  const lead = await assertLead(user.orgId, leadId);
  if (!lead) return;

  await db
    .update(leads)
    .set({
      lastReplyAt: new Date(),
      nextFollowUpAt: null,
      status: sql`case when ${leads.status} in ('new','researched','ready_to_contact','contacted','follow_up_due') then 'replied' else ${leads.status} end`,
      updatedAt: new Date(),
    })
    .where(and(eq(leads.orgId, user.orgId), eq(leads.id, leadId)));

  await db
    .update(followUps)
    .set({ status: "cancelled" })
    .where(
      and(
        eq(followUps.orgId, user.orgId),
        eq(followUps.leadId, leadId),
        eq(followUps.status, "pending"),
      ),
    );

  await logActivity(user.orgId, user.id, "inbox.marked_replied", leadId);
  revalidatePath("/inbox");
  revalidatePath("/follow-ups");
  revalidatePath(`/leads/${leadId}`);
}
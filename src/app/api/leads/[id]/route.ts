import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { companies, contacts, crmNotes, followUps, interactions, leads } from "@/lib/db/schema";
import { getSessionUser } from "@/lib/auth";
import { fail, ok } from "@/lib/api";
import { leadContext } from "@/lib/crm";
import { logActivity } from "@/lib/audit";
import { LEAD_STATUSES } from "@/lib/utils";

const schema = z.object({
  status: z.enum(LEAD_STATUSES).optional(),
  score: z.number().min(0).max(100).optional(),
  ownerId: z.string().uuid().nullable().optional(),
  doNotContact: z.boolean().optional(),
});

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);
  const { id } = await params;
  const context = await leadContext(user.orgId, id);
  if (!context) return fail("Lead not found.", 404);
  return ok(context);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);
  const { id } = await params;

  const [lead] = await db
    .select({ id: leads.id, companyId: leads.companyId })
    .from(leads)
    .where(and(eq(leads.id, id), eq(leads.orgId, user.orgId)))
    .limit(1);
  if (!lead) return fail("Lead not found.", 404);

  await db.delete(leads).where(and(eq(leads.id, id), eq(leads.orgId, user.orgId)));

  const remaining = await db
    .select({ id: leads.id })
    .from(leads)
    .where(and(eq(leads.companyId, lead.companyId), eq(leads.orgId, user.orgId)))
    .limit(1);
  if (remaining.length === 0) {
    await db.delete(companies).where(and(eq(companies.id, lead.companyId), eq(companies.orgId, user.orgId)));
  }

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "lead.deleted",
    entity: "lead",
    entityId: id,
  });

  return ok({ ok: true });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);
  const { id } = await params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("Invalid JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid body");

  const [existing] = await db
    .select({ id: leads.id, status: leads.status })
    .from(leads)
    .where(and(eq(leads.id, id), eq(leads.orgId, user.orgId)))
    .limit(1);
  if (!existing) return fail("Lead not found.", 404);

  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.status) patch.status = parsed.data.status;
  if (parsed.data.score !== undefined) patch.score = parsed.data.score;
  if (parsed.data.ownerId !== undefined) patch.ownerId = parsed.data.ownerId;
  if (parsed.data.doNotContact !== undefined) {
    patch.doNotContact = parsed.data.doNotContact;
    if (parsed.data.doNotContact) {
      patch.status = "do_not_contact";
      patch.nextFollowUpAt = null;
    }
  }

  const [updated] = await db
    .update(leads)
    .set(patch)
    .where(and(eq(leads.id, id), eq(leads.orgId, user.orgId)))
    .returning();

  if (parsed.data.doNotContact) {
    await db
      .update(followUps)
      .set({ status: "cancelled" })
      .where(and(eq(followUps.leadId, id), eq(followUps.status, "pending")));
  }

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "lead.updated",
    entity: "lead",
    entityId: id,
    meta: { status: parsed.data.status, doNotContact: parsed.data.doNotContact },
  });

  return ok({ lead: updated });
}

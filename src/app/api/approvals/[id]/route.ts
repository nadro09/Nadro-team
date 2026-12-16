import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { approvalRequests, integrations } from "@/lib/db/schema";
import { getSessionUser, canManage } from "@/lib/auth";
import { fail, ok } from "@/lib/api";
import { recordInteraction } from "@/lib/crm";
import { logActivity } from "@/lib/audit";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);
  if (!canManage(user)) return fail("Only owners and admins can decide approvals.", 403);

  const { id } = await params;
  let body: { decision?: string };
  try {
    body = await req.json();
  } catch {
    return fail("Invalid JSON body");
  }
  const decision = body.decision === "approve" ? "approved" : body.decision === "reject" ? "rejected" : null;
  if (!decision) return fail("decision must be approve or reject.");

  const [approval] = await db
    .select()
    .from(approvalRequests)
    .where(and(eq(approvalRequests.id, id), eq(approvalRequests.orgId, user.orgId)))
    .limit(1);
  if (!approval) return fail("Approval not found.", 404);
  if (approval.status !== "pending") return fail("This request was already decided.", 409);

  let outcome = "";
  if (decision === "approved" && approval.type === "send_message") {
    const payload = (approval.payload ?? {}) as {
      leadId?: string;
      channel?: string;
      subject?: string;
      content?: string;
    };
    const channel = payload.channel ?? "email";
    const [integration] = await db
      .select({ status: integrations.status })
      .from(integrations)
      .where(and(eq(integrations.orgId, user.orgId), eq(integrations.provider, channel)))
      .limit(1);
    const connected = integration?.status === "connected";
    if (payload.leadId && payload.content) {
      await recordInteraction({
        orgId: user.orgId,
        leadId: payload.leadId,
        channel,
        direction: "outbound",
        subject: payload.subject ?? "",
        content: payload.content,
        status: connected ? "sent" : "draft",
        userId: user.id,
      });
    }
    outcome = connected
      ? `Approved and sent on ${channel}.`
      : `Approved. The ${channel} channel is not connected, so the message was stored as an approved draft in the lead history instead of being sent.`;
  } else if (decision === "approved") {
    outcome = "Approved.";
  } else {
    outcome = "Rejected. Nothing was executed.";
  }

  await db
    .update(approvalRequests)
    .set({ status: decision, decidedBy: user.id, decidedAt: new Date() })
    .where(eq(approvalRequests.id, id));

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: `approval.${decision}`,
    entity: "approval",
    entityId: id,
    meta: { type: approval.type, outcome },
  });

  return ok({ ok: true, outcome });
}

import { db } from "./db";
import { activityLogs } from "./db/schema";

export async function logActivity(input: {
  orgId: string;
  userId?: string | null;
  action: string;
  entity?: string;
  entityId?: string;
  meta?: Record<string, unknown>;
}) {
  await db.insert(activityLogs).values({
    orgId: input.orgId,
    userId: input.userId ?? null,
    action: input.action,
    entity: input.entity ?? "",
    entityId: input.entityId ?? "",
    meta: input.meta,
  });
}

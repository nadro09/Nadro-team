import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { agentRuns, taskSteps, tasks } from "@/lib/db/schema";
import { getSessionUser } from "@/lib/auth";
import { fail, ok } from "@/lib/api";
import { executeTask, retryFailedSteps } from "@/lib/agent";
import { logActivity } from "@/lib/audit";

const schema = z.object({
  action: z.enum(["pause", "resume", "stop", "retry"]),
});

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);
  const { id } = await params;
  const [task] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, id), eq(tasks.orgId, user.orgId)))
    .limit(1);
  if (!task) return fail("Task not found.", 404);
  const [steps, runs] = await Promise.all([
    db.select().from(taskSteps).where(eq(taskSteps.taskId, id)).orderBy(asc(taskSteps.idx)),
    db.select().from(agentRuns).where(eq(agentRuns.taskId, id)).orderBy(desc(agentRuns.startedAt)),
  ]);
  return ok({ task, steps, runs });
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
  if (!parsed.success) return fail("Unknown action.");

  const [task] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, id), eq(tasks.orgId, user.orgId)))
    .limit(1);
  if (!task) return fail("Task not found.", 404);

  const action = parsed.data.action;
  if (action === "pause") {
    await db.update(tasks).set({ status: "paused", updatedAt: new Date() }).where(eq(tasks.id, id));
  } else if (action === "stop") {
    await db
      .update(tasks)
      .set({ status: "cancelled", error: "Stopped by a user.", updatedAt: new Date() })
      .where(eq(tasks.id, id));
  } else if (action === "resume") {
    await db.update(tasks).set({ status: "queued", updatedAt: new Date() }).where(eq(tasks.id, id));
    void executeTask(id).catch(() => undefined);
  } else if (action === "retry") {
    void retryFailedSteps(id).catch(() => undefined);
  }

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: `task.${action}`,
    entity: "task",
    entityId: id,
  });

  const [updated] = await db.select().from(tasks).where(eq(tasks.id, id)).limit(1);
  return ok({ task: updated });
}

import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { tasks } from "@/lib/db/schema";
import { getSessionUser } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/api";
import { createTask, executeTask } from "@/lib/agent";
import { logActivity } from "@/lib/audit";

const schema = z.object({
  title: z.string().min(3).max(160),
  goal: z.string().min(5).max(4000),
  agentKey: z.string().max(40).optional().default("main"),
  projectId: z.string().uuid().nullable().optional(),
});

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;

  const task = await createTask({
    orgId: user.orgId,
    userId: user.id,
    title: parsed.data.title,
    goal: parsed.data.goal,
    agentKey: parsed.data.agentKey,
    projectId: parsed.data.projectId ?? null,
  });

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "task.created",
    entity: "task",
    entityId: task.id,
    meta: { agentKey: task.agentKey },
  });

  // The run continues in this process; the workspace polls the task row.
  void executeTask(task.id).catch(() => undefined);

  return ok({ task });
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);
  const rows = await db
    .select()
    .from(tasks)
    .where(eq(tasks.orgId, user.orgId))
    .orderBy(desc(tasks.createdAt))
    .limit(100);
  return ok({ tasks: rows });
}

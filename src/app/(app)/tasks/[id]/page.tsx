import { and, asc, desc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { agentRuns, taskSteps, tasks } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { PageBody } from "@/components/page-body";
import { PageHeader } from "@/components/ui";
import { TaskWorkspace } from "@/components/task-workspace";

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;

  const [task] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, id), eq(tasks.orgId, user.orgId)))
    .limit(1);
  if (!task) notFound();

  const [steps, runs] = await Promise.all([
    db.select().from(taskSteps).where(eq(taskSteps.taskId, id)).orderBy(asc(taskSteps.idx)),
    db.select().from(agentRuns).where(eq(agentRuns.taskId, id)).orderBy(desc(agentRuns.startedAt)),
  ]);

  return (
    <PageBody>
      <PageHeader
        eyebrow={
          <>
            <Link href="/tasks" className="hover:underline">
              Tasks
            </Link>{" "}
            / workspace
          </>
        }
        title="Agent workspace"
        subtitle="Live plan, tool calls, execution log and the verified result. Nothing here is simulated."
      />
      <TaskWorkspace
        initialTask={{
          id: task.id,
          title: task.title,
          goal: task.goal,
          agentKey: task.agentKey,
          status: task.status,
          progress: task.progress,
          result: task.result,
          error: task.error,
          createdAt: task.createdAt.toISOString(),
          updatedAt: task.updatedAt.toISOString(),
        }}
        initialSteps={steps.map((s) => ({
          id: s.id,
          idx: s.idx,
          title: s.title,
          tool: s.tool,
          status: s.status,
          log: s.log,
          startedAt: s.startedAt?.toISOString() ?? null,
          finishedAt: s.finishedAt?.toISOString() ?? null,
        }))}
        initialRuns={runs.map((r) => ({
          id: r.id,
          agentKey: r.agentKey,
          model: r.model,
          status: r.status,
          tokensIn: r.tokensIn,
          tokensOut: r.tokensOut,
          costUsd: r.costUsd,
          startedAt: r.startedAt.toISOString(),
          error: r.error,
        }))}
      />
    </PageBody>
  );
}

import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { projects, tasks } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { aiConfigured } from "@/lib/ai";
import { PageBody } from "@/components/page-body";
import { PageHeader, StatusPill, EmptyState, Card, Notice } from "@/components/ui";
import { NewTaskForm } from "@/components/new-task-form";
import { timeAgo, titleCase } from "@/lib/utils";

const FILTERS = ["all", "running", "completed", "failed", "queued", "paused", "cancelled"];

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const user = await requireUser();
  const { status = "all" } = await searchParams;

  const [rows, projectRows] = await Promise.all([
    db.select().from(tasks).where(eq(tasks.orgId, user.orgId)).orderBy(desc(tasks.createdAt)).limit(80),
    db
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(eq(projects.orgId, user.orgId))
      .orderBy(desc(projects.updatedAt)),
  ]);

  const filtered = status === "all" ? rows : rows.filter((r) => r.status === status);

  return (
    <PageBody>
      <PageHeader
        eyebrow="Agent engine"
        title="Task center"
        subtitle="Every agent run is a task with a plan, real tool calls and an execution log you can audit."
      />

      {!aiConfigured() && (
        <div className="mb-5">
          <Notice tone="warn" title="No AI provider connected">
            Tasks need a model to plan and reason. Add <code>AI_API_KEY</code> in the environment
            (see Model settings) and the planner will start working.
          </Notice>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
            New task
          </h2>
          <NewTaskForm projects={projectRows} aiConfigured={aiConfigured()} />
        </section>

        <section>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {FILTERS.map((f) => (
              <Link
                key={f}
                href={`/tasks${f === "all" ? "" : `?status=${f}`}`}
                className={`chip border ${
                  status === f
                    ? "border-ink bg-ink text-white dark:border-chwix dark:bg-chwix dark:text-ink"
                    : "border-line text-muted dark:border-night-line dark:text-night-muted"
                }`}
              >
                {titleCase(f)}
              </Link>
            ))}
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title="No tasks in this view"
              description="Start one on the left — the agent plans the steps, calls tools and reports back."
            />
          ) : (
            <div className="space-y-2">
              {filtered.map((task) => (
                <Link key={task.id} href={`/tasks/${task.id}`} className="block">
                  <Card className="transition hover:border-chwix">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-medium">{task.title}</p>
                        <p className="mt-0.5 line-clamp-2 text-[12px] text-muted dark:text-night-muted">
                          {task.goal}
                        </p>
                      </div>
                      <StatusPill status={task.status} />
                    </div>
                    <div className="mt-2 flex items-center gap-3 text-[11px] text-muted dark:text-night-muted">
                      <span className="chip bg-black/5 dark:bg-white/10">{task.agentKey}</span>
                      <span>{task.progress}%</span>
                      <span className="ms-auto">{timeAgo(task.createdAt)}</span>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </PageBody>
  );
}

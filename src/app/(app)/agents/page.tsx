import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Bot, ChevronRight } from "lucide-react";
import { db } from "@/lib/db";
import { agentRuns, agents } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { ensureAgents } from "@/lib/agent";
import { PageBody } from "@/components/page-body";
import { Badge, Card, EmptyState, PageHeader, StatusPill } from "@/components/ui";
import { cn, timeAgo } from "@/lib/utils";
import { toggleAgent } from "./actions";

export const metadata = { title: "Agents · CHWIX AI" };

export default async function AgentsPage() {
  const user = await requireUser();
  // Idempotent: creates the 8 preset agents the first time an org opens this page.
  await ensureAgents(user.orgId);

  const [agentRows, runRows] = await Promise.all([
    db
      .select({
        key: agents.key,
        name: agents.name,
        tagline: agents.tagline,
        tools: agents.tools,
        enabled: agents.enabled,
      })
      .from(agents)
      .where(eq(agents.orgId, user.orgId))
      .orderBy(agents.createdAt),
    db
      .select({
        agentKey: agentRuns.agentKey,
        status: agentRuns.status,
        startedAt: agentRuns.startedAt,
      })
      .from(agentRuns)
      .where(eq(agentRuns.orgId, user.orgId))
      .orderBy(desc(agentRuns.startedAt))
      .limit(500),
  ]);

  type RunInfo = { count: number; lastStatus: string | null; lastAt: Date | null };
  const runsByAgent = new Map<string, RunInfo>();
  for (const row of runRows) {
    const info = runsByAgent.get(row.agentKey) ?? {
      count: 0,
      lastStatus: null,
      lastAt: null,
    };
    info.count += 1;
    if (!info.lastAt) {
      info.lastAt = row.startedAt;
      info.lastStatus = row.status;
    }
    runsByAgent.set(row.agentKey, info);
  }

  return (
    <PageBody>
      <PageHeader
        eyebrow="Workspace"
        title="Agents"
        subtitle="The specialists that plan, research and execute work in your agency. Toggle an agent off and CHWIX will stop routing new tasks to it."
      />

      {agentRows.length === 0 ? (
        <EmptyState
          icon={<Bot className="h-8 w-8" />}
          title="No agents yet"
          description="Refresh this page and CHWIX will create the eight default specialists for your organisation."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {agentRows.map((agent) => {
            const runs = runsByAgent.get(agent.key) ?? {
              count: 0,
              lastStatus: null,
              lastAt: null,
            };
            return (
              <Card key={agent.key} as="article" className="flex h-full flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <Link href={`/agents/${agent.key}`} className="group flex items-start gap-2">
                    <div>
                      <p className="font-display text-[17px] leading-tight group-hover:underline">
                        {agent.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] uppercase tracking-wide text-muted dark:text-night-muted">
                        {agent.key}
                      </p>
                    </div>
                    <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted transition group-hover:translate-x-0.5" />
                  </Link>
                  <form action={toggleAgent}>
                    <input type="hidden" name="key" value={agent.key} />
                    <button
                      type="submit"
                      className={cn(
                        "chip cursor-pointer",
                        agent.enabled
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "bg-black/5 text-muted dark:bg-white/10 dark:text-night-muted",
                      )}
                      title={agent.enabled ? "Disable this agent" : "Enable this agent"}
                    >
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          agent.enabled ? "bg-emerald-500" : "bg-muted dark:bg-night-muted",
                        )}
                      />
                      {agent.enabled ? "Enabled" : "Disabled"}
                    </button>
                  </form>
                </div>

                <p className="text-sm text-muted dark:text-night-muted">{agent.tagline}</p>

                <div className="flex flex-wrap gap-1.5">
                  {agent.tools.slice(0, 4).map((tool) => (
                    <Badge key={tool}>{tool.replace(/_/g, " ")}</Badge>
                  ))}
                  {agent.tools.length > 4 ? (
                    <Badge>+{agent.tools.length - 4} more</Badge>
                  ) : null}
                </div>

                <div className="mt-auto flex items-center justify-between border-t border-line pt-3 text-xs dark:border-night-line">
                  <span className="text-muted dark:text-night-muted">
                    {runs.count} run{runs.count === 1 ? "" : "s"}
                  </span>
                  <span className="flex items-center gap-2">
                    {runs.lastStatus ? (
                      <>
                        <StatusPill status={runs.lastStatus} />
                        <span className="text-muted dark:text-night-muted">
                          {timeAgo(runs.lastAt)}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted dark:text-night-muted">Never run</span>
                    )}
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </PageBody>
  );
}
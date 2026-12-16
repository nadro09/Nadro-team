import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { ArrowLeft, Wrench } from "lucide-react";
import { db } from "@/lib/db";
import { agentRuns, agents } from "@/lib/db/schema";
import { canManage, requireUser } from "@/lib/auth";
import { TOOL_MAP } from "@/lib/tools";
import { PageBody } from "@/components/page-body";
import { Card, EmptyState, Notice, PageHeader, SectionTitle, StatusPill } from "@/components/ui";
import { cn, formatDateTime, money } from "@/lib/utils";
import { saveSystemPrompt, toggleAgent } from "../actions";

type PageProps = {
  params: Promise<{ key: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: PageProps) {
  const { key } = await params;
  return { title: `Agent · ${key} · CHWIX AI` };
}

const ERROR_MESSAGES: Record<string, string> = {
  prompt: "The system prompt could not be saved — it must not be empty.",
  notfound: "That agent does not exist in this organisation.",
};

export default async function AgentDetailPage({ params, searchParams }: PageProps) {
  const user = await requireUser();
  const { key } = await params;
  const sp = await searchParams;
  const errorParam = typeof sp.error === "string" ? sp.error : undefined;
  const saved = sp.saved === "1";

  const [agent] = await db
    .select()
    .from(agents)
    .where(and(eq(agents.orgId, user.orgId), eq(agents.key, key)))
    .limit(1);
  if (!agent) notFound();

  const runs = await db
    .select()
    .from(agentRuns)
    .where(and(eq(agentRuns.orgId, user.orgId), eq(agentRuns.agentKey, key)))
    .orderBy(desc(agentRuns.startedAt))
    .limit(15);

  return (
    <PageBody>
      <Link
        href="/agents"
        className="mb-2 inline-flex items-center gap-1 text-xs text-muted hover:text-ink dark:text-night-muted dark:hover:text-night-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> All agents
      </Link>

      <PageHeader
        eyebrow={`Agent · ${agent.key}`}
        title={agent.name}
        subtitle={agent.tagline}
        actions={
          <form action={toggleAgent}>
            <input type="hidden" name="key" value={agent.key} />
            <button
              type="submit"
              className={cn(
                "btn",
                agent.enabled
                  ? "border border-line bg-transparent text-ink hover:bg-black/[0.04] dark:border-night-line dark:text-night-ink dark:hover:bg-white/5"
                  : "btn-primary",
              )}
            >
              {agent.enabled ? "Disable agent" : "Enable agent"}
            </button>
          </form>
        }
      />

      {errorParam ? (
        <div className="mb-4">
          <Notice tone="error" title="Could not save">
            {ERROR_MESSAGES[errorParam] ?? "Something went wrong."}
          </Notice>
        </div>
      ) : null}
      {saved && !errorParam ? (
        <div className="mb-4">
          <Notice tone="success" title="Saved">
            The system prompt for {agent.name} was updated.
          </Notice>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionTitle>System prompt</SectionTitle>
          {canManage(user) ? (
            <form action={saveSystemPrompt} className="space-y-3">
              <input type="hidden" name="key" value={agent.key} />
              <textarea
                name="systemPrompt"
                defaultValue={agent.systemPrompt}
                rows={7}
                className="input font-mono text-[13px] leading-6"
              />
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-muted dark:text-night-muted">
                  Owners and admins only. This prompt steers every run of {agent.name}.
                </p>
                <button type="submit" className="btn-primary">
                  Save prompt
                </button>
              </div>
            </form>
          ) : (
            <>
              <p className="whitespace-pre-wrap rounded-xl border border-line bg-paper p-3 font-mono text-[13px] leading-6 dark:border-night-line dark:bg-night-bg">
                {agent.systemPrompt}
              </p>
              <p className="mt-2 text-xs text-muted dark:text-night-muted">
                Only owners and admins can edit this prompt.
              </p>
            </>
          )}
        </Card>

        <Card>
          <SectionTitle>Tools ({agent.tools.length})</SectionTitle>
          {agent.tools.length === 0 ? (
            <EmptyState
              icon={<Wrench className="h-7 w-7" />}
              title="No tools assigned"
              description="This agent cannot touch any system — it can only reason over text."
            />
          ) : (
            <ul className="space-y-2.5">
              {agent.tools.map((name) => {
                const tool = TOOL_MAP.get(name);
                return (
                  <li
                    key={name}
                    className="rounded-xl border border-line p-3 dark:border-night-line"
                  >
                    <p className="font-mono text-xs font-semibold text-ink dark:text-night-ink">
                      {name}
                      {tool?.requiresApproval ? (
                        <span className="chip ms-2 bg-chwix-soft text-ink dark:bg-chwix/20 dark:text-chwix">
                          needs approval
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-1 text-[13px] leading-5 text-muted dark:text-night-muted">
                      {tool?.description ?? "Unknown tool — not in the current tool catalogue."}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-6">
        <SectionTitle>Last 15 runs</SectionTitle>
        {runs.length === 0 ? (
          <EmptyState
            title="No runs yet"
            description={`When ${agent.name} executes a task, every run lands here with its tokens, cost and result.`}
          />
        ) : (
          <div className="table-wrap">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Started</th>
                  <th>Model</th>
                  <th>Tokens in / out</th>
                  <th>Cost</th>
                  <th>Task</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => (
                  <tr key={run.id}>
                    <td>
                      <StatusPill status={run.status} />
                      {run.error ? (
                        <p className="mt-1 max-w-[220px] truncate text-xs text-red-600 dark:text-red-300" title={run.error}>
                          {run.error}
                        </p>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap text-muted dark:text-night-muted">
                      {formatDateTime(run.startedAt)}
                    </td>
                    <td className="font-mono text-xs">{run.model || "—"}</td>
                    <td className="whitespace-nowrap tabular-nums">
                      {run.tokensIn.toLocaleString()} / {run.tokensOut.toLocaleString()}
                    </td>
                    <td className="whitespace-nowrap tabular-nums">{money(run.costUsd)}</td>
                    <td>
                      {run.taskId ? (
                        <Link
                          href={`/tasks/${run.taskId}`}
                          className="text-chwix-deep underline-offset-2 hover:underline"
                        >
                          View task
                        </Link>
                      ) : (
                        <span className="text-muted dark:text-night-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </PageBody>
  );
}
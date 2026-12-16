import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { companies, leads, tasks } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { aiConfigured } from "@/lib/ai";
import { PageBodyWide } from "@/components/page-body";
import { PageHeader, Card, StatusPill, Notice, SectionTitle, EmptyState } from "@/components/ui";
import { ResearchTool } from "@/components/research-tool";
import { timeAgo } from "@/lib/utils";

export default async function ResearchPage() {
  const user = await requireUser();

  const [recentCompanies, researchTasks] = await Promise.all([
    db
      .select({
        id: leads.id,
        score: leads.score,
        status: leads.status,
        name: companies.name,
        website: companies.website,
        city: companies.city,
        createdAt: leads.createdAt,
      })
      .from(leads)
      .innerJoin(companies, eq(companies.id, leads.companyId))
      .where(eq(leads.orgId, user.orgId))
      .orderBy(desc(leads.createdAt))
      .limit(8),
    db
      .select()
      .from(tasks)
      .where(eq(tasks.orgId, user.orgId))
      .orderBy(desc(tasks.createdAt))
      .limit(20),
  ]);

  const research = researchTasks.filter((t) => ["research", "main", "leadgen"].includes(t.agentKey)).slice(0, 6);

  return (
    <PageBodyWide>
      <PageHeader
        eyebrow="Business intelligence"
        title="Market research"
        subtitle="Read a real website and see the confirmed gaps. Agent-driven market sweeps run as tasks with a full log."
        actions={
          <Link href="/tasks" className="btn-primary">
            Start a research task
          </Link>
        }
      />

      {!aiConfigured() && (
        <div className="mb-5">
          <Notice tone="warn" title="Website analysis works without a model">
            The analyzer below reads the page itself (HTTPS, viewport, booking CTA, contacts, socials).
            Only agent-written narratives need an AI provider.
          </Notice>
        </div>
      )}

      <ResearchTool />

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section>
          <SectionTitle>Recent research runs</SectionTitle>
          {research.length === 0 ? (
            <EmptyState title="No research tasks yet" description="Start one from the task center." />
          ) : (
            <div className="space-y-2">
              {research.map((task) => (
                <Link key={task.id} href={`/tasks/${task.id}`} className="block">
                  <Card className="transition hover:border-chwix">
                    <div className="flex items-center justify-between gap-3">
                      <p className="truncate text-[13px] font-medium">{task.title}</p>
                      <StatusPill status={task.status} />
                    </div>
                    <p className="mt-1 text-[11px] text-muted dark:text-night-muted">
                      {task.agentKey} · {timeAgo(task.createdAt)}
                    </p>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section>
          <SectionTitle>Newest companies in the CRM</SectionTitle>
          {recentCompanies.length === 0 ? (
            <EmptyState title="No companies yet" description="Analyze a site above to create the first one." />
          ) : (
            <div className="table-wrap">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>City</th>
                    <th>Score</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recentCompanies.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <Link href={`/crm/leads/${c.id}`} className="font-medium hover:underline">
                          {c.name}
                        </Link>
                      </td>
                      <td className="text-[12px]">{c.city || "—"}</td>
                      <td className="font-mono text-[12px]">{c.score}</td>
                      <td>
                        <StatusPill status={c.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </PageBodyWide>
  );
}

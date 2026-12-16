import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { tasks } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { aiConfigured } from "@/lib/ai";
import { env } from "@/lib/env";
import { PageBodyWide } from "@/components/page-body";
import { PageHeader, Card, StatusPill, Notice, SectionTitle, EmptyState, Stat } from "@/components/ui";
import { LeadgenLaunch } from "@/components/leadgen-launch";
import { timeAgo } from "@/lib/utils";

export default async function LeadgenPage() {
  const user = await requireUser();
  const rows = await db
    .select()
    .from(tasks)
    .where(eq(tasks.orgId, user.orgId))
    .orderBy(desc(tasks.createdAt))
    .limit(30);
  const leadgenTasks = rows.filter((r) => ["leadgen", "research", "main"].includes(r.agentKey)).slice(0, 8);
  const completed = leadgenTasks.filter((t) => t.status === "completed").length;

  return (
    <PageBodyWide>
      <PageHeader
        eyebrow="Business intelligence"
        title="Lead generation"
        subtitle="The agent researches, reads public sites, and asks the CRM before every save."
        actions={
          <a href="/api/export/leads" className="btn-ghost">
            Export CRM as CSV
          </a>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Stat label="Search provider" value={env.search.configured ? "Connected" : "Not configured"} hint={env.search.configured ? "Tavily" : "SEARCH_API_KEY missing"} />
        <Stat label="AI provider" value={aiConfigured() ? "Connected" : "Not configured"} hint={aiConfigured() ? env.ai.model : "AI_API_KEY missing"} />
        <Stat label="Completed runs" value={completed} hint={`${leadgenTasks.length} recent runs`} />
      </div>

      <LeadgenLaunch aiConfigured={aiConfigured()} />

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <section>
          <SectionTitle>How duplicate prevention works</SectionTitle>
          <Card>
            <ol className="list-decimal space-y-2 ps-5 text-[13px] leading-6">
              <li>The website domain is normalised (protocol, www and paths stripped).</li>
              <li>The phone number is reduced to its last digits and compared across formats.</li>
              <li>The company name is normalised (Arabic variants, legal suffixes, punctuation).</li>
              <li>A 97% domain match or 93% phone match counts as a duplicate and is refused.</li>
              <li>A name similarity between 60% and 85% is reported as ambiguous and needs a human.</li>
              <li>Every lead stores its source URL so a claim can be checked later.</li>
            </ol>
          </Card>
        </section>

        <section>
          <SectionTitle>Recent runs</SectionTitle>
          {leadgenTasks.length === 0 ? (
            <EmptyState title="No runs yet" description="Launch the first sweep above." />
          ) : (
            <div className="space-y-2">
              {leadgenTasks.map((task) => (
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
      </div>
    </PageBodyWide>
  );
}

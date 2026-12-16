import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { companies, leads } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { PageBodyWide } from "@/components/page-body";
import { PageHeader, Badge, EmptyState, Notice } from "@/components/ui";
import { PIPELINE_STAGES, LEAD_STATUS_LABEL, formatDate, timeAgo } from "@/lib/utils";

export default async function PipelinePage() {
  const user = await requireUser();

  const rows = await db
    .select({
      id: leads.id,
      status: leads.status,
      score: leads.score,
      doNotContact: leads.doNotContact,
      nextFollowUpAt: leads.nextFollowUpAt,
      lastContactedAt: leads.lastContactedAt,
      name: companies.name,
      city: companies.city,
    })
    .from(leads)
    .innerJoin(companies, eq(companies.id, leads.companyId))
    .where(eq(leads.orgId, user.orgId))
    .orderBy(desc(leads.score))
    .limit(500);

  const demo = rows.length > 0 && rows.some((r) => r.status === "do_not_contact");
  const byStage = PIPELINE_STAGES.map((stage) => ({
    stage,
    items: rows.filter((r) => r.status === stage),
  }));
  const won = rows.filter((r) => r.status === "won").length;
  const lost = rows.filter((r) => r.status === "lost").length;

  return (
    <PageBodyWide>
      <PageHeader
        eyebrow="Business"
        title="Sales pipeline"
        subtitle="A lead only moves here through real status changes — every column is a stored CRM state."
        actions={
          <Link href="/crm" className="btn-ghost">
            Back to CRM
          </Link>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3 text-[12px] text-muted dark:text-night-muted">
        <span>{rows.length} leads</span>
        <span className="text-emerald-700 dark:text-emerald-300">{won} won</span>
        <span className="text-red-600 dark:text-red-300">{lost} lost</span>
        {demo && <span>Includes demo records</span>}
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title="Pipeline is empty"
          description="Run the lead generation agent or add a lead manually to start the pipeline."
          action={
            <Link href="/leadgen" className="btn-primary">
              Generate leads
            </Link>
          }
        />
      ) : (
        <div className="-mx-1 flex gap-3 overflow-x-auto pb-4">
          {byStage.map(({ stage, items }) => (
            <div key={stage} className="w-[240px] shrink-0">
              <div className="mb-2 flex items-center justify-between px-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
                  {LEAD_STATUS_LABEL[stage]}
                </p>
                <span className="text-[11px] text-muted dark:text-night-muted">{items.length}</span>
              </div>
              <div className="space-y-2">
                {items.map((item) => (
                  <Link key={item.id} href={`/crm/leads/${item.id}`} className="block">
                    <div className="card px-3 py-2.5 transition hover:border-chwix">
                      <p className="truncate text-[13px] font-medium">{item.name}</p>
                      <p className="text-[11px] text-muted dark:text-night-muted">
                        {item.city || "—"} · score {item.score}
                      </p>
                      {item.nextFollowUpAt && (
                        <p className="mt-1 text-[10px] text-chwix-deep dark:text-chwix">
                          follow-up {formatDate(item.nextFollowUpAt)}
                        </p>
                      )}
                      {!item.nextFollowUpAt && item.lastContactedAt && (
                        <p className="mt-1 text-[10px] text-muted dark:text-night-muted">
                          contacted {timeAgo(item.lastContactedAt)}
                        </p>
                      )}
                    </div>
                  </Link>
                ))}
                {items.length === 0 && (
                  <div className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-[11px] text-muted dark:border-night-line dark:text-night-muted">
                    Empty
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {rows.some((r) => r.status === "do_not_contact") && (
        <div className="mt-4">
          <Notice tone="warn" title="Do not contact list">
            {rows.filter((r) => r.status === "do_not_contact").map((r) => r.name).join(", ")} — these
            companies are blocked from outreach.
          </Notice>
        </div>
      )}
    </PageBodyWide>
  );
}

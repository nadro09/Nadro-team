import Link from "next/link";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { companies, leads } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { PageBodyWide } from "@/components/page-body";
import { PageHeader, StatusPill, Stat, EmptyState, Notice, Badge } from "@/components/ui";
import { AddLeadForm } from "@/components/add-lead-form";
import { LEAD_STATUSES, LEAD_STATUS_LABEL, formatDate, timeAgo } from "@/lib/utils";

export default async function CrmPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const user = await requireUser();
  const { q = "", status = "" } = await searchParams;

  const conditions = [eq(leads.orgId, user.orgId)];
  if (status) conditions.push(eq(leads.status, status));
  if (q) {
    conditions.push(
      or(ilike(companies.name, `%${q}%`), ilike(companies.city, `%${q}%`), ilike(companies.website, `%${q}%`))!,
    );
  }

  const rows = await db
    .select({
      id: leads.id,
      status: leads.status,
      score: leads.score,
      source: leads.source,
      doNotContact: leads.doNotContact,
      lastContactedAt: leads.lastContactedAt,
      nextFollowUpAt: leads.nextFollowUpAt,
      createdAt: leads.createdAt,
      name: companies.name,
      city: companies.city,
      country: companies.country,
      website: companies.website,
      phone: companies.phone,
    })
    .from(leads)
    .innerJoin(companies, eq(companies.id, leads.companyId))
    .where(and(...conditions))
    .orderBy(desc(leads.score), desc(leads.createdAt))
    .limit(300);

  const all = await db.select({ status: leads.status, source: leads.source }).from(leads).where(eq(leads.orgId, user.orgId));
  const counts = {
    total: all.length,
    contacted: all.filter((l) => ["contacted", "follow_up_due", "replied", "interested", "meeting_booked", "proposal_sent", "negotiation", "won"].includes(l.status)).length,
    replied: all.filter((l) => ["replied", "interested", "meeting_booked", "proposal_sent", "negotiation", "won"].includes(l.status)).length,
    won: all.filter((l) => l.status === "won").length,
    demo: all.filter((l) => l.source === "demo_seed").length,
  };

  return (
    <PageBodyWide>
      <PageHeader
        eyebrow="Business"
        title="CRM"
        subtitle="Every company the agency has ever seen — checked for duplicates before anything is added."
        actions={
          <>
            <Link href="/crm/pipeline" className="btn-ghost">
              Pipeline
            </Link>
            <Link href="/leadgen" className="btn-primary">
              Find new leads
            </Link>
          </>
        }
      />

      {counts.demo > 0 && (
        <div className="mb-5">
          <Notice tone="warn" title={`${counts.demo} demo records`}>
            These rows come from the seed script (<code>source = demo_seed</code>) so the workspace is
            not empty. Remove them from Admin → Demo data before you rely on the numbers.
          </Notice>
        </div>
      )}

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Total leads" value={counts.total} />
        <Stat label="Contacted" value={counts.contacted} />
        <Stat label="Replied" value={counts.replied} />
        <Stat label="Won" value={counts.won} />
      </div>

      <details className="card mb-6 px-5 py-4">
        <summary className="cursor-pointer text-sm font-medium">Add a lead manually</summary>
        <div className="mt-4">
          <AddLeadForm />
        </div>
      </details>

      <form method="get" className="mb-3 flex flex-wrap items-center gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search name, city or website…"
          className="input h-9 max-w-xs"
        />
        {status && <input type="hidden" name="status" value={status} />}
        <button className="btn-ghost h-9">Search</button>
        <div className="ms-auto flex flex-wrap gap-1">
          <Link
            href="/crm"
            className={`chip border ${!status ? "border-ink bg-ink text-white dark:border-chwix dark:bg-chwix dark:text-ink" : "border-line text-muted dark:border-night-line dark:text-night-muted"}`}
          >
            All
          </Link>
          {LEAD_STATUSES.map((s) => (
            <Link
              key={s}
              href={`/crm?status=${s}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
              className={`chip border ${status === s ? "border-ink bg-ink text-white dark:border-chwix dark:bg-chwix dark:text-ink" : "border-line text-muted dark:border-night-line dark:text-night-muted"}`}
            >
              {LEAD_STATUS_LABEL[s]}
            </Link>
          ))}
        </div>
      </form>

      {rows.length === 0 ? (
        <EmptyState
          title="No leads match"
          description="Add one manually or run the Lead Generation agent to research a market."
          action={
            <Link href="/leadgen" className="btn-primary">
              Open lead generation
            </Link>
          }
        />
      ) : (
        <div className="table-wrap">
          <table className="table-base">
            <thead>
              <tr>
                <th>Company</th>
                <th>Location</th>
                <th>Status</th>
                <th>Score</th>
                <th>Last contact</th>
                <th>Next follow-up</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                  <td>
                    <Link href={`/crm/leads/${row.id}`} className="font-medium hover:underline">
                      {row.name}
                    </Link>
                    <div className="text-[11px] text-muted dark:text-night-muted">
                      {row.website || row.phone || "no contact info"}
                    </div>
                  </td>
                  <td className="text-[12px]">
                    {[row.city, row.country].filter(Boolean).join(", ") || "—"}
                  </td>
                  <td>
                    <StatusPill status={row.status} />
                  </td>
                  <td>
                    <span className="font-mono text-[12px]">{row.score}</span>
                  </td>
                  <td className="whitespace-nowrap text-[12px]">
                    {row.lastContactedAt ? timeAgo(row.lastContactedAt) : "never"}
                  </td>
                  <td className="whitespace-nowrap text-[12px]">
                    {row.nextFollowUpAt ? formatDate(row.nextFollowUpAt) : "—"}
                  </td>
                  <td>
                    <Badge>{row.source === "demo_seed" ? "demo" : row.source}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageBodyWide>
  );
}

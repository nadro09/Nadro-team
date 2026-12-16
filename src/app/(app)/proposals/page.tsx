import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { FileText, Plus } from "lucide-react";
import { db } from "@/lib/db";
import { companies, leads, proposals } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { aiConfigured } from "@/lib/ai";
import { PageBody } from "@/components/page-body";
import { Card, EmptyState, Notice, PageHeader, Stat, StatusPill } from "@/components/ui";
import { timeAgo, titleCase } from "@/lib/utils";
import { createProposal } from "./actions";

export const metadata = { title: "Proposals · CHWIX AI" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ProposalsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const errorMessage = one(params.error);

  const [rows, leadRows] = await Promise.all([
    db
      .select()
      .from(proposals)
      .where(eq(proposals.orgId, user.orgId))
      .orderBy(desc(proposals.updatedAt))
      .limit(100),
    db
      .select({ id: leads.id, companyName: companies.name, status: leads.status })
      .from(leads)
      .innerJoin(companies, eq(companies.id, leads.companyId))
      .where(eq(leads.orgId, user.orgId))
      .orderBy(desc(leads.updatedAt))
      .limit(100),
  ]);

  const counts = {
    total: rows.length,
    draft: rows.filter((r) => r.status === "draft").length,
    sent: rows.filter((r) => r.status === "sent").length,
    won: rows.filter((r) => r.status === "won").length,
  };

  return (
    <PageBody>
      <PageHeader
        eyebrow="Proposals"
        title="Proposals"
        subtitle="Write, track and print client proposals. Pricing is always written by a human — never generated."
      />

      {errorMessage ? (
        <div className="mb-4">
          <Notice tone="error" title="Something went wrong">
            {errorMessage}
          </Notice>
        </div>
      ) : null}

      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Total" value={counts.total} />
        <Stat label="Draft" value={counts.draft} />
        <Stat label="Sent" value={counts.sent} />
        <Stat label="Won" value={counts.won} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div>
          {rows.length === 0 ? (
            <EmptyState
              icon={<FileText size={28} />}
              title="No proposals yet"
              description="Create your first proposal with the form on the right."
            />
          ) : (
            <div className="space-y-3">
              {rows.map((row) => (
                <Link
                  key={row.id}
                  href={`/proposals/${row.id}`}
                  className="card-pad block transition-colors hover:border-chwix/60"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-display text-base">{row.title}</p>
                    <StatusPill status={row.status} />
                  </div>
                  <p className="mt-1 text-sm text-muted dark:text-night-muted">
                    {row.clientName || "No client set"} · updated {timeAgo(row.updatedAt)}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <Card as="section">
            <h2 className="mb-4 font-display text-lg">New proposal</h2>
            <form action={createProposal} className="space-y-3">
              <div>
                <label className="label" htmlFor="p-title">
                  Title
                </label>
                <input
                  id="p-title"
                  name="title"
                  required
                  maxLength={200}
                  className="input"
                  placeholder="Q3 social media retainer"
                />
              </div>
              <div>
                <label className="label" htmlFor="p-client">
                  Client name
                </label>
                <input
                  id="p-client"
                  name="clientName"
                  maxLength={200}
                  className="input"
                  placeholder="Acme Trading Co."
                />
              </div>
              <div>
                <label className="label" htmlFor="p-lead">
                  Link to lead (optional)
                </label>
                <select id="p-lead" name="leadId" className="input" defaultValue="none">
                  <option value="none">No lead</option>
                  {leadRows.map((lead) => (
                    <option key={lead.id} value={lead.id}>
                      {lead.companyName} — {titleCase(lead.status)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-3">
                <div>
                  <label className="label" htmlFor="p-scope">
                    Scope
                  </label>
                  <textarea id="p-scope" name="scope" rows={3} className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="p-deliverables">
                    Deliverables
                  </label>
                  <textarea id="p-deliverables" name="deliverables" rows={3} className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="p-pricing">
                    Pricing
                  </label>
                  <textarea id="p-pricing" name="pricing" rows={2} className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="p-timeline">
                    Timeline
                  </label>
                  <textarea id="p-timeline" name="timeline" rows={2} className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="p-kpis">
                    KPIs
                  </label>
                  <textarea id="p-kpis" name="kpis" rows={2} className="input" />
                </div>
              </div>
              {!aiConfigured() ? null : (
                <p className="text-xs text-muted dark:text-night-muted">
                  You can draft the scope with AI on the proposal detail page.
                </p>
              )}
              <button type="submit" className="btn-primary w-full">
                <Plus size={15} /> Create proposal
              </button>
            </form>
          </Card>

          {!aiConfigured() ? (
            <Notice tone="info" title="AI drafting is not available">
              No AI provider is connected. You can still write every section manually, or{" "}
              <Link href="/models" className="underline">
                configure a model in Model settings
              </Link>{" "}
              to draft scope sections from your knowledge base.
            </Notice>
          ) : null}
        </div>
      </div>
    </PageBody>
  );
}

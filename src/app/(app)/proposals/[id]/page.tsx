import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { ArrowLeft, Sparkles } from "lucide-react";
import { db } from "@/lib/db";
import { companies, leads, proposals } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { aiConfigured } from "@/lib/ai";
import { PageBody } from "@/components/page-body";
import { Card, Notice, PageHeader, StatusPill } from "@/components/ui";
import { formatDate, titleCase } from "@/lib/utils";
import { draftScopeWithAi, setProposalStatus, updateProposal } from "../actions";
import { PrintButton } from "./print-button";

const PROPOSAL_STATUSES = ["draft", "sent", "won", "lost"] as const;

export const metadata = { title: "Proposal · CHWIX AI" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ProposalDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;

  const [proposal] = await db
    .select()
    .from(proposals)
    .where(and(eq(proposals.id, id), eq(proposals.orgId, user.orgId)))
    .limit(1);
  if (!proposal) notFound();

  const leadRows = await db
    .select({ id: leads.id, companyName: companies.name, status: leads.status })
    .from(leads)
    .innerJoin(companies, eq(companies.id, leads.companyId))
    .where(eq(leads.orgId, user.orgId))
    .orderBy(desc(leads.updatedAt))
    .limit(100);

  const saved = one(sp.saved) === "1";
  const error = one(sp.error);
  const aiMessage = one(sp.ai);

  const sections: Array<{ name: string; label: string; value: string; rows: number }> = [
    { name: "scope", label: "Scope", value: proposal.scope, rows: 8 },
    { name: "deliverables", label: "Deliverables", value: proposal.deliverables, rows: 6 },
    { name: "pricing", label: "Pricing (written by you — AI never fills this)", value: proposal.pricing, rows: 4 },
    { name: "timeline", label: "Timeline", value: proposal.timeline, rows: 4 },
    { name: "kpis", label: "KPIs", value: proposal.kpis, rows: 4 },
  ];

  return (
    <PageBody>
      <div className="print:hidden">
        <Link
          href="/proposals"
          className="mb-4 inline-flex items-center gap-1 text-xs text-muted hover:text-ink dark:text-night-muted dark:hover:text-night-ink"
        >
          <ArrowLeft size={13} /> All proposals
        </Link>
        <PageHeader
          eyebrow={`Proposal · created ${formatDate(proposal.createdAt)}`}
          title={proposal.title}
          subtitle={proposal.clientName || "No client set"}
          actions={
            <>
              <StatusPill status={proposal.status} />
              <PrintButton />
            </>
          }
        />

        {saved ? (
          <div className="mb-4">
            <Notice tone="success" title="Saved">
              Proposal updated.
            </Notice>
          </div>
        ) : null}
        {error ? (
          <div className="mb-4">
            <Notice tone="error" title="Something went wrong">
              {error}
            </Notice>
          </div>
        ) : null}
        {aiMessage === "generated" ? (
          <div className="mb-4">
            <Notice tone="success" title="Scope drafted with AI">
              The scope section was drafted from your knowledge base. Review it before sending.
              Pricing was left untouched.
            </Notice>
          </div>
        ) : null}
        {aiMessage && aiMessage !== "generated" ? (
          <div className="mb-4">
            <Notice tone="warn" title="AI drafting unavailable">
              {aiMessage}
            </Notice>
          </div>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <Card as="section" className="print:hidden">
            <form action={updateProposal} className="space-y-4">
              <input type="hidden" name="id" value={proposal.id} />
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="d-title">
                    Title
                  </label>
                  <input
                    id="d-title"
                    name="title"
                    required
                    maxLength={200}
                    defaultValue={proposal.title}
                    className="input"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="d-client">
                    Client name
                  </label>
                  <input
                    id="d-client"
                    name="clientName"
                    maxLength={200}
                    defaultValue={proposal.clientName}
                    className="input"
                  />
                </div>
              </div>
              <div>
                <label className="label" htmlFor="d-lead">
                  Linked lead
                </label>
                <select
                  id="d-lead"
                  name="leadId"
                  className="input"
                  defaultValue={proposal.leadId ?? "none"}
                >
                  <option value="none">No lead</option>
                  {leadRows.map((lead) => (
                    <option key={lead.id} value={lead.id}>
                      {lead.companyName} — {titleCase(lead.status)}
                    </option>
                  ))}
                </select>
              </div>
              {sections.map((section) => (
                <div key={section.name}>
                  <label className="label" htmlFor={`d-${section.name}`}>
                    {section.label}
                  </label>
                  <textarea
                    id={`d-${section.name}`}
                    name={section.name}
                    rows={section.rows}
                    defaultValue={section.value}
                    className="input"
                  />
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-2">
                <button type="submit" className="btn-primary">
                  Save changes
                </button>
              </div>
            </form>
          </Card>

          <div className="space-y-4 print:hidden">
            <Card as="section">
              <h2 className="mb-3 font-display text-base">Status</h2>
              <form action={setProposalStatus} className="flex flex-wrap gap-2">
                <input type="hidden" name="id" value={proposal.id} />
                {PROPOSAL_STATUSES.map((status) => (
                  <button
                    key={status}
                    type="submit"
                    name="status"
                    value={status}
                    className={
                      status === proposal.status
                        ? "btn-primary"
                        : status === "lost"
                          ? "btn-danger"
                          : "btn-ghost"
                    }
                  >
                    {titleCase(status)}
                  </button>
                ))}
              </form>
            </Card>

            <Card as="section">
              <h2 className="mb-3 font-display text-base">Draft with AI</h2>
              <p className="mb-3 text-xs text-muted dark:text-night-muted">
                Fills only the scope section, using knowledge base content. Pricing, timeline and
                KPIs are never generated.
              </p>
              {!aiConfigured() ? (
                <Notice tone="warn" title="No AI provider connected">
                  Nothing will be generated.{" "}
                  <Link href="/models" className="underline">
                    Connect a model in Model settings
                  </Link>{" "}
                  first — this button only works once a provider is configured.
                </Notice>
              ) : (
                <form action={draftScopeWithAi}>
                  <input type="hidden" name="id" value={proposal.id} />
                  <button type="submit" className="btn-accent">
                    <Sparkles size={15} /> Draft scope with AI
                  </button>
                </form>
              )}
            </Card>
          </div>
        </div>
      </div>

      {/* Print-friendly view */}
      <article className="hidden print:block">
        <h1 className="text-2xl font-bold">{proposal.title}</h1>
        <p className="mt-1 text-sm">Prepared for {proposal.clientName || "—"}</p>
        <p className="text-xs">Status: {titleCase(proposal.status)} · {formatDate(proposal.updatedAt)}</p>
        <div className="mt-6 space-y-4">
          {sections.map((section) => (
            <section key={section.name}>
              <h2 className="text-sm font-semibold uppercase tracking-wide">{section.name}</h2>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-6">
                {section.value || "—"}
              </p>
            </section>
          ))}
        </div>
      </article>
    </PageBody>
  );
}
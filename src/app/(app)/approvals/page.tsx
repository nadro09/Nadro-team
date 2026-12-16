import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/lib/db";
import { approvalRequests, companies, leads, users } from "@/lib/db/schema";
import { canManage, requireUser } from "@/lib/auth";
import { PageBody } from "@/components/page-body";
import { PageHeader, StatusPill, EmptyState, Notice, Card } from "@/components/ui";
import { ApprovalActions } from "@/components/approval-actions";
import { formatDateTime, timeAgo, titleCase } from "@/lib/utils";

export default async function ApprovalsPage() {
  const user = await requireUser();
  const canDecide = canManage(user);

  const rows = await db
    .select({
      approval: approvalRequests,
      companyName: companies.name,
      leadId: leads.id,
      requester: users.name,
    })
    .from(approvalRequests)
    .leftJoin(leads, eq(leads.id, approvalRequests.leadId))
    .leftJoin(companies, eq(companies.id, leads.companyId))
    .leftJoin(users, eq(users.id, approvalRequests.requestedBy))
    .where(eq(approvalRequests.orgId, user.orgId))
    .orderBy(desc(approvalRequests.createdAt))
    .limit(100);

  const pending = rows.filter((r) => r.approval.status === "pending");
  const decided = rows.filter((r) => r.approval.status !== "pending");

  return (
    <PageBody>
      <PageHeader
        eyebrow="Human in the loop"
        title="Approval center"
        subtitle="Anything that leaves the platform — a message, an export, an external action — waits here for a person."
      />

      {!canDecide && (
        <div className="mb-4">
          <Notice tone="info">
            Your role ({user.role}) can view requests but only owners and admins can decide them.
          </Notice>
        </div>
      )}

      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
          Waiting ({pending.length})
        </h2>
        {pending.length === 0 ? (
          <EmptyState
            title="Nothing waiting for approval"
            description="When an agent wants to send a message it creates a request here first."
          />
        ) : (
          <div className="space-y-3">
            {pending.map(({ approval, companyName, leadId, requester }) => {
              const payload = (approval.payload ?? {}) as {
                channel?: string;
                content?: string;
                subject?: string;
                connected?: boolean;
              };
              return (
                <Card key={approval.id}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <StatusPill status={approval.status} />
                        <span className="chip bg-black/5 dark:bg-white/10">{titleCase(approval.type)}</span>
                        {companyName && leadId && (
                          <Link
                            href={`/crm/leads/${leadId}`}
                            className="text-[11px] text-muted underline underline-offset-2 dark:text-night-muted"
                          >
                            {companyName}
                          </Link>
                        )}
                      </div>
                      <p className="text-[14px] font-medium">{approval.title}</p>
                      <p className="mt-0.5 max-w-2xl text-[12px] text-muted dark:text-night-muted">
                        {approval.description}
                      </p>
                      {payload.content && (
                        <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-xl bg-black/[0.04] p-3 text-[12px] leading-6 dark:bg-white/5">
                          {payload.subject ? `Subject: ${payload.subject}\n\n` : ""}
                          {payload.content}
                        </pre>
                      )}
                      <p className="mt-2 text-[10px] text-muted dark:text-night-muted">
                        requested by {requester ?? "system"} · {timeAgo(approval.createdAt)}
                      </p>
                    </div>
                    <ApprovalActions id={approval.id} disabled={!canDecide} />
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
          Decided ({decided.length})
        </h2>
        {decided.length === 0 ? (
          <p className="text-sm text-muted dark:text-night-muted">No decisions recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Request</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Decided</th>
                </tr>
              </thead>
              <tbody>
                {decided.map(({ approval }) => (
                  <tr key={approval.id}>
                    <td>{approval.title}</td>
                    <td className="text-[12px]">{titleCase(approval.type)}</td>
                    <td>
                      <StatusPill status={approval.status} />
                    </td>
                    <td className="whitespace-nowrap text-[12px]">
                      {approval.decidedAt ? formatDateTime(approval.decidedAt) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </PageBody>
  );
}

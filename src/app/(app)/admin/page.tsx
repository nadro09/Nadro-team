import { and, count, desc, eq, sql } from "drizzle-orm";
import { Activity, Trash2, UserPlus } from "lucide-react";
import { db } from "@/lib/db";
import { activityLogs, integrations, leads, modelUsage, users } from "@/lib/db/schema";
import { requireRole } from "@/lib/auth";
import { taskStats } from "@/lib/agent";
import { PageBody } from "@/components/page-body";
import { Card, EmptyState, Notice, PageHeader, SectionTitle, Stat } from "@/components/ui";
import { formatDate, formatDateTime, money, timeAgo, titleCase } from "@/lib/utils";
import { changeUserRole, deleteUser, inviteUser, purgeDemoData } from "./actions";

export const metadata = { title: "Admin · CHWIX AI" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const ACTIVE_TASK_STATUSES = ["queued", "running", "paused", "awaiting_approval"];

export default async function AdminPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireRole(["owner", "admin"]);
  const sp = await searchParams;
  const param = (v: string | string[] | undefined) =>
    typeof v === "string" && v.length > 0 ? v : undefined;
  const invited = param(sp.invited);
  const tempPassword = param(sp.temp);
  const purged = param(sp.purged);
  const error = param(sp.error);

  const [
    leadStatusRows,
    taskStatusCounts,
    costRows,
    integrationRows,
    userRows,
    activityRows,
    demoRows,
  ] = await Promise.all([
    db
      .select({ status: leads.status, n: sql<number>`count(*)::int` })
      .from(leads)
      .where(eq(leads.orgId, user.orgId))
      .groupBy(leads.status),
    taskStats(user.orgId),
    db
      .select({
        total: sql<number>`coalesce(sum(${modelUsage.costUsd}), 0)::float`,
        tokens: sql<number>`coalesce(sum(${modelUsage.tokensIn} + ${modelUsage.tokensOut}), 0)::bigint`,
      })
      .from(modelUsage)
      .where(eq(modelUsage.orgId, user.orgId)),
    db
      .select({ status: integrations.status, n: sql<number>`count(*)::int` })
      .from(integrations)
      .where(eq(integrations.orgId, user.orgId))
      .groupBy(integrations.status),
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.orgId, user.orgId))
      .orderBy(users.createdAt),
    db
      .select({
        id: activityLogs.id,
        action: activityLogs.action,
        entity: activityLogs.entity,
        entityId: activityLogs.entityId,
        createdAt: activityLogs.createdAt,
        userName: users.name,
      })
      .from(activityLogs)
      .leftJoin(users, eq(users.id, activityLogs.userId))
      .where(eq(activityLogs.orgId, user.orgId))
      .orderBy(desc(activityLogs.createdAt))
      .limit(50),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(leads)
      .where(and(eq(leads.orgId, user.orgId), eq(leads.source, "demo_seed"))),
  ]);

  const leadCount = (status: string) =>
    Number(leadStatusRows.find((r) => r.status === status)?.n ?? 0);
  const totalLeads = leadStatusRows.reduce((sum, r) => sum + Number(r.n), 0);
  const won = leadCount("won");
  const conversion =
    totalLeads > 0 ? `${((won / totalLeads) * 100).toFixed(1)}%` : "—";

  const activeTasks = ACTIVE_TASK_STATUSES.reduce(
    (sum, status) => sum + Number(taskStatusCounts[status] ?? 0),
    0,
  );
  const completedTasks = Number(taskStatusCounts.completed ?? 0);

  const aiCost = Number(costRows[0]?.total ?? 0);
  const aiTokens = Number(costRows[0]?.tokens ?? 0);

  const totalIntegrations = integrationRows.reduce((sum, r) => sum + Number(r.n), 0);
  const connectedIntegrations = Number(
    integrationRows.find((r) => r.status === "connected")?.n ?? 0,
  );

  const demoLeads = Number(demoRows[0]?.n ?? 0);

  return (
    <PageBody>
      <PageHeader
        eyebrow="Workspace"
        title="Admin"
        subtitle="A live picture of the pipeline, the team and the platform cost — every number below is read from the database, nothing is estimated."
      />

      {error ? (
        <div className="mb-4">
          <Notice tone="error" title="Action failed">
            {error}
          </Notice>
        </div>
      ) : null}
      {invited && tempPassword ? (
        <div className="mb-4">
          <Notice tone="success" title={`${invited} was invited`}>
            Share this temporary password once — only its hash is stored, so it cannot be shown
            again: <code className="kbd">{tempPassword}</code>
          </Notice>
        </div>
      ) : null}
      {purged !== undefined ? (
        <div className="mb-4">
          <Notice tone="success" title="Demo data removed">
            {purged} demo compan{purged === "1" ? "y was" : "ies were"} deleted, along with their
            leads, interactions and follow-ups.
          </Notice>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Leads"
          value={totalLeads}
          hint={`${leadCount("contacted")} contacted · ${leadCount("replied")} replied`}
        />
        <Stat
          label="Meetings booked"
          value={leadCount("meeting_booked")}
          hint={`${leadCount("interested")} interested · ${leadCount("negotiation")} in negotiation`}
        />
        <Stat
          label="Proposals sent"
          value={leadCount("proposal_sent")}
          hint={`${leadCount("lost")} lost`}
        />
        <Stat label="Won" value={won} hint={`Conversion rate ${conversion}`} />
        <Stat
          label="Tasks"
          value={activeTasks}
          hint={`${completedTasks} completed`}
        />
        <Stat
          label="AI cost"
          value={money(aiCost)}
          hint={`${aiTokens.toLocaleString()} tokens billed`}
        />
        <Stat
          label="Integrations"
          value={`${connectedIntegrations} / ${totalIntegrations}`}
          hint="connected"
        />
        <Stat
          label="Team"
          value={userRows.length}
          hint={`${userRows.filter((u) => u.role === "owner").length} owner(s)`}
        />
      </div>

      <div className="mt-8">
        <SectionTitle>Team</SectionTitle>
        <Card className="space-y-5">
          <form action={inviteUser} className="grid gap-3 md:grid-cols-[1fr_1.4fr_0.8fr_auto]">
            <div>
              <label className="label" htmlFor="invite-name">
                Name
              </label>
              <input
                id="invite-name"
                name="name"
                required
                maxLength={120}
                className="input"
                placeholder="Full name"
              />
            </div>
            <div>
              <label className="label" htmlFor="invite-email">
                Email
              </label>
              <input
                id="invite-email"
                name="email"
                type="email"
                required
                className="input"
                placeholder="teammate@agency.com"
              />
            </div>
            <div>
              <label className="label" htmlFor="invite-role">
                Role
              </label>
              <select id="invite-role" name="role" defaultValue="member" className="input">
                <option value="member">Member</option>
                <option value="admin">Admin</option>
                <option value="owner">Owner</option>
              </select>
            </div>
            <div className="flex items-end">
              <button type="submit" className="btn-primary w-full md:w-auto">
                <UserPlus className="h-4 w-4" /> Invite
              </button>
            </div>
          </form>

          {userRows.length === 0 ? (
            <EmptyState title="No users" />
          ) : (
            <div className="table-wrap">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Created</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {userRows.map((u) => (
                    <tr key={u.id}>
                      <td className="whitespace-nowrap font-medium">
                        {u.name}
                        {u.id === user.id ? (
                          <span className="chip ms-2 bg-chwix-soft text-ink dark:bg-chwix/20 dark:text-chwix">
                            you
                          </span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap text-muted dark:text-night-muted">
                        {u.email}
                      </td>
                      <td>
                        {u.id === user.id ? (
                          <span className="text-sm">{titleCase(u.role)}</span>
                        ) : (
                          <form
                            action={changeUserRole}
                            className="flex items-center gap-1.5"
                          >
                            <input type="hidden" name="userId" value={u.id} />
                            <select
                              name="role"
                              defaultValue={u.role}
                              className="input h-8 w-24 px-2 py-0 text-xs"
                              aria-label={`Role for ${u.name}`}
                            >
                              <option value="member">Member</option>
                              <option value="admin">Admin</option>
                              <option value="owner">Owner</option>
                            </select>
                            <button type="submit" className="btn-ghost px-2 py-1 text-xs">
                              Save
                            </button>
                          </form>
                        )}
                      </td>
                      <td className="whitespace-nowrap text-muted dark:text-night-muted">
                        {formatDate(u.createdAt)}
                      </td>
                      <td>
                        {u.id === user.id ? null : (
                          <form action={deleteUser}>
                            <input type="hidden" name="userId" value={u.id} />
                            <button
                              type="submit"
                              className="btn-danger px-2 py-1 text-xs"
                              title={`Delete ${u.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" /> Delete
                            </button>
                          </form>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-muted dark:text-night-muted">
            The workspace must always keep at least one owner, and you cannot delete your own
            account.
          </p>
        </Card>
      </div>

      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionTitle>Activity log</SectionTitle>
          {activityRows.length === 0 ? (
            <EmptyState
              icon={<Activity className="h-7 w-7" />}
              title="Nothing logged yet"
              description="Invitations, role changes, approvals and agent runs all land here."
            />
          ) : (
            <div className="table-wrap">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>User</th>
                    <th>Action</th>
                    <th>Entity</th>
                  </tr>
                </thead>
                <tbody>
                  {activityRows.map((row) => (
                    <tr key={row.id}>
                      <td className="whitespace-nowrap text-muted dark:text-night-muted" title={formatDateTime(row.createdAt)}>
                        {timeAgo(row.createdAt)}
                      </td>
                      <td className="whitespace-nowrap">{row.userName ?? "System"}</td>
                      <td className="font-mono text-xs">{row.action}</td>
                      <td className="whitespace-nowrap text-muted dark:text-night-muted">
                        {row.entity ? titleCase(row.entity) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <SectionTitle>Demo data</SectionTitle>
          <p className="text-sm text-muted dark:text-night-muted">
            {demoLeads === 0
              ? "No demo leads remain in this workspace — every record here is real."
              : `${demoLeads} lead${demoLeads === 1 ? "" : "s"} came from the demo seed (source “demo_seed”).`}
          </p>
          <p className="mt-2 text-[13px] leading-6 text-muted dark:text-night-muted">
            Deleting the demo companies removes their leads, interactions and follow-ups through
            cascading deletes. Companies you researched or imported yourself are untouched.
          </p>
          <form action={purgeDemoData} className="mt-4">
            <button
              type="submit"
              className="btn-danger"
              disabled={demoLeads === 0}
              title="Remove all seeded demo CRM records"
            >
              <Trash2 className="h-4 w-4" />
              {demoLeads === 0 ? "Nothing to delete" : "Delete demo data"}
            </button>
          </form>
        </Card>
      </div>
    </PageBody>
  );
}
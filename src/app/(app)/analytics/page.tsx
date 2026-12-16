import Link from "next/link";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { BarChart3, Cpu } from "lucide-react";
import { db } from "@/lib/db";
import {
  agentRuns,
  companies,
  interactions,
  leads,
  modelUsage,
  proposals,
  tasks,
} from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { PageBodyWide } from "@/components/page-body";
import {
  Badge,
  Card,
  EmptyState,
  PageHeader,
  SectionTitle,
  Stat,
  StatusPill,
} from "@/components/ui";
import {
  LEAD_STATUS_LABEL,
  PIPELINE_STAGES,
  formatDateTime,
  money,
  titleCase,
} from "@/lib/utils";

const SENT_PROPOSAL_STATUSES = ["sent", "won", "lost"];

function BarRow({
  label,
  value,
  max,
}: {
  label: string;
  value: number;
  max: number;
}) {
  const pct = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  return (
    <div className="flex items-center gap-3">
      <span className="w-40 shrink-0 truncate text-xs text-muted dark:text-night-muted">
        {label}
      </span>
      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
        <div
          className="h-full rounded-full bg-chwix"
          style={{ width: `${value > 0 ? pct : 0}%` }}
        />
      </div>
      <span className="w-10 shrink-0 text-end text-xs font-semibold tabular-nums">
        {value}
      </span>
    </div>
  );
}

export default async function AnalyticsPage() {
  const user = await requireUser();
  const orgId = user.orgId;

  const [
    leadAggRows,
    proposalAggRows,
    taskAggRows,
    aiAggRows,
    stageRows,
    channelRows,
    topLeads,
    recentRuns,
  ] = await Promise.all([
    db
      .select({
        total: count(),
        contacted: sql<number>`(count(*) filter (where ${leads.lastContactedAt} is not null))::int`,
        replies: sql<number>`(count(*) filter (where ${leads.lastReplyAt} is not null))::int`,
        meetings: sql<number>`(count(*) filter (where ${leads.status} = 'meeting_booked'))::int`,
        won: sql<number>`(count(*) filter (where ${leads.status} = 'won'))::int`,
      })
      .from(leads)
      .where(eq(leads.orgId, orgId)),
    db
      .select({ sent: count() })
      .from(proposals)
      .where(and(eq(proposals.orgId, orgId), inArray(proposals.status, SENT_PROPOSAL_STATUSES))),
    db
      .select({
        active: sql<number>`(count(*) filter (where ${tasks.status} in ('queued','running','paused','awaiting_approval')))::int`,
        completed: sql<number>`(count(*) filter (where ${tasks.status} = 'completed'))::int`,
      })
      .from(tasks)
      .where(eq(tasks.orgId, orgId)),
    db
      .select({
        costUsd: sql<number>`coalesce(sum(${modelUsage.costUsd}), 0)::float8`,
        tokensIn: sql<number>`coalesce(sum(${modelUsage.tokensIn}), 0)::int`,
        tokensOut: sql<number>`coalesce(sum(${modelUsage.tokensOut}), 0)::int`,
      })
      .from(modelUsage)
      .where(eq(modelUsage.orgId, orgId)),
    db
      .select({ status: leads.status, total: count() })
      .from(leads)
      .where(eq(leads.orgId, orgId))
      .groupBy(leads.status),
    db
      .select({ channel: interactions.channel, total: count() })
      .from(interactions)
      .where(eq(interactions.orgId, orgId))
      .groupBy(interactions.channel),
    db
      .select({
        id: leads.id,
        score: leads.score,
        status: leads.status,
        companyName: companies.name,
      })
      .from(leads)
      .innerJoin(companies, eq(companies.id, leads.companyId))
      .where(eq(leads.orgId, orgId))
      .orderBy(desc(leads.score), desc(leads.createdAt))
      .limit(10),
    db
      .select({
        id: agentRuns.id,
        agentKey: agentRuns.agentKey,
        status: agentRuns.status,
        tokensIn: agentRuns.tokensIn,
        tokensOut: agentRuns.tokensOut,
        costUsd: agentRuns.costUsd,
        startedAt: agentRuns.startedAt,
      })
      .from(agentRuns)
      .where(eq(agentRuns.orgId, orgId))
      .orderBy(desc(agentRuns.startedAt))
      .limit(10),
  ]);

  const leadAgg = leadAggRows[0] ?? { total: 0, contacted: 0, replies: 0, meetings: 0, won: 0 };
  const proposalsSent = proposalAggRows[0]?.sent ?? 0;
  const taskAgg = taskAggRows[0] ?? { active: 0, completed: 0 };
  const aiAgg = aiAggRows[0] ?? { costUsd: 0, tokensIn: 0, tokensOut: 0 };

  const contactedCount = Number(leadAgg.contacted);
  const wonCount = Number(leadAgg.won);
  const conversionRate =
    contactedCount > 0 ? Math.round((wonCount / contactedCount) * 1000) / 10 : 0;

  const stageCounts = new Map(stageRows.map((row) => [row.status, Number(row.total)]));
  const stageData = PIPELINE_STAGES.map((stage) => ({
    label: LEAD_STATUS_LABEL[stage] ?? titleCase(stage),
    value: stageCounts.get(stage) ?? 0,
  }));
  const lostCount = stageCounts.get("lost") ?? 0;
  const dncCount = stageCounts.get("do_not_contact") ?? 0;

  const channelData = channelRows
    .map((row) => ({ label: titleCase(row.channel), value: Number(row.total) }))
    .sort((a, b) => b.value - a.value);

  const maxStage = Math.max(1, ...stageData.map((d) => d.value));
  const maxChannel = Math.max(1, ...channelData.map((d) => d.value));
  const totalTokens = Number(aiAgg.tokensIn) + Number(aiAgg.tokensOut);

  return (
    <PageBodyWide>
      <PageHeader
        eyebrow="Insights"
        title="Analytics"
        subtitle="Real aggregates computed live from your CRM tables. Date range: all time — nothing is estimated or projected."
      />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Total leads" value={Number(leadAgg.total)} hint="All leads ever added" />
        <Stat label="Contacted" value={contactedCount} hint="Leads with an outbound touch" />
        <Stat label="Replies" value={Number(leadAgg.replies)} hint="Leads that replied" />
        <Stat label="Meetings booked" value={Number(leadAgg.meetings)} hint="Stage: meeting booked" />
        <Stat label="Proposals sent" value={Number(proposalsSent)} hint="Excluding drafts" />
        <Stat label="Won" value={wonCount} hint="Stage: won" />
        <Stat
          label="Conversion rate"
          value={`${conversionRate}%`}
          hint="Won ÷ contacted"
        />
        <Stat label="Active tasks" value={Number(taskAgg.active)} hint={`${Number(taskAgg.completed)} completed`} />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-2">
        <Stat
          label="AI cost"
          value={money(Number(aiAgg.costUsd))}
          hint="Sum of model usage cost, all time"
        />
        <Stat
          label="AI tokens"
          value={totalTokens.toLocaleString("en-US")}
          hint={`${Number(aiAgg.tokensIn).toLocaleString("en-US")} in · ${Number(aiAgg.tokensOut).toLocaleString("en-US")} out`}
        />
      </div>

      <p className="mt-4 text-xs text-muted dark:text-night-muted">
        Every number on this page is aggregated live from the CRM tables (leads,
        interactions, proposals, tasks and model usage) for the entire history of this
        organization — the date range is all time.
      </p>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <SectionTitle>Leads per pipeline stage</SectionTitle>
          </div>
          {stageData.every((d) => d.value === 0) ? (
            <p className="text-sm text-muted dark:text-night-muted">
              No leads yet — add leads to see the pipeline distribution.
            </p>
          ) : (
            <div className="space-y-2.5">
              {stageData.map((d) => (
                <BarRow key={d.label} label={d.label} value={d.value} max={maxStage} />
              ))}
              {lostCount > 0 || dncCount > 0 ? (
                <div className="space-y-2.5 border-t border-line pt-2.5 dark:border-night-line">
                  {lostCount > 0 ? (
                    <BarRow label="Lost (closed out)" value={lostCount} max={maxStage} />
                  ) : null}
                  {dncCount > 0 ? (
                    <BarRow label="Do not contact (excluded)" value={dncCount} max={maxStage} />
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
        </Card>

        <Card>
          <div className="mb-4 flex items-center justify-between">
            <SectionTitle>Interactions per channel</SectionTitle>
          </div>
          {channelData.length === 0 ? (
            <p className="text-sm text-muted dark:text-night-muted">
              No interactions logged yet — the inbox and follow-up tools write them.
            </p>
          ) : (
            <div className="space-y-2.5">
              {channelData.map((d) => (
                <BarRow key={d.label} label={d.label} value={d.value} max={maxChannel} />
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="mt-8">
        <SectionTitle>Top leads by score</SectionTitle>
        {topLeads.length === 0 ? (
          <EmptyState
            icon={<BarChart3 className="h-6 w-6" />}
            title="No leads scored yet"
            description="Lead scores appear once leads have been added and enriched."
          />
        ) : (
          <div className="table-wrap">
            <table className="table-base">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Company</th>
                  <th>Score</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {topLeads.map((lead, index) => (
                  <tr key={lead.id}>
                    <td className="tabular-nums text-muted dark:text-night-muted">
                      {index + 1}
                    </td>
                    <td className="font-medium">
                      <Link href={`/leads/${lead.id}`} className="hover:underline">
                        {lead.companyName}
                      </Link>
                    </td>
                    <td className="font-semibold tabular-nums">{lead.score}</td>
                    <td>
                      <StatusPill status={lead.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="mt-8">
        <SectionTitle>Recent agent runs</SectionTitle>
        {recentRuns.length === 0 ? (
          <EmptyState
            icon={<Cpu className="h-6 w-6" />}
            title="No agent runs yet"
            description="Agent runs appear here with their token usage and cost once the agents have executed."
          />
        ) : (
          <div className="table-wrap">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Agent</th>
                  <th>Status</th>
                  <th>Tokens in</th>
                  <th>Tokens out</th>
                  <th>Cost</th>
                  <th>Started</th>
                </tr>
              </thead>
              <tbody>
                {recentRuns.map((run) => (
                  <tr key={run.id}>
                    <td>
                      <Badge>{titleCase(run.agentKey)}</Badge>
                    </td>
                    <td>
                      <StatusPill status={run.status} />
                    </td>
                    <td className="tabular-nums">{run.tokensIn.toLocaleString("en-US")}</td>
                    <td className="tabular-nums">{run.tokensOut.toLocaleString("en-US")}</td>
                    <td className="tabular-nums">{money(run.costUsd)}</td>
                    <td className="whitespace-nowrap">{formatDateTime(run.startedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </PageBodyWide>
  );
}
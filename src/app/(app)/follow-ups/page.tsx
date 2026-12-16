import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { CalendarClock, CheckCheck, Clock3, Send, XCircle } from "lucide-react";
import { db } from "@/lib/db";
import { companies, followUps, leads } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { PageBodyWide } from "@/components/page-body";
import {
  Badge,
  EmptyState,
  Notice,
  PageHeader,
  SectionTitle,
  StatusPill,
} from "@/components/ui";
import { formatDateTime, titleCase } from "@/lib/utils";
import { cancelFollowUp, createFollowUp, markFollowUpSent, snoozeFollowUp } from "./actions";
import { MESSAGE_CHANNELS } from "@/lib/channels";

type Row = {
  id: string;
  leadId: string;
  dueAt: Date;
  channel: string;
  note: string;
  leadStatus: string;
  doNotContact: boolean;
  followUpCount: number;
  companyName: string;
};

function endOfCurrentWeek() {
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  const daysToSunday = (7 - end.getDay()) % 7;
  end.setDate(end.getDate() + daysToSunday);
  return end;
}

function FollowUpsTable({ rows, emptyTitle, emptyDescription }: {
  rows: Row[];
  emptyTitle: string;
  emptyDescription: string;
}) {
  if (rows.length === 0) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
      />
    );
  }
  return (
    <div className="table-wrap">
      <table className="table-base">
        <thead>
          <tr>
            <th>Company</th>
            <th>Lead status</th>
            <th>Channel</th>
            <th>Due</th>
            <th>Note</th>
            <th>Follow-ups</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td className="font-medium">
                <Link href={`/leads/${row.leadId}`} className="hover:underline">
                  {row.companyName}
                </Link>
              </td>
              <td>
                <StatusPill status={row.leadStatus} />
              </td>
              <td>
                <Badge>{titleCase(row.channel)}</Badge>
              </td>
              <td className="whitespace-nowrap">{formatDateTime(row.dueAt)}</td>
              <td className="max-w-[220px]">
                {row.note ? (
                  <span className="line-clamp-2 text-muted dark:text-night-muted">{row.note}</span>
                ) : (
                  <span className="text-muted dark:text-night-muted">—</span>
                )}
              </td>
              <td className="whitespace-nowrap">{row.followUpCount}</td>
              <td>
                {row.doNotContact ? (
                  <span className="chip bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300">
                    Blocked
                  </span>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <form action={markFollowUpSent}>
                      <input type="hidden" name="followUpId" value={row.id} />
                      <button type="submit" className="btn-ghost px-2.5 py-1.5 text-xs">
                        <CheckCheck className="h-3.5 w-3.5" /> Mark sent
                      </button>
                    </form>
                    <form action={snoozeFollowUp}>
                      <input type="hidden" name="followUpId" value={row.id} />
                      <button type="submit" className="btn-quiet px-2.5 py-1.5 text-xs">
                        <Clock3 className="h-3.5 w-3.5" /> Snooze 3d
                      </button>
                    </form>
                    <form action={cancelFollowUp}>
                      <input type="hidden" name="followUpId" value={row.id} />
                      <button type="submit" className="btn-quiet px-2.5 py-1.5 text-xs">
                        <XCircle className="h-3.5 w-3.5" /> Cancel
                      </button>
                    </form>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function FollowUpsPage() {
  const user = await requireUser();

  const rows = await db
    .select({
      id: followUps.id,
      leadId: followUps.leadId,
      dueAt: followUps.dueAt,
      channel: followUps.channel,
      note: followUps.note,
      leadStatus: leads.status,
      doNotContact: leads.doNotContact,
      followUpCount: leads.followUpCount,
      companyName: companies.name,
    })
    .from(followUps)
    .innerJoin(leads, eq(leads.id, followUps.leadId))
    .innerJoin(companies, eq(companies.id, leads.companyId))
    .where(and(eq(followUps.orgId, user.orgId), eq(followUps.status, "pending")))
    .orderBy(asc(followUps.dueAt));

  const now = new Date();
  const weekEnd = endOfCurrentWeek();
  const overdue = rows.filter((row) => row.dueAt < now);
  const dueThisWeek = rows.filter((row) => row.dueAt >= now && row.dueAt <= weekEnd);
  const upcoming = rows.filter((row) => row.dueAt > weekEnd);
  const blocked = rows.filter((row) => row.doNotContact);

  const leadOptions = await db
    .select({
      id: leads.id,
      companyName: companies.name,
      doNotContact: leads.doNotContact,
    })
    .from(leads)
    .innerJoin(companies, eq(companies.id, leads.companyId))
    .where(eq(leads.orgId, user.orgId))
    .orderBy(asc(companies.name))
    .limit(300);

  const contactableLeads = leadOptions.filter((lead) => !lead.doNotContact);

  return (
    <PageBodyWide>
      <PageHeader
        eyebrow="CRM"
        title="Follow-ups"
        subtitle="Every pending follow-up across your pipeline, sorted by due date. Marking one sent writes the real outbound interaction to the lead's history."
      />

      {blocked.length > 0 ? (
        <Notice tone="warn" title={`${blocked.length} follow-up${blocked.length === 1 ? "" : "s"} on do-not-contact leads`}>
          Follow-ups listed as <strong>Blocked</strong> belong to leads flagged as
          do-not-contact. Outreach actions are disabled for these rows; the follow-up stays
          on the books until the flag is removed or the entry is cancelled by an owner from
          the lead page. Nothing is sent automatically.
        </Notice>
      ) : null}

      <div className="mt-6">
        <SectionTitle>Overdue ({overdue.length})</SectionTitle>
        <FollowUpsTable
          rows={overdue}
          emptyTitle="Nothing overdue"
          emptyDescription="No pending follow-up has passed its due date. You are all caught up."
        />
      </div>

      <div className="mt-8">
        <SectionTitle>Due today / this week ({dueThisWeek.length})</SectionTitle>
        <FollowUpsTable
          rows={dueThisWeek}
          emptyTitle="Nothing due this week"
          emptyDescription="No follow-ups are due before the end of this week."
        />
      </div>

      <div className="mt-8">
        <SectionTitle>Upcoming ({upcoming.length})</SectionTitle>
        <FollowUpsTable
          rows={upcoming}
          emptyTitle="No upcoming follow-ups"
          emptyDescription="Schedule one below to keep the pipeline moving."
        />
      </div>

      <div className="mt-8 card-pad">
        <SectionTitle>Schedule a follow-up</SectionTitle>
        {contactableLeads.length === 0 ? (
          <Notice tone="info" title="No contactable leads">
            There are no leads available that can receive a follow-up. Add leads first —
            leads flagged as do-not-contact are excluded from this list.
          </Notice>
        ) : (
          <form action={createFollowUp} className="grid gap-4 md:grid-cols-4">
            <div className="md:col-span-2">
              <label className="label" htmlFor="follow-up-lead">
                Lead
              </label>
              <select id="follow-up-lead" name="leadId" className="input" required>
                {contactableLeads.map((lead) => (
                  <option key={lead.id} value={lead.id}>
                    {lead.companyName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="follow-up-channel">
                Channel
              </label>
              <select id="follow-up-channel" name="channel" className="input" defaultValue="email">
                {MESSAGE_CHANNELS.map((channel) => (
                  <option key={channel} value={channel}>
                    {titleCase(channel)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="follow-up-date">
                Due date
              </label>
              <input
                id="follow-up-date"
                name="dueDate"
                type="date"
                className="input"
                required
              />
            </div>
            <div className="md:col-span-3">
              <label className="label" htmlFor="follow-up-note">
                Note (what should happen)
              </label>
              <input
                id="follow-up-note"
                name="note"
                className="input"
                maxLength={2000}
                placeholder="e.g. Second touch — share the case study"
              />
            </div>
            <div className="flex items-end">
              <button type="submit" className="btn-primary w-full">
                <Send className="h-4 w-4" /> Schedule
              </button>
            </div>
          </form>
        )}
        <p className="mt-3 text-xs text-muted dark:text-night-muted">
          Scheduling sets the lead&apos;s next follow-up date and moves it to{" "}
          <strong>follow-up due</strong> unless it is already further along the pipeline.
        </p>
      </div>

      <p className="mt-6 flex items-center gap-1.5 text-xs text-muted dark:text-night-muted">
        <CalendarClock className="h-3.5 w-3.5" />
        Sections are computed live from pending follow-ups in your CRM — no reminders are
        sent automatically; this page is your queue.
      </p>
    </PageBodyWide>
  );
}
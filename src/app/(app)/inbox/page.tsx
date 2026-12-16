import Link from "next/link";
import { and, asc, desc, eq } from "drizzle-orm";
import { Inbox, MessageSquareDot } from "lucide-react";
import { db } from "@/lib/db";
import { companies, interactions, leads } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { PageBodyWide } from "@/components/page-body";
import {
  Card,
  EmptyState,
  Notice,
  PageHeader,
  StatusPill,
} from "@/components/ui";
import { LEAD_STATUS_LABEL, cn, timeAgo, titleCase } from "@/lib/utils";
import { MESSAGE_CHANNELS } from "@/lib/channels";
import { InboxThread, type InboxLead, type InboxMessage } from "@/components/inbox-thread";

const CHANNELS = MESSAGE_CHANNELS;

type ConversationRow = {
  interactionId: string;
  leadId: string;
  channel: string;
  direction: string;
  subject: string;
  content: string;
  occurredAt: Date;
  leadStatus: string;
  doNotContact: boolean;
  companyName: string;
};

export type Conversation = {
  leadId: string;
  companyName: string;
  leadStatus: string;
  doNotContact: boolean;
  lastChannel: string;
  lastDirection: string;
  lastSnippet: string;
  lastOccurredAt: Date;
  messageCount: number;
};

function snippet(content: string) {
  const oneLine = content.replace(/\s+/g, " ").trim();
  return oneLine.length > 90 ? `${oneLine.slice(0, 90)}…` : oneLine;
}

function buildUrl(params: {
  lead?: string | null;
  channel?: string | null;
  awaiting?: boolean;
}) {
  const search = new URLSearchParams();
  if (params.lead) search.set("lead", params.lead);
  if (params.channel) search.set("channel", params.channel);
  if (params.awaiting) search.set("awaiting", "1");
  const qs = search.toString();
  return qs ? `/inbox?${qs}` : "/inbox";
}

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<{ [k: string]: string | string[] | undefined }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const leadParam = typeof sp.lead === "string" ? sp.lead : undefined;
  const channelParam = typeof sp.channel === "string" ? sp.channel : undefined;
  const awaiting = sp.awaiting === "1" || sp.awaiting === "true";
  const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const selectedLeadId =
    leadParam && UUID_RE.test(leadParam) ? leadParam : null;

  const activeChannel =
    channelParam && (CHANNELS as readonly string[]).includes(channelParam)
      ? channelParam
      : null;

  const rows = await db
    .select({
      interactionId: interactions.id,
      leadId: interactions.leadId,
      channel: interactions.channel,
      direction: interactions.direction,
      subject: interactions.subject,
      content: interactions.content,
      occurredAt: interactions.occurredAt,
      leadStatus: leads.status,
      doNotContact: leads.doNotContact,
      companyName: companies.name,
    })
    .from(interactions)
    .innerJoin(leads, eq(leads.id, interactions.leadId))
    .innerJoin(companies, eq(companies.id, leads.companyId))
    .where(eq(interactions.orgId, user.orgId))
    .orderBy(desc(interactions.occurredAt));

  const filtered = activeChannel
    ? rows.filter((row) => row.channel === activeChannel)
    : rows;

  const byLead = new Map<string, Conversation>();
  for (const row of filtered) {
    const existing = byLead.get(row.leadId);
    if (!existing) {
      byLead.set(row.leadId, {
        leadId: row.leadId,
        companyName: row.companyName,
        leadStatus: row.leadStatus,
        doNotContact: row.doNotContact,
        lastChannel: row.channel,
        lastDirection: row.direction,
        lastSnippet: snippet(row.subject ? `${row.subject} — ${row.content}` : row.content),
        lastOccurredAt: row.occurredAt,
        messageCount: 1,
      });
    } else {
      existing.messageCount += 1;
    }
  }

  let conversations = [...byLead.values()];
  if (awaiting) {
    conversations = conversations.filter((c) => c.lastDirection === "inbound");
  }

  let selected: { lead: InboxLead; messages: InboxMessage[] } | null = null;
  if (selectedLeadId) {
    const [leadRow] = await db
      .select({
        id: leads.id,
        status: leads.status,
        score: leads.score,
        doNotContact: leads.doNotContact,
        lastContactedAt: leads.lastContactedAt,
        lastReplyAt: leads.lastReplyAt,
        companyName: companies.name,
      })
      .from(leads)
      .innerJoin(companies, eq(companies.id, leads.companyId))
      .where(and(eq(leads.orgId, user.orgId), eq(leads.id, selectedLeadId)))
      .limit(1);

    if (leadRow) {
      const history = await db
        .select({
          id: interactions.id,
          channel: interactions.channel,
          direction: interactions.direction,
          subject: interactions.subject,
          content: interactions.content,
          status: interactions.status,
          occurredAt: interactions.occurredAt,
        })
        .from(interactions)
        .where(and(eq(interactions.orgId, user.orgId), eq(interactions.leadId, leadRow.id)))
        .orderBy(asc(interactions.occurredAt));

      selected = {
        lead: {
          id: leadRow.id,
          companyName: leadRow.companyName,
          status: leadRow.status,
          score: leadRow.score,
          doNotContact: leadRow.doNotContact,
          lastContactedAt: leadRow.lastContactedAt?.toISOString() ?? null,
          lastReplyAt: leadRow.lastReplyAt?.toISOString() ?? null,
        },
        messages: history.map((m) => ({
          id: m.id,
          channel: m.channel,
          direction: m.direction,
          subject: m.subject,
          content: m.content,
          status: m.status,
          occurredAt: m.occurredAt.toISOString(),
        })),
      };
    }
  }

  const awaitingCount = [...byLead.values()].filter(
    (c) => c.lastDirection === "inbound",
  ).length;

  return (
    <PageBodyWide>
      <PageHeader
        eyebrow="CRM"
        title="Unified inbox"
        subtitle="Every logged conversation with your leads, grouped by company across email, Instagram, Facebook, WhatsApp and phone."
      />

      <Notice tone="info" title="Channel sync is not live yet">
        Messages appear here once they are logged. Automatic syncing of inbound and
        outbound messages requires a connected channel —{" "}
        <Link href="/integrations" className="font-semibold underline underline-offset-2">
          connect your integrations
        </Link>{" "}
        to start pulling history automatically. Until then, replies are logged manually
        through this inbox.
      </Notice>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link
          href={buildUrl({ lead: leadParam, awaiting })}
          className={cn("chip border border-line", !activeChannel ? "bg-ink text-white dark:bg-chwix dark:text-ink" : "bg-black/5 text-muted dark:bg-white/10 dark:text-night-muted")}
        >
          All channels
        </Link>
        {CHANNELS.map((channel) => (
          <Link
            key={channel}
            href={buildUrl({ lead: leadParam, channel, awaiting })}
            className={cn(
              "chip border border-line",
              activeChannel === channel
                ? "bg-ink text-white dark:bg-chwix dark:text-ink"
                : "bg-black/5 text-muted dark:bg-white/10 dark:text-night-muted",
            )}
          >
            {titleCase(channel)}
          </Link>
        ))}
        <span className="mx-1 h-4 w-px bg-line dark:bg-night-line" />
        <Link
          href={buildUrl({ lead: leadParam, channel: activeChannel, awaiting: !awaiting })}
          className={cn(
            "chip border border-line",
            awaiting
              ? "bg-ink text-white dark:bg-chwix dark:text-ink"
              : "bg-black/5 text-muted dark:bg-white/10 dark:text-night-muted",
          )}
        >
          Only awaiting reply {awaitingCount > 0 ? `(${awaitingCount})` : ""}
        </Link>
      </div>

      <div className="mt-4 grid gap-6 lg:grid-cols-[340px_1fr]">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
            {conversations.length} conversation{conversations.length === 1 ? "" : "s"}
          </p>
          {conversations.length === 0 ? (
            <EmptyState
              icon={<Inbox className="h-6 w-6" />}
              title="No conversations yet"
              description="No interactions have been logged in this org. Log a reply from a lead page or via the form once a conversation is selected."
            />
          ) : (
            <ul className="space-y-2">
              {conversations.map((conversation) => {
                const isSelected = leadParam === conversation.leadId;
                const awaitingReply = conversation.lastDirection === "inbound";
                return (
                  <li key={conversation.leadId}>
                    <Link
                      href={buildUrl({
                        lead: conversation.leadId,
                        channel: activeChannel,
                        awaiting,
                      })}
                      className={cn(
                        "block rounded-2xl border p-3 transition-colors",
                        isSelected
                          ? "border-chwix bg-chwix-soft/60 dark:border-chwix/50 dark:bg-chwix/10"
                          : "border-line bg-paper hover:bg-black/[0.03] dark:border-night-line dark:bg-night-panel dark:hover:bg-white/[0.04]",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold">
                          {conversation.companyName}
                        </span>
                        <span className="shrink-0 text-[11px] text-muted dark:text-night-muted">
                          {timeAgo(conversation.lastOccurredAt)}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="chip bg-black/5 text-muted dark:bg-white/10 dark:text-night-muted">
                          {titleCase(conversation.lastChannel)}
                        </span>
                        <StatusPill status={conversation.leadStatus} />
                        {awaitingReply ? (
                          <span className="chip bg-chwix text-ink">Awaiting reply</span>
                        ) : null}
                        {conversation.doNotContact ? (
                          <span className="chip bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300">
                            DNC
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs text-muted dark:text-night-muted">
                        {conversation.lastSnippet || "(no content)"}
                      </p>
                      <p className="mt-1 text-[11px] text-muted dark:text-night-muted">
                        {conversation.messageCount} message
                        {conversation.messageCount === 1 ? "" : "s"} ·{" "}
                        {LEAD_STATUS_LABEL[conversation.leadStatus] ?? conversation.leadStatus}
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div>
          {selected ? (
            <InboxThread lead={selected.lead} messages={selected.messages} />
          ) : (
            <Card className="flex min-h-[320px] flex-col items-center justify-center text-center">
              <MessageSquareDot className="mb-3 h-6 w-6 text-chwix-deep" />
              <p className="font-display text-lg">Select a conversation</p>
              <p className="mt-1 max-w-md text-sm text-muted dark:text-night-muted">
                Pick a company on the left to read the full message history, see the lead
                stage and score, and log a reply.
              </p>
            </Card>
          )}
        </div>
      </div>
    </PageBodyWide>
  );
}
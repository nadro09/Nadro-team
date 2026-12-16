"use client";

import { useActionState, useEffect, useRef } from "react";
import Link from "next/link";
import { Ban, CheckCheck, Send, Clock, TrendingUp } from "lucide-react";
import { Badge, Notice, StatusPill } from "@/components/ui";
import { LEAD_STATUS_LABEL, cn, formatDateTime, timeAgo, titleCase } from "@/lib/utils";
import { MESSAGE_CHANNELS } from "@/lib/channels";
import {
  logInboundReply,
  markDoNotContact,
  markReplied,
  type InboxActionState,
} from "@/app/(app)/inbox/actions";

export type InboxMessage = {
  id: string;
  channel: string;
  direction: string;
  subject: string;
  content: string;
  status: string;
  occurredAt: string;
};

export type InboxLead = {
  id: string;
  companyName: string;
  status: string;
  score: number;
  doNotContact: boolean;
  lastContactedAt: string | null;
  lastReplyAt: string | null;
};

export function InboxThread({ lead, messages }: { lead: InboxLead; messages: InboxMessage[] }) {
  const [state, formAction, pending] = useActionState<InboxActionState, FormData>(
    logInboundReply,
    null,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  const sorted = [...messages].sort(
    (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime(),
  );

  return (
    <div className="space-y-4">
      <div className="card-pad">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              href={`/leads/${lead.id}`}
              className="font-display text-lg hover:underline"
            >
              {lead.companyName}
            </Link>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <StatusPill status={lead.status} />
              <Badge>{LEAD_STATUS_LABEL[lead.status] ?? lead.status}</Badge>
              <Badge className="gap-1">
                <TrendingUp className="h-3 w-3" /> Score {lead.score}
              </Badge>
              {lead.doNotContact ? (
                <Badge className="bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300">
                  Do not contact
                </Badge>
              ) : null}
            </div>
            <p className="mt-1.5 text-xs text-muted dark:text-night-muted">
              Last contacted: {lead.lastContactedAt ? timeAgo(lead.lastContactedAt) : "never"}
              {" · "}
              Last reply: {lead.lastReplyAt ? timeAgo(lead.lastReplyAt) : "never"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <form action={markReplied}>
              <input type="hidden" name="leadId" value={lead.id} />
              <button type="submit" className="btn-ghost" disabled={lead.doNotContact}>
                <CheckCheck className="h-4 w-4" /> Mark replied
              </button>
            </form>
            <form action={markDoNotContact}>
              <input type="hidden" name="leadId" value={lead.id} />
              <button type="submit" className="btn-danger" disabled={lead.doNotContact}>
                <Ban className="h-4 w-4" /> Mark do not contact
              </button>
            </form>
          </div>
        </div>
      </div>

      {lead.doNotContact ? (
        <Notice tone="error" title="This lead is flagged as do-not-contact">
          Outbound outreach is blocked for this company. Pending follow-ups have been
          cancelled and the pipeline stage is frozen.
        </Notice>
      ) : null}

      <div className="card-pad">
        <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
          Message history ({sorted.length})
        </h3>
        {sorted.length === 0 ? (
          <p className="text-sm text-muted dark:text-night-muted">
            No logged messages for this lead yet.
          </p>
        ) : (
          <ol className="space-y-3">
            {sorted.map((message) => {
              const inbound = message.direction === "inbound";
              return (
                <li
                  key={message.id}
                  className={cn("flex", inbound ? "justify-start" : "justify-end")}
                >
                  <div
                    className={cn(
                      "max-w-[85%] rounded-2xl border px-4 py-3 text-sm",
                      inbound
                        ? "border-line bg-white dark:border-night-line dark:bg-white/[0.04]"
                        : "border-chwix/40 bg-chwix-soft/60 dark:border-chwix/30 dark:bg-chwix/10",
                    )}
                  >
                    <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] text-muted dark:text-night-muted">
                      <span className="font-semibold uppercase tracking-wide">
                        {inbound ? "Inbound" : "Outbound"}
                      </span>
                      <Badge>{titleCase(message.channel)}</Badge>
                      {message.subject ? <span>{message.subject}</span> : null}
                      <span>{formatDateTime(message.occurredAt)}</span>
                    </div>
                    <p className="whitespace-pre-wrap leading-6">{message.content}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <div className="card-pad">
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
          Log an inbound reply
        </h3>
        {lead.doNotContact ? (
          <Notice tone="warn" title="Do not contact">
            This lead is flagged as do-not-contact. Inbound replies can still be logged
            below for the record, but the lead stays in the do-not-contact stage and no
            follow-ups will be scheduled.
          </Notice>
        ) : null}
        <form ref={formRef} action={formAction} className="space-y-3">
            <input type="hidden" name="leadId" value={lead.id} />
            <div>
              <label className="label" htmlFor="inbox-reply-channel">
                Channel
              </label>
              <select id="inbox-reply-channel" name="channel" className="input" defaultValue="email">
                {MESSAGE_CHANNELS.map((channel) => (
                  <option key={channel} value={channel}>
                    {titleCase(channel)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="inbox-reply-content">
                Message the lead sent you
              </label>
              <textarea
                id="inbox-reply-content"
                name="content"
                rows={4}
                required
                maxLength={8000}
                className="input"
                placeholder="Paste or type the reply the lead sent…"
              />
            </div>
            {state?.error ? (
              <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p>
            ) : null}
            {state?.ok ? (
              <p className="flex items-center gap-1.5 text-sm text-emerald-600 dark:text-emerald-400">
                <CheckCheck className="h-4 w-4" /> Reply logged and lead status updated.
              </p>
            ) : null}
            <div className="flex items-center gap-2 text-xs text-muted dark:text-night-muted">
              <Clock className="h-3.5 w-3.5" />
              Replies are recorded in the CRM history and mark the conversation as answered.
            </div>
            <button type="submit" className="btn-primary" disabled={pending}>
              <Send className="h-4 w-4" />
              {pending ? "Logging…" : "Log reply"}
            </button>
          </form>
      </div>
    </div>
  );
}
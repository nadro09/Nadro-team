import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { approvalRequests, companies, contacts, crmNotes, followUps, interactions, leads } from "@/lib/db/schema";
import { canManage, requireUser } from "@/lib/auth";
import { DeleteLeadButton } from "@/components/delete-lead-button";
import { aiConfigured } from "@/lib/ai";
import { PageBodyWide } from "@/components/page-body";
import { PageHeader, Card, StatusPill, Badge, EmptyState, Notice, SectionTitle, Bar } from "@/components/ui";
import { LeadActions } from "@/components/lead-actions";
import { addNote, logInteractionAction, scheduleFollowUpAction } from "../../actions";
import { formatDate, formatDateTime, timeAgo } from "@/lib/utils";

const CHANNELS = ["email", "instagram", "facebook", "whatsapp", "phone"];

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;

  const [row] = await db
    .select({ lead: leads, company: companies })
    .from(leads)
    .innerJoin(companies, eq(companies.id, leads.companyId))
    .where(and(eq(leads.id, id), eq(leads.orgId, user.orgId)))
    .limit(1);
  if (!row) notFound();

  const [history, pendingFollowUps, notes, contactRows, approvals] = await Promise.all([
    db
      .select()
      .from(interactions)
      .where(eq(interactions.leadId, id))
      .orderBy(desc(interactions.occurredAt)),
    db.select().from(followUps).where(eq(followUps.leadId, id)).orderBy(desc(followUps.dueAt)),
    db.select().from(crmNotes).where(eq(crmNotes.leadId, id)).orderBy(desc(crmNotes.createdAt)),
    db.select().from(contacts).where(eq(contacts.companyId, row.company.id)),
    db
      .select()
      .from(approvalRequests)
      .where(and(eq(approvalRequests.orgId, user.orgId), eq(approvalRequests.leadId, id)))
      .orderBy(desc(approvalRequests.createdAt)),
  ]);

  const { lead, company } = row;
  const score = (lead.scoreBreakdown ?? {}) as Record<string, number>;
  const socials = (company.socials ?? {}) as Record<string, string>;

  return (
    <PageBodyWide>
      <PageHeader
        eyebrow={
          <>
            <Link href="/crm" className="hover:underline">
              CRM
            </Link>{" "}
            / lead
          </>
        }
        title={company.name}
        subtitle={[company.industry, company.city, company.country].filter(Boolean).join(" · ")}
        actions={
          <>
            <StatusPill status={lead.status} />
            <Badge>{lead.source === "demo_seed" ? "demo record" : lead.source}</Badge>
            {canManage(user) && <DeleteLeadButton leadId={lead.id} name={company.name} />}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        <div className="space-y-6">
          <Card>
            <LeadActions
              leadId={lead.id}
              status={lead.status}
              doNotContact={lead.doNotContact}
              aiConfigured={aiConfigured()}
            />
          </Card>

          <section>
            <SectionTitle>Conversation history</SectionTitle>
            <div className="space-y-2">
              {history.length === 0 && (
                <p className="card px-4 py-6 text-sm text-muted dark:text-night-muted">
                  No messages logged yet. Log an inbound reply or request an approved send.
                </p>
              )}
              {history.map((h) => (
                <div
                  key={h.id}
                  className={`card px-4 py-3 ${h.direction === "inbound" ? "border-emerald-200 dark:border-emerald-500/30" : ""}`}
                >
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] text-muted dark:text-night-muted">
                    <Badge>{h.channel}</Badge>
                    <span>{h.direction}</span>
                    <StatusPill status={h.status} />
                    <span className="ms-auto">{formatDateTime(h.occurredAt)}</span>
                  </div>
                  {h.subject && <p className="text-[13px] font-medium">{h.subject}</p>}
                  <p className="whitespace-pre-wrap text-[13px] leading-6">{h.content}</p>
                </div>
              ))}
            </div>
          </section>

          <section>
            <SectionTitle>Log an interaction</SectionTitle>
            <form action={logInteractionAction} className="card space-y-3 p-4">
              <input type="hidden" name="leadId" value={lead.id} />
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="channel">
                    Channel
                  </label>
                  <select id="channel" name="channel" className="input" defaultValue="email">
                    {CHANNELS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="direction">
                    Direction
                  </label>
                  <select id="direction" name="direction" className="input" defaultValue="inbound">
                    <option value="inbound">Inbound (they replied)</option>
                    <option value="outbound">Outbound (we sent)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label" htmlFor="subject">
                  Subject
                </label>
                <input id="subject" name="subject" className="input" />
              </div>
              <div>
                <label className="label" htmlFor="content">
                  Message
                </label>
                <textarea id="content" name="content" required rows={3} className="input" />
              </div>
              <button className="btn-primary">Save to history</button>
              <p className="text-[11px] text-muted dark:text-night-muted">
                An inbound message stops automatic follow-ups and moves the lead to Replied.
              </p>
            </form>
          </section>

          <section>
            <SectionTitle>Notes</SectionTitle>
            <form action={addNote} className="card mb-2 space-y-2 p-4">
              <input type="hidden" name="leadId" value={lead.id} />
              <textarea name="body" required rows={2} className="input" placeholder="What did you learn about this company?" />
              <button className="btn-ghost">Add note</button>
            </form>
            {notes.map((note) => (
              <div key={note.id} className="card mb-2 px-4 py-3">
                <p className="whitespace-pre-wrap text-[13px]">{note.body}</p>
                <p className="mt-1 text-[10px] text-muted dark:text-night-muted">{timeAgo(note.createdAt)}</p>
              </div>
            ))}
          </section>
        </div>

        <div className="space-y-6">
          <Card>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
              Opportunity score
            </p>
            <p className="font-display text-4xl">{lead.score}</p>
            <div className="mt-3 space-y-1.5">
              {Object.entries(score).map(([key, value]) => (
                <div key={key}>
                  <div className="flex justify-between text-[11px] text-muted dark:text-night-muted">
                    <span>{key}</span>
                    <span>{value}</span>
                  </div>
                  <Bar value={value} max={20} />
                </div>
              ))}
              {Object.keys(score).length === 0 && (
                <p className="text-[12px] text-muted dark:text-night-muted">No breakdown stored.</p>
              )}
            </div>
          </Card>

          <Card>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
              Company
            </p>
            <dl className="space-y-1.5 text-[13px]">
              <Row label="Website" value={company.website || "—"} href={company.website || undefined} />
              <Row label="Phone" value={company.phone || "—"} />
              <Row label="Email" value={company.email || "—"} />
              <Row label="Domain" value={company.domain || "—"} />
              <Row label="Source URL" value={lead.sourceUrl || "—"} href={lead.sourceUrl || undefined} />
              <Row label="Added" value={formatDate(lead.createdAt)} />
              <Row label="Last contact" value={lead.lastContactedAt ? formatDateTime(lead.lastContactedAt) : "never"} />
              <Row label="Last reply" value={lead.lastReplyAt ? formatDateTime(lead.lastReplyAt) : "none"} />
              <Row label="Follow-ups" value={String(lead.followUpCount)} />
            </dl>
            {Object.keys(socials).length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {Object.entries(socials).map(([key, url]) => (
                  <a
                    key={key}
                    href={url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="chip bg-black/5 underline underline-offset-2 dark:bg-white/10"
                  >
                    {key}
                  </a>
                ))}
              </div>
            )}
            {contactRows.length > 0 && (
              <div className="mt-4 border-t border-line pt-3 dark:border-night-line">
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
                  Contacts
                </p>
                {contactRows.map((c) => (
                  <p key={c.id} className="text-[12px]">
                    {c.name} {c.title ? `· ${c.title}` : ""} {c.isDecisionMaker ? "· decision maker" : ""}
                  </p>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
              Follow-ups
            </p>
            {pendingFollowUps.length === 0 ? (
              <p className="text-[12px] text-muted dark:text-night-muted">None scheduled.</p>
            ) : (
              <ul className="space-y-1.5">
                {pendingFollowUps.map((f) => (
                  <li key={f.id} className="flex items-center gap-2 text-[12px]">
                    <StatusPill status={f.status} />
                    <span>{formatDate(f.dueAt)}</span>
                    <span className="text-muted dark:text-night-muted">{f.channel}</span>
                  </li>
                ))}
              </ul>
            )}
            <form action={scheduleFollowUpAction} className="mt-3 space-y-2 border-t border-line pt-3 dark:border-night-line">
              <input type="hidden" name="leadId" value={lead.id} />
              <input type="datetime-local" name="dueAt" required className="input" />
              <select name="channel" className="input" defaultValue="email">
                {CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input name="note" className="input" placeholder="Why follow up?" />
              <button className="btn-ghost w-full">Schedule follow-up</button>
            </form>
          </Card>

          <Card>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
              Approvals
            </p>
            {approvals.length === 0 ? (
              <p className="text-[12px] text-muted dark:text-night-muted">No approval requests for this lead.</p>
            ) : (
              <ul className="space-y-1.5">
                {approvals.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 text-[12px]">
                    <StatusPill status={a.status} />
                    <span className="truncate">{a.title}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/approvals" className="mt-2 inline-block text-[11px] underline underline-offset-2">
              Open approval center
            </Link>
          </Card>
        </div>
      </div>
    </PageBodyWide>
  );
}

function Row({ label, value, href }: { label: string; value: string; href?: string }) {
  return (
    <div className="flex gap-2">
      <dt className="w-24 shrink-0 text-muted dark:text-night-muted">{label}</dt>
      <dd className="min-w-0 break-words">
        {href ? (
          <a href={href} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
            {value}
          </a>
        ) : (
          value
        )}
      </dd>
    </div>
  );
}

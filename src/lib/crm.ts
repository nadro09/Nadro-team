import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "./db";
import { companies, contacts, followUps, interactions, leads } from "./db/schema";
import { normalizeDomain, normalizeName, normalizePhone } from "./normalize";
import { scoreLead } from "./scoring";

export type CompanyInput = {
  name: string;
  website?: string;
  phone?: string;
  email?: string;
  country?: string;
  city?: string;
  industry?: string;
  socials?: Record<string, string>;
  contactName?: string;
  contactTitle?: string;
};

export type MatchCandidate = {
  companyId: string;
  leadId: string | null;
  name: string;
  website: string;
  phone: string;
  status: string | null;
  lastContactedAt: string | null;
  lastReplyAt: string | null;
  reason: string;
  confidence: number;
};

export type DedupeResult = {
  verdict: "new" | "duplicate" | "ambiguous";
  matches: MatchCandidate[];
  checked: { domain: string | null; phone: string | null; name: string };
};

function tokenOverlap(a: string, b: string) {
  const at = new Set(a.split(" ").filter((t) => t.length > 2));
  const bt = new Set(b.split(" ").filter((t) => t.length > 2));
  if (!at.size || !bt.size) return 0;
  let shared = 0;
  for (const t of at) if (bt.has(t)) shared++;
  return shared / Math.max(at.size, bt.size);
}

/**
 * The CRM's duplicate memory: a company is looked up by domain, phone and
 * normalised name before anything new is written.
 */
export async function findDuplicateCandidates(
  orgId: string,
  input: CompanyInput,
): Promise<DedupeResult> {
  const domain = normalizeDomain(input.website);
  const phone = normalizePhone(input.phone);
  const name = normalizeName(input.name);
  const firstToken = name.split(" ")[0] ?? name;

  const rows = await db
    .select({
      companyId: companies.id,
      companyName: companies.name,
      normalizedName: companies.normalizedName,
      domain: companies.domain,
      phoneNormalized: companies.phoneNormalized,
      website: companies.website,
      phone: companies.phone,
      leadId: leads.id,
      status: leads.status,
      lastContactedAt: leads.lastContactedAt,
      lastReplyAt: leads.lastReplyAt,
      doNotContact: leads.doNotContact,
    })
    .from(companies)
    .leftJoin(leads, eq(leads.companyId, companies.id))
    .where(
      and(
        eq(companies.orgId, orgId),
        or(
          domain ? eq(companies.domain, domain) : sql`false`,
          phone ? eq(companies.phoneNormalized, phone) : sql`false`,
          firstToken.length > 2
            ? ilike(companies.normalizedName, `%${firstToken}%`)
            : sql`false`,
        ),
      ),
    )
    .limit(25);

  const matches: MatchCandidate[] = [];
  for (const row of rows) {
    let confidence = 0;
    let reason = "";
    if (domain && row.domain === domain) {
      confidence = 0.97;
      reason = `Same website domain (${domain})`;
    } else if (phone && row.phoneNormalized === phone) {
      confidence = 0.93;
      reason = `Same phone number (${row.phone})`;
    } else if (row.normalizedName === name) {
      confidence = 0.88;
      reason = "Identical company name after normalisation";
    } else {
      const overlap = tokenOverlap(name, row.normalizedName);
      if (overlap >= 0.5) {
        confidence = 0.55 + overlap * 0.2;
        reason = `Similar company name (${Math.round(overlap * 100)}% token overlap)`;
      }
    }
    if (confidence > 0) {
      matches.push({
        companyId: row.companyId,
        leadId: row.leadId,
        name: row.companyName,
        website: row.website,
        phone: row.phone,
        status: row.status,
        lastContactedAt: row.lastContactedAt?.toISOString() ?? null,
        lastReplyAt: row.lastReplyAt?.toISOString() ?? null,
        reason,
        confidence: Math.round(confidence * 100) / 100,
      });
    }
  }
  matches.sort((a, b) => b.confidence - a.confidence);
  const best = matches[0];
  const verdict = !best ? "new" : best.confidence >= 0.85 ? "duplicate" : "ambiguous";
  return { verdict, matches, checked: { domain, phone, name } };
}

export type SaveLeadResult = {
  created: boolean;
  leadId: string | null;
  companyId: string | null;
  verdict: "new" | "duplicate" | "ambiguous";
  matches: MatchCandidate[];
  score?: number;
  scoreBreakdown?: Record<string, number>;
};

export async function saveLead(
  orgId: string,
  input: CompanyInput & { source?: string; sourceUrl?: string; siteAnalysis?: Record<string, unknown> },
  opts: { allowDuplicate?: boolean } = {},
): Promise<SaveLeadResult> {
  const dedupe = await findDuplicateCandidates(orgId, input);
  if (dedupe.verdict !== "new" && !opts.allowDuplicate) {
    return {
      created: false,
      leadId: dedupe.matches[0]?.leadId ?? null,
      companyId: dedupe.matches[0]?.companyId ?? null,
      verdict: dedupe.verdict,
      matches: dedupe.matches,
    };
  }

  const domain = normalizeDomain(input.website);
  const phone = normalizePhone(input.phone);
  const socials = input.socials ?? {};
  const site = (input.siteAnalysis ?? {}) as {
    reachable?: boolean;
    hasViewport?: boolean;
    hasBooking?: boolean;
    https?: boolean;
    copyrightYear?: number | null;
  };
  const scored = scoreLead({
    website: input.website,
    phone: input.phone,
    email: input.email,
    city: input.city,
    country: input.country,
    industry: input.industry,
    socials,
    site,
  });

  const [company] = await db
    .insert(companies)
    .values({
      orgId,
      name: input.name,
      normalizedName: normalizeName(input.name),
      domain,
      website: input.website ?? "",
      phone: input.phone ?? "",
      phoneNormalized: phone,
      email: input.email ?? "",
      country: input.country ?? "",
      city: input.city ?? "",
      industry: input.industry ?? "",
      socials,
    })
    .onConflictDoNothing()
    .returning();

  const companyId =
    company?.id ??
    (
      await db
        .select({ id: companies.id })
        .from(companies)
        .where(
          and(
            eq(companies.orgId, orgId),
            domain
              ? eq(companies.domain, domain)
              : phone
                ? eq(companies.phoneNormalized, phone)
                : eq(companies.normalizedName, normalizeName(input.name)),
          ),
        )
        .limit(1)
    )[0]?.id;

  if (!companyId) {
    return { created: false, leadId: null, companyId: null, verdict: "duplicate", matches: dedupe.matches };
  }

  let contactId: string | null = null;
  if (input.contactName) {
    const [contact] = await db
      .insert(contacts)
      .values({
        orgId,
        companyId,
        name: input.contactName,
        title: input.contactTitle ?? "",
        email: input.email ?? "",
        phone: input.phone ?? "",
        isDecisionMaker: true,
      })
      .returning();
    contactId = contact?.id ?? null;
  }

  const [lead] = await db
    .insert(leads)
    .values({
      orgId,
      companyId,
      contactId,
      status: "new",
      score: scored.score,
      scoreBreakdown: scored.breakdown,
      source: input.source ?? "manual",
      sourceUrl: input.sourceUrl ?? "",
    })
    .onConflictDoNothing()
    .returning();

  if (!lead) {
    const existing = await db
      .select({ id: leads.id })
      .from(leads)
      .where(and(eq(leads.orgId, orgId), eq(leads.companyId, companyId)))
      .limit(1);
    return {
      created: false,
      leadId: existing[0]?.id ?? null,
      companyId,
      verdict: "duplicate",
      matches: dedupe.matches,
    };
  }

  return {
    created: true,
    leadId: lead.id,
    companyId,
    verdict: "new",
    matches: [],
    score: scored.score,
    scoreBreakdown: scored.breakdown,
  };
}

export async function leadContext(orgId: string, leadId: string) {
  const [row] = await db
    .select({
      lead: leads,
      company: companies,
    })
    .from(leads)
    .innerJoin(companies, eq(companies.id, leads.companyId))
    .where(and(eq(leads.orgId, orgId), eq(leads.id, leadId)))
    .limit(1);
  if (!row) return null;
  const history = await db
    .select()
    .from(interactions)
    .where(eq(interactions.leadId, leadId))
    .orderBy(desc(interactions.occurredAt))
    .limit(10);
  const upcoming = await db
    .select()
    .from(followUps)
    .where(and(eq(followUps.leadId, leadId), eq(followUps.status, "pending")))
    .orderBy(followUps.dueAt)
    .limit(5);
  return { ...row, history, upcoming };
}

export async function recordInteraction(input: {
  orgId: string;
  leadId: string;
  channel: string;
  direction: "outbound" | "inbound";
  subject?: string;
  content: string;
  status?: string;
  userId?: string | null;
}) {
  const [row] = await db
    .insert(interactions)
    .values({
      orgId: input.orgId,
      leadId: input.leadId,
      channel: input.channel,
      direction: input.direction,
      subject: input.subject ?? "",
      content: input.content,
      status: input.status ?? (input.direction === "outbound" ? "sent" : "received"),
      createdBy: input.userId ?? null,
    })
    .returning();

  if (input.direction === "outbound") {
    await db
      .update(leads)
      .set({
        lastContactedAt: new Date(),
        status: sql`case when ${leads.status} in ('new','researched','ready_to_contact') then 'contacted' else ${leads.status} end`,
        followUpCount: sql`${leads.followUpCount} + 1`,
        updatedAt: new Date(),
      })
      .where(and(eq(leads.orgId, input.orgId), eq(leads.id, input.leadId)));
  } else {
    await db
      .update(leads)
      .set({
        lastReplyAt: new Date(),
        status: sql`case when ${leads.status} in ('contacted','follow_up_due') then 'replied' else ${leads.status} end`,
        nextFollowUpAt: null,
        updatedAt: new Date(),
      })
      .where(and(eq(leads.orgId, input.orgId), eq(leads.id, input.leadId)));
    await db
      .update(followUps)
      .set({ status: "cancelled" })
      .where(and(eq(followUps.leadId, input.leadId), eq(followUps.status, "pending")));
  }
  return row;
}

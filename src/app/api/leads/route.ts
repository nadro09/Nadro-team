import { z } from "zod";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { companies, leads } from "@/lib/db/schema";
import { getSessionUser } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/api";
import { saveLead } from "@/lib/crm";
import { logActivity } from "@/lib/audit";

const schema = z.object({
  name: z.string().min(2).max(160),
  website: z.string().max(300).optional().default(""),
  phone: z.string().max(60).optional().default(""),
  email: z.string().max(200).optional().default(""),
  country: z.string().max(80).optional().default(""),
  city: z.string().max(80).optional().default(""),
  industry: z.string().max(80).optional().default(""),
  contactName: z.string().max(120).optional().default(""),
  source: z.string().max(40).optional().default("manual"),
  sourceUrl: z.string().max(400).optional().default(""),
  allowDuplicate: z.boolean().optional().default(false),
});

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);
  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.trim();
  const status = url.searchParams.get("status")?.trim();

  const conditions = [eq(leads.orgId, user.orgId)];
  if (status) conditions.push(eq(leads.status, status));
  if (q) {
    conditions.push(
      or(
        ilike(companies.name, `%${q}%`),
        ilike(companies.city, `%${q}%`),
        ilike(companies.website, `%${q}%`),
      )!,
    );
  }

  const rows = await db
    .select({
      id: leads.id,
      status: leads.status,
      score: leads.score,
      source: leads.source,
      doNotContact: leads.doNotContact,
      lastContactedAt: leads.lastContactedAt,
      nextFollowUpAt: leads.nextFollowUpAt,
      company: {
        id: companies.id,
        name: companies.name,
        city: companies.city,
        country: companies.country,
        website: companies.website,
        phone: companies.phone,
        email: companies.email,
      },
    })
    .from(leads)
    .innerJoin(companies, eq(companies.id, leads.companyId))
    .where(and(...conditions))
    .orderBy(desc(leads.score), desc(leads.createdAt))
    .limit(200);

  return ok({ leads: rows });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  const data = parsed.data;

  const result = await saveLead(
    user.orgId,
    {
      name: data.name,
      website: data.website,
      phone: data.phone,
      email: data.email,
      country: data.country,
      city: data.city,
      industry: data.industry,
      contactName: data.contactName || undefined,
      source: data.source,
      sourceUrl: data.sourceUrl || data.website,
    },
    { allowDuplicate: data.allowDuplicate },
  );

  if (result.created) {
    await logActivity({
      orgId: user.orgId,
      userId: user.id,
      action: "lead.created",
      entity: "lead",
      entityId: result.leadId ?? "",
      meta: { name: data.name, score: result.score },
    });
  }

  return ok(result);
}

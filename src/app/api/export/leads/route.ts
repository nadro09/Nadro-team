import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { companies, leads } from "@/lib/db/schema";
import { getSessionUser } from "@/lib/auth";
import { fail } from "@/lib/api";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);

  const rows = await db
    .select({
      name: companies.name,
      country: companies.country,
      city: companies.city,
      website: companies.website,
      phone: companies.phone,
      email: companies.email,
      status: leads.status,
      score: leads.score,
      source: leads.source,
      lastContactedAt: leads.lastContactedAt,
      nextFollowUpAt: leads.nextFollowUpAt,
    })
    .from(leads)
    .innerJoin(companies, eq(companies.id, leads.companyId))
    .where(eq(leads.orgId, user.orgId))
    .orderBy(desc(leads.score));

  const header =
    "name,country,city,website,phone,email,status,score,source,last_contacted,next_follow_up";
  const csv = [
    header,
    ...rows.map((r) =>
      [
        r.name,
        r.country,
        r.city,
        r.website,
        r.phone,
        r.email,
        r.status,
        String(r.score),
        r.source,
        r.lastContactedAt?.toISOString().slice(0, 10) ?? "",
        r.nextFollowUpAt?.toISOString().slice(0, 10) ?? "",
      ]
        .map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`)
        .join(","),
    ),
  ].join("\n");

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="chwix-leads-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

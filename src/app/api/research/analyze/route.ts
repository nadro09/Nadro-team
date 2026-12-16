import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { fail, ok } from "@/lib/api";
import { analyzePage } from "@/lib/web";
import { findDuplicateCandidates } from "@/lib/crm";
import { normalizeDomain } from "@/lib/normalize";

const schema = z.object({ url: z.string().min(4).max(500) });

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("Invalid JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return fail("A website URL is required.");

  const page = await analyzePage(parsed.data.url);
  if (!page.ok) {
    return ok({
      ok: false,
      error: page.error ?? "The site could not be read.",
      url: parsed.data.url,
      gaps: [],
      matches: [],
    });
  }

  const gaps: string[] = [];
  if (!page.https) gaps.push("No HTTPS — the site is served over plain HTTP.");
  if (!page.hasViewport) gaps.push("No mobile viewport meta tag — likely not mobile-friendly.");
  if (!page.hasBooking) gaps.push("No booking or appointment call-to-action detected.");
  if (page.copyrightYear && page.copyrightYear < new Date().getFullYear() - 1)
    gaps.push(`Copyright still says ${page.copyrightYear} — the site looks unmaintained.`);
  if (!page.emails?.length) gaps.push("No public email address found on the page.");
  if (!page.phones?.length) gaps.push("No public phone number found on the page.");
  if (!Object.keys(page.socials ?? {}).length) gaps.push("No social profiles linked from the site.");
  if (/wix|wordpress|squarespace|godaddy/i.test(page.generator ?? ""))
    gaps.push(`Built on ${page.generator} — templated sites often convert poorly.`);

  const domain = normalizeDomain(page.finalUrl ?? page.url);
  const matches = await findDuplicateCandidates(user.orgId, {
    name: page.title?.slice(0, 120) || domain || "Unknown company",
    website: page.finalUrl ?? page.url,
  });

  return ok({
    ok: true,
    url: page.finalUrl ?? page.url,
    title: page.title,
    description: page.description,
    emails: page.emails ?? [],
    phones: page.phones ?? [],
    socials: page.socials ?? {},
    https: page.https,
    hasViewport: page.hasViewport,
    hasBooking: page.hasBooking,
    copyrightYear: page.copyrightYear,
    generator: page.generator ?? "",
    excerpt: (page.text ?? "").slice(0, 700),
    domain,
    gaps,
    matches: matches.matches,
    verdict: matches.verdict,
  });
}

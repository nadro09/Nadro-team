import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { organizations, users } from "@/lib/db/schema";
import { createSession, hashPassword } from "@/lib/auth";
import { clientKey, fail, ok, parseBody, rateLimit } from "@/lib/api";
import { ensureAgents } from "@/lib/agent";
import { logActivity } from "@/lib/audit";
import { INTEGRATION_PROVIDERS } from "@/lib/integrations";
import { integrations } from "@/lib/db/schema";

const schema = z.object({
  orgName: z.string().min(2).max(80),
  name: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(8).max(200),
});

export async function POST(req: Request) {
  if (!rateLimit(clientKey(req, "register"), 5, 60_000)) {
    return fail("Too many attempts. Try again in a minute.", 429);
  }
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  const { orgName, name, password } = parsed.data;
  const email = parsed.data.email.trim().toLowerCase();

  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing) return fail("An account with that email already exists.", 409);

  const slugBase = orgName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "agency";
  const slug = `${slugBase}-${Math.random().toString(36).slice(2, 6)}`;

  const [org] = await db.insert(organizations).values({ name: orgName, slug }).returning();
  const [user] = await db
    .insert(users)
    .values({
      orgId: org.id,
      email,
      name,
      role: "owner",
      passwordHash: await hashPassword(password),
    })
    .returning();

  await ensureAgents(org.id);
  await db.insert(integrations).values(
    INTEGRATION_PROVIDERS.map((p) => ({
      orgId: org.id,
      provider: p.key,
    })),
  );
  await logActivity({ orgId: org.id, userId: user.id, action: "workspace.created", entity: "organization", entityId: org.id });

  await createSession(user.id);
  return ok({ ok: true });
}

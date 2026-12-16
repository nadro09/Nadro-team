import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { createSession, verifyPassword } from "@/lib/auth";
import { clientKey, fail, ok, parseBody, rateLimit } from "@/lib/api";

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  if (!rateLimit(clientKey(req, "login"), 10, 60_000)) {
    return fail("Too many attempts. Try again in a minute.", 429);
  }
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  const email = parsed.data.email.trim().toLowerCase();

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
    return fail("Email or password is incorrect.", 401);
  }
  await createSession(user.id);
  return ok({ ok: true });
}

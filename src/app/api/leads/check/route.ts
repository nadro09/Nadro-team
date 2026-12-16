import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/api";
import { findDuplicateCandidates } from "@/lib/crm";

const schema = z.object({
  name: z.string().min(1).max(160),
  website: z.string().max(300).optional().default(""),
  phone: z.string().max(60).optional().default(""),
});

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  const result = await findDuplicateCandidates(user.orgId, parsed.data);
  return ok(result);
}

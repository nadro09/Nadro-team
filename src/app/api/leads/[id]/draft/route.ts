import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { fail, ok } from "@/lib/api";
import { runTool } from "@/lib/tools";

const schema = z.object({
  channel: z.string().max(40).optional().default("email"),
  goal: z.string().max(400).optional().default("Book a short intro call"),
  language: z.string().max(5).optional().default("en"),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);
  const { id } = await params;

  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return fail("Invalid body");

  const result = await runTool({ orgId: user.orgId, userId: user.id }, "draft_message", {
    leadId: id,
    ...parsed.data,
  });
  if (!result.ok) return fail(result.summary, 502);
  return ok(result.data);
}

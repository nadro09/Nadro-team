import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { fail, ok } from "@/lib/api";
import { runTool } from "@/lib/tools";

const schema = z.object({
  channel: z.string().max(40).optional().default("email"),
  subject: z.string().max(300).optional().default(""),
  content: z.string().min(1).max(8000),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);
  const { id } = await params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("Invalid JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid body");

  const result = await runTool({ orgId: user.orgId, userId: user.id }, "request_send_message", {
    leadId: id,
    channel: parsed.data.channel,
    subject: parsed.data.subject,
    content: parsed.data.content,
  });
  if (!result.ok) return fail(result.summary, 400);
  return ok(result.data);
}

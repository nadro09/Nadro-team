import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { conversations, messages } from "@/lib/db/schema";
import { getSessionUser } from "@/lib/auth";
import { clientKey, fail, rateLimit } from "@/lib/api";
import { runChatTurn, type ChatEvent } from "@/lib/agent";

const schema = z.object({
  conversationId: z.string().uuid().optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  message: z.string().min(1).max(20_000),
  model: z.string().max(80).optional().default("default"),
  agentMode: z.boolean().optional().default(true),
});

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);
  if (!rateLimit(clientKey(req, `chat:${user.id}`), 30, 60_000)) {
    return fail("Too many messages in a minute. Give the agents a moment.", 429);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("Invalid JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid body");
  const { message, model, agentMode, projectId } = parsed.data;

  let conversationId = parsed.data.conversationId ?? null;
  if (conversationId) {
    const [existing] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(and(eq(conversations.id, conversationId), eq(conversations.orgId, user.orgId)))
      .limit(1);
    if (!existing) return fail("Conversation not found.", 404);
  } else {
    const title =
      message.replace(/\s+/g, " ").trim().slice(0, 60) +
      (message.trim().length > 60 ? "…" : "");
    const [conv] = await db
      .insert(conversations)
      .values({
        orgId: user.orgId,
        projectId: projectId ?? null,
        userId: user.id,
        title: title || "New chat",
        model,
        agentMode,
      })
      .returning();
    conversationId = conv.id;
  }

  await db.insert(messages).values({
    orgId: user.orgId,
    conversationId,
    role: "user",
    content: message,
  });

  const convId = conversationId;
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (event: ChatEvent | { type: string; [k: string]: unknown }) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          closed = true;
        }
      };
      send({ type: "conversation", id: convId });
      try {
        await runChatTurn({
          orgId: user.orgId,
          userId: user.id,
          conversationId: convId,
          model,
          agentMode,
          userText: message,
          emit: (event) => send(event),
        });
      } catch (err) {
        send({
          type: "error",
          message: err instanceof Error ? err.message : "Unexpected error",
        });
      }
      send({ type: "done" });
      closed = true;
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);
  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  if (!id) {
    const rows = await db
      .select()
      .from(conversations)
      .where(eq(conversations.orgId, user.orgId))
      .orderBy(desc(conversations.updatedAt))
      .limit(50);
    return Response.json({ conversations: rows });
  }
  const rows = await db
    .select()
    .from(messages)
    .where(and(eq(messages.conversationId, id), eq(messages.orgId, user.orgId)))
    .orderBy(asc(messages.createdAt));
  return Response.json({ messages: rows });
}

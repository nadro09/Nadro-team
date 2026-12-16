/**
 * End-to-end check of the agent loop against a stubbed OpenAI-compatible
 * provider. It proves the provider client, the tool-calling loop, the tool
 * execution and the usage accounting work — without calling a real model and
 * without leaving any data behind.
 *
 *   npm run check:agent
 */
import { createServer } from "http";
import { randomUUID } from "crypto";
import { and, eq } from "drizzle-orm";
import { db, pool } from "../src/lib/db";
import {
  conversations,
  messages,
  modelUsage,
  organizations,
  users,
} from "../src/lib/db/schema";
import { saveLead } from "../src/lib/crm";

const PORT = 8123;
let calls = 0;

const stub = createServer((req, res) => {
  if (req.method !== "POST" || !req.url?.endsWith("/chat/completions")) {
    res.writeHead(404).end("not found");
    return;
  }
  let raw = "";
  req.on("data", (chunk) => (raw += chunk));
  req.on("end", () => {
    calls += 1;
    const body = JSON.parse(raw || "{}") as {
      messages?: { role: string }[];
      tools?: unknown[];
    };
    const alreadyUsedTool = (body.messages ?? []).some((m) => m.role === "tool");
    res.writeHead(200, { "Content-Type": "application/json" });
    if (!alreadyUsedTool && (body.tools ?? []).length > 0) {
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  {
                    id: "call_stub_1",
                    type: "function",
                    function: {
                      name: "crm_check_duplicate",
                      arguments: JSON.stringify({ name: "Agent Check Clinic" }),
                    },
                  },
                ],
              },
            },
          ],
          usage: { prompt_tokens: 120, completion_tokens: 20 },
        }),
      );
      return;
    }
    res.end(
      JSON.stringify({
        choices: [{ message: { content: "Done — the CRM was checked." } }],
        usage: { prompt_tokens: 200, completion_tokens: 30 },
      }),
    );
  });
});

async function main() {
  await new Promise<void>((resolve) => stub.listen(PORT, "127.0.0.1", resolve));
  process.env.AI_API_KEY = "stub-key-for-check";
  process.env.AI_BASE_URL = `http://127.0.0.1:${PORT}`;
  process.env.AI_MODEL = "stub-model";

  // Imported after the env is set: the AI layer reads process.env lazily.
  const { runChatTurn } = await import("../src/lib/agent");

  const slug = `agent-check-${randomUUID().slice(0, 8)}`;
  const [org] = await db.insert(organizations).values({ name: "Agent Check Org", slug }).returning();
  const [user] = await db
    .insert(users)
    .values({
      orgId: org.id,
      email: `${slug}@example.com`,
      name: "Check Runner",
      role: "owner",
      passwordHash: "x",
    })
    .returning();
  const [conv] = await db
    .insert(conversations)
    .values({ orgId: org.id, userId: user.id, title: "check" })
    .returning();

  const events: { type: string; name?: string; ok?: boolean; content?: string }[] = [];
  const result = await runChatTurn({
    orgId: org.id,
    userId: user.id,
    conversationId: conv.id,
    model: "default",
    agentMode: true,
    userText: "Check whether Agent Check Clinic is already in the CRM.",
    emit: (event) => events.push(event as { type: string }),
  });

  const failures: string[] = [];
  const toolEvent = events.find((e) => e.type === "tool");
  if (!toolEvent) failures.push("the tool loop never ran a tool");
  if (toolEvent && toolEvent.name !== "crm_check_duplicate")
    failures.push(`unexpected tool ${toolEvent.name}`);
  if (!result.content.includes("Done")) failures.push("final assistant message missing");

  const stored = await db.select().from(messages).where(eq(messages.conversationId, conv.id));
  if (!stored.some((m) => m.role === "assistant")) failures.push("assistant message was not stored");

  const usage = await db.select().from(modelUsage).where(eq(modelUsage.orgId, org.id));
  if (usage.length === 0) failures.push("token usage was not recorded");

  // Duplicate memory: same company twice must not create a second lead.
  const first = await saveLead(org.id, {
    name: "Agent Check Clinic",
    website: "https://agent-check.example.com",
    phone: "+966 50 000 0001",
  });
  const second = await saveLead(org.id, {
    name: "Agent Check Clinic Co.",
    website: "https://www.agent-check.example.com/contact",
    phone: "00966500000001",
  });
  const third = await saveLead(org.id, {
    name: "Agent Check Clinic and Spa",
    website: "https://another-domain.example.com",
  });
  if (!first.created) failures.push("first save should create a lead");
  if (second.created) failures.push("second save should be refused as a duplicate");
  if (second.verdict !== "duplicate") failures.push(`second verdict was ${second.verdict}`);
  if (third.verdict !== "ambiguous") failures.push(`similar-name verdict was ${third.verdict}`);

  await db.delete(organizations).where(eq(organizations.id, org.id));
  stub.close();
  await pool.end();

  console.log(`Provider calls: ${calls}`);
  console.log(`Tool loop: ${toolEvent ? `${toolEvent.name} (ok=${toolEvent.ok})` : "FAILED"}`);
  console.log(`Usage rows: ${usage.length}`);
  console.log(`Dedupe: first=${first.verdict} second=${second.verdict} similar=${third.verdict}`);

  if (failures.length) {
    console.error("\nFAILED:");
    for (const f of failures) console.error(` - ${f}`);
    process.exit(1);
  }
  console.log("\nAll agent checks passed.");
}

main().catch(async (err) => {
  console.error(err);
  stub.close();
  await pool.end().catch(() => undefined);
  process.exit(1);
});

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { agents } from "@/lib/db/schema";
import { requireRole, requireUser } from "@/lib/auth";
import { logActivity } from "@/lib/audit";

const keySchema = z.string().trim().min(1).max(64);

/** Enable or disable an agent for this organisation. */
export async function toggleAgent(formData: FormData) {
  const user = await requireUser();
  const key = keySchema.parse(formData.get("key") ?? "");

  const [agent] = await db
    .select({ enabled: agents.enabled })
    .from(agents)
    .where(and(eq(agents.orgId, user.orgId), eq(agents.key, key)))
    .limit(1);
  if (!agent) return;

  await db
    .update(agents)
    .set({ enabled: !agent.enabled })
    .where(and(eq(agents.orgId, user.orgId), eq(agents.key, key)));

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: agent.enabled ? "agent.disabled" : "agent.enabled",
    entity: "agent",
    entityId: key,
  });

  revalidatePath("/agents");
  revalidatePath(`/agents/${key}`);
}

const promptSchema = z.object({
  key: z.string().trim().min(1).max(64),
  systemPrompt: z.string().trim().min(1).max(8000),
});

/** Save an agent's system prompt. Owner/admin only. */
export async function saveSystemPrompt(formData: FormData) {
  const user = await requireRole(["owner", "admin"]);
  const parsed = promptSchema.safeParse({
    key: formData.get("key") ?? "",
    systemPrompt: formData.get("systemPrompt") ?? "",
  });
  const rawKey = String(formData.get("key") ?? "");
  if (!parsed.success) {
    redirect(`/agents/${encodeURIComponent(rawKey)}?error=${encodeURIComponent("prompt")}`);
  }

  const [updated] = await db
    .update(agents)
    .set({ systemPrompt: parsed.data.systemPrompt })
    .where(and(eq(agents.orgId, user.orgId), eq(agents.key, parsed.data.key)))
    .returning({ key: agents.key });
  if (!updated) {
    redirect(`/agents/${encodeURIComponent(parsed.data.key)}?error=${encodeURIComponent("notfound")}`);
  }

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "agent.prompt_updated",
    entity: "agent",
    entityId: updated.key,
  });

  revalidatePath("/agents");
  revalidatePath(`/agents/${updated.key}`);
  redirect(`/agents/${encodeURIComponent(updated.key)}?saved=1`);
}
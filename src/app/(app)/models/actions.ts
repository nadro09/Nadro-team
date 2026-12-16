"use server";

import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { modelConfigs } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { logActivity } from "@/lib/audit";

const addSchema = z.object({
  provider: z.string().trim().min(1, "Provider is required").max(60),
  model: z
    .string()
    .trim()
    .min(1, "Model is required")
    .max(120)
    .regex(/^[a-zA-Z0-9._\/-]+$/, "Model id contains invalid characters"),
  label: z.string().trim().min(1, "Label is required").max(120),
  purpose: z.string().trim().max(120).default("chat"),
  isDefault: z.coerce.boolean().default(false),
});

function back(message: string): never {
  redirect(`/models?error=${encodeURIComponent(message)}`);
}

export async function addModelConfig(formData: FormData) {
  const user = await requireUser();
  const parsed = addSchema.safeParse({
    provider: formData.get("provider"),
    model: formData.get("model"),
    label: formData.get("label"),
    purpose: formData.get("purpose") ?? "chat",
    isDefault: formData.get("isDefault") === "on",
  });
  if (!parsed.success) {
    back(parsed.error.issues[0]?.message ?? "Invalid model configuration");
  }
  const data = parsed.data;

  const duplicate = await db
    .select({ id: modelConfigs.id })
    .from(modelConfigs)
    .where(and(eq(modelConfigs.orgId, user.orgId), eq(modelConfigs.model, data.model)))
    .limit(1);
  if (duplicate.length) back("That model is already configured");

  const [row] = await db
    .insert(modelConfigs)
    .values({
      orgId: user.orgId,
      provider: data.provider,
      model: data.model,
      label: data.label,
      purpose: data.purpose,
      isDefault: data.isDefault,
      enabled: true,
    })
    .returning({ id: modelConfigs.id });

  if (data.isDefault) {
    // Only one default per organisation.
    await db
      .update(modelConfigs)
      .set({ isDefault: false })
      .where(and(eq(modelConfigs.orgId, user.orgId), ne(modelConfigs.id, row.id)));
  }

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "model_config.added",
    entity: "model_config",
    entityId: row.id,
    meta: { model: data.model, provider: data.provider },
  });

  revalidatePath("/models");
}

export async function toggleModelConfig(formData: FormData) {
  const user = await requireUser();
  const id = z.string().uuid().safeParse(formData.get("id") ?? "");
  const enabled = z.enum(["true", "false"]).safeParse(formData.get("enabled"));
  if (!id.success || !enabled.success) back("Invalid toggle request");

  await db
    .update(modelConfigs)
    .set({ enabled: enabled.data === "true" })
    .where(and(eq(modelConfigs.id, id.data), eq(modelConfigs.orgId, user.orgId)));

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "model_config.toggled",
    entity: "model_config",
    entityId: id.data,
    meta: { enabled: enabled.data === "true" },
  });

  revalidatePath("/models");
}

export async function setDefaultModelConfig(formData: FormData) {
  const user = await requireUser();
  const id = z.string().uuid().safeParse(formData.get("id") ?? "");
  if (!id.success) back("Invalid default request");

  const [target] = await db
    .select({ id: modelConfigs.id })
    .from(modelConfigs)
    .where(and(eq(modelConfigs.id, id.data), eq(modelConfigs.orgId, user.orgId)))
    .limit(1);
  if (!target) back("Model configuration not found");

  // Exactly one default per organisation: unset every other row, then set this one.
  await db.transaction(async (tx) => {
    await tx
      .update(modelConfigs)
      .set({ isDefault: false })
      .where(eq(modelConfigs.orgId, user.orgId));
    await tx
      .update(modelConfigs)
      .set({ isDefault: true })
      .where(and(eq(modelConfigs.id, target.id), eq(modelConfigs.orgId, user.orgId)));
  });

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "model_config.default_set",
    entity: "model_config",
    entityId: target.id,
  });

  revalidatePath("/models");
}

export async function deleteModelConfig(formData: FormData) {
  const user = await requireUser();
  const id = z.string().uuid().safeParse(formData.get("id") ?? "");
  if (!id.success) back("Invalid delete request");

  await db
    .delete(modelConfigs)
    .where(and(eq(modelConfigs.id, id.data), eq(modelConfigs.orgId, user.orgId)));

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "model_config.deleted",
    entity: "model_config",
    entityId: id.data,
  });

  revalidatePath("/models");
}
"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { knowledgeDocuments } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";

const CATEGORIES = ["brand", "services", "sales", "pricing", "general"] as const;

const docInput = z.object({
  title: z.string().trim().min(1, "Give the document a title.").max(160),
  category: z.enum(CATEGORIES),
  content: z.string().trim().min(1, "Content cannot be empty.").max(20000),
  tags: z.array(z.string().trim().min(1).max(40)).max(12),
});

export type KnowledgeActionResult = { error: string } | { ok: true };

function parseForm(formData: FormData) {
  const rawTags = formData.get("tags");
  const tags =
    typeof rawTags === "string"
      ? Array.from(
          new Set(
            rawTags
              .split(",")
              .map((tag) => tag.trim())
              .filter(Boolean),
          ),
        ).slice(0, 12)
      : [];
  return {
    title: formData.get("title") ?? "",
    category: formData.get("category") ?? "general",
    content: formData.get("content") ?? "",
    tags,
  };
}

export async function createKnowledgeDocument(
  formData: FormData,
): Promise<KnowledgeActionResult> {
  const user = await requireUser();
  const parsed = docInput.safeParse(parseForm(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  await db.insert(knowledgeDocuments).values({
    orgId: user.orgId,
    title: parsed.data.title,
    category: parsed.data.category,
    content: parsed.data.content,
    tags: parsed.data.tags,
  });

  revalidatePath("/knowledge");
  return { ok: true };
}

export async function updateKnowledgeDocument(
  formData: FormData,
): Promise<KnowledgeActionResult> {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  if (!z.string().uuid().safeParse(id).success) return { error: "Unknown document." };

  const parsed = docInput.safeParse(parseForm(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const updated = await db
    .update(knowledgeDocuments)
    .set({
      title: parsed.data.title,
      category: parsed.data.category,
      content: parsed.data.content,
      tags: parsed.data.tags,
      updatedAt: new Date(),
    })
    .where(and(eq(knowledgeDocuments.id, id), eq(knowledgeDocuments.orgId, user.orgId)))
    .returning({ id: knowledgeDocuments.id });

  if (updated.length === 0) return { error: "Document not found." };

  revalidatePath("/knowledge");
  return { ok: true };
}

export async function deleteKnowledgeDocument(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  if (!z.string().uuid().safeParse(id).success) return;

  await db
    .delete(knowledgeDocuments)
    .where(and(eq(knowledgeDocuments.id, id), eq(knowledgeDocuments.orgId, user.orgId)));

  revalidatePath("/knowledge");
}
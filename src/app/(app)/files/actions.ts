"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { files } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";

export async function deleteFile(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  if (!z.string().uuid().safeParse(id).success) return;

  await db.delete(files).where(and(eq(files.id, id), eq(files.orgId, user.orgId)));
  revalidatePath("/files");
}
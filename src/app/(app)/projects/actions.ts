"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";

const projectInput = z.object({
  name: z.string().trim().min(1, "Give the project a name.").max(120),
  description: z.string().trim().max(600).optional().default(""),
  instructions: z.string().trim().max(8000).optional().default(""),
});

function readForm(formData: FormData) {
  return {
    name: formData.get("name") ?? "",
    description: formData.get("description") ?? "",
    instructions: formData.get("instructions") ?? "",
  };
}

export async function createProject(formData: FormData): Promise<void> {
  const user = await requireUser();
  const parsed = projectInput.safeParse(readForm(formData));
  if (!parsed.success) return;

  const [row] = await db
    .insert(projects)
    .values({
      orgId: user.orgId,
      name: parsed.data.name,
      description: parsed.data.description,
      instructions: parsed.data.instructions,
      createdBy: user.id,
    })
    .returning({ id: projects.id });

  revalidatePath("/projects");
  redirect(`/projects/${row.id}`);
}

export async function updateProject(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  const parsed = projectInput.safeParse(readForm(formData));
  if (!parsed.success) return;
  if (!z.string().uuid().safeParse(id).success) return;

  await db
    .update(projects)
    .set({
      name: parsed.data.name,
      description: parsed.data.description,
      instructions: parsed.data.instructions,
      updatedAt: new Date(),
    })
    .where(and(eq(projects.id, id), eq(projects.orgId, user.orgId)));

  revalidatePath("/projects");
  revalidatePath(`/projects/${id}`);
}
"use server";

import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { organizations, users } from "@/lib/db/schema";
import { hashPassword, requireRole, requireUser, verifyPassword } from "@/lib/auth";
import { logActivity } from "@/lib/audit";

function back(message: string): never {
  redirect(`/settings?error=${encodeURIComponent(message)}`);
}

export async function updateProfile(formData: FormData) {
  const user = await requireUser();
  const parsed = z
    .object({
      name: z.string().trim().min(1, "Name is required").max(120),
      email: z.string().trim().toLowerCase().email("Enter a valid email"),
      locale: z.enum(["en", "ar"]),
    })
    .safeParse({
      name: formData.get("name"),
      email: formData.get("email"),
      locale: formData.get("locale") ?? "en",
    });
  if (!parsed.success) back(parsed.error.issues[0]?.message ?? "Invalid profile details");

  const clash = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, parsed.data.email), ne(users.id, user.id)))
    .limit(1);
  if (clash.length) back("That email is already used by another account");

  await db
    .update(users)
    .set({ name: parsed.data.name, email: parsed.data.email, locale: parsed.data.locale })
    .where(eq(users.id, user.id));

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "user.profile_updated",
    entity: "user",
    entityId: user.id,
  });

  revalidatePath("/settings");
  redirect("/settings?saved=profile");
}

export async function changePassword(formData: FormData) {
  const user = await requireUser();
  const parsed = z
    .object({
      currentPassword: z.string().min(1, "Enter your current password"),
      newPassword: z.string().min(8, "New password must be at least 8 characters").max(200),
      confirmPassword: z.string().min(1),
    })
    .safeParse({
      currentPassword: formData.get("currentPassword"),
      newPassword: formData.get("newPassword"),
      confirmPassword: formData.get("confirmPassword"),
    });
  if (!parsed.success) back(parsed.error.issues[0]?.message ?? "Invalid password change");
  if (parsed.data.newPassword !== parsed.data.confirmPassword) {
    back("New password and confirmation do not match");
  }

  const [row] = await db
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  if (!row) back("Account not found");

  const ok = await verifyPassword(parsed.data.currentPassword, row.passwordHash);
  if (!ok) back("Your current password is incorrect");

  const passwordHash = await hashPassword(parsed.data.newPassword);
  await db.update(users).set({ passwordHash }).where(eq(users.id, user.id));

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "user.password_changed",
    entity: "user",
    entityId: user.id,
  });

  revalidatePath("/settings");
  redirect("/settings?saved=password");
}

export async function updateOrganization(formData: FormData) {
  const user = await requireRole(["owner", "admin"]);
  const parsed = z
    .object({ name: z.string().trim().min(1, "Organisation name is required").max(160) })
    .safeParse({ name: formData.get("name") });
  if (!parsed.success) back(parsed.error.issues[0]?.message ?? "Invalid organisation name");

  await db
    .update(organizations)
    .set({ name: parsed.data.name })
    .where(eq(organizations.id, user.orgId));

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "organization.renamed",
    entity: "organization",
    entityId: user.orgId,
  });

  revalidatePath("/settings");
  redirect("/settings?saved=organization");
}
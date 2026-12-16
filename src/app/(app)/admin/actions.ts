"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, count, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { companies, leads, users } from "@/lib/db/schema";
import { hashPassword, requireRole } from "@/lib/auth";
import { logActivity } from "@/lib/audit";

const ADMIN_PATH = "/admin";

function fail(message: string): never {
  redirect(`${ADMIN_PATH}?error=${encodeURIComponent(message)}`);
}

async function ownerCount(orgId: string) {
  const [row] = await db
    .select({ n: count() })
    .from(users)
    .where(and(eq(users.orgId, orgId), eq(users.role, "owner")));
  return Number(row?.n ?? 0);
}

const inviteSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(200),
  role: z.enum(["owner", "admin", "member"]),
});

/** Create a teammate with a generated temporary password (shown once, hashed at rest). */
export async function inviteUser(formData: FormData) {
  const user = await requireRole(["owner", "admin"]);
  const parsed = inviteSchema.safeParse({
    name: formData.get("name") ?? "",
    email: formData.get("email") ?? "",
    role: formData.get("role") ?? "member",
  });
  if (!parsed.success) fail("Enter a valid name, email and role.");
  const { name, email, role } = parsed.data;

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existing.length) fail(`A user with the email ${email} already exists.`);

  const tempPassword = `chwix-${randomBytes(6).toString("hex")}`;
  const passwordHash = await hashPassword(tempPassword);
  const [created] = await db
    .insert(users)
    .values({ orgId: user.orgId, email, name, role, passwordHash })
    .returning({ id: users.id });

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "user.invited",
    entity: "user",
    entityId: created?.id ?? "",
    meta: { email, role },
  });

  revalidatePath(ADMIN_PATH);
  redirect(
    `${ADMIN_PATH}?invited=${encodeURIComponent(email)}&temp=${encodeURIComponent(tempPassword)}`,
  );
}

const roleSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(["owner", "admin", "member"]),
});

/** Change a teammate's role, never leaving the workspace without an owner. */
export async function changeUserRole(formData: FormData) {
  const user = await requireRole(["owner", "admin"]);
  const parsed = roleSchema.safeParse({
    userId: formData.get("userId") ?? "",
    role: formData.get("role") ?? "",
  });
  if (!parsed.success) fail("Invalid role change request.");
  const { userId, role } = parsed.data;

  const [target] = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(and(eq(users.orgId, user.orgId), eq(users.id, userId)))
    .limit(1);
  if (!target) fail("That user is not part of this organisation.");
  if (target.role === "owner" && role !== "owner" && (await ownerCount(user.orgId)) <= 1) {
    fail("The workspace must keep at least one owner.");
  }

  await db
    .update(users)
    .set({ role })
    .where(and(eq(users.orgId, user.orgId), eq(users.id, userId)));

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "user.role_changed",
    entity: "user",
    entityId: userId,
    meta: { to: role },
  });

  revalidatePath(ADMIN_PATH);
  redirect(ADMIN_PATH);
}

const deleteSchema = z.string().uuid();

/** Remove a teammate. Never yourself, never the last owner. */
export async function deleteUser(formData: FormData) {
  const user = await requireRole(["owner", "admin"]);
  const parsed = deleteSchema.safeParse(formData.get("userId") ?? "");
  if (!parsed.success) fail("Invalid delete request.");
  const userId = parsed.data;
  if (userId === user.id) fail("You cannot delete your own account.");

  const [target] = await db
    .select({ id: users.id, role: users.role, email: users.email })
    .from(users)
    .where(and(eq(users.orgId, user.orgId), eq(users.id, userId)))
    .limit(1);
  if (!target) fail("That user is not part of this organisation.");
  if (target.role === "owner" && (await ownerCount(user.orgId)) <= 1) {
    fail("You cannot delete the last owner of the workspace.");
  }

  await db.delete(users).where(and(eq(users.orgId, user.orgId), eq(users.id, userId)));

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "user.deleted",
    entity: "user",
    entityId: userId,
    meta: { email: target.email },
  });

  revalidatePath(ADMIN_PATH);
  redirect(ADMIN_PATH);
}

/** Delete the seeded demo companies (source='demo_seed'); cascades to their leads. */
export async function purgeDemoData() {
  const user = await requireRole(["owner", "admin"]);
  const demoCompanyIds = db
    .select({ id: leads.companyId })
    .from(leads)
    .where(and(eq(leads.orgId, user.orgId), eq(leads.source, "demo_seed")));

  const removed = await db
    .delete(companies)
    .where(and(eq(companies.orgId, user.orgId), inArray(companies.id, demoCompanyIds)))
    .returning({ id: companies.id });

  if (removed.length) {
    await logActivity({
      orgId: user.orgId,
      userId: user.id,
      action: "demo_data.purged",
      entity: "company",
      meta: { companies: removed.length },
    });
  }

  revalidatePath(ADMIN_PATH);
  revalidatePath("/crm");
  redirect(`${ADMIN_PATH}?purged=${removed.length}`);
}
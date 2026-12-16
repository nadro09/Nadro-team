"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { integrations } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { logActivity } from "@/lib/audit";
import { INTEGRATION_PROVIDERS, integrationEnvStatus } from "@/lib/integrations";

export async function connectIntegration(formData: FormData) {
  const user = await requireUser();
  const providerKey = z.string().trim().min(1).max(60).safeParse(formData.get("provider"));
  if (!providerKey.success) {
    redirect("/integrations?error=Unknown%20provider");
  }
  const provider = INTEGRATION_PROVIDERS.find((p) => p.key === providerKey.data);
  if (!provider) {
    redirect("/integrations?error=Unknown%20provider");
  }

  const { configured, missing } = integrationEnvStatus(provider);

  if (!configured) {
    // Never pretend to be connected: keep the row disconnected and record which
    // configuration is missing (names only, never values).
    await db
      .insert(integrations)
      .values({
        orgId: user.orgId,
        provider: provider.key,
        status: "disconnected",
        accountLabel: "",
        scopes: provider.scopes,
        lastError: `Missing environment configuration: ${missing.join(", ")}. Add these secrets, then retry.`,
      })
      .onConflictDoUpdate({
        target: [integrations.orgId, integrations.provider],
        set: {
          status: "disconnected",
          accountLabel: "",
          scopes: provider.scopes,
          lastError: `Missing environment configuration: ${missing.join(", ")}. Add these secrets, then retry.`,
        },
      });
  } else {
    // OAuth callback endpoints are not implemented in this app, so a "live"
    // connection is impossible. Record an honest error instead of faking one.
    await db
      .insert(integrations)
      .values({
        orgId: user.orgId,
        provider: provider.key,
        status: "error",
        accountLabel: "",
        scopes: provider.scopes,
        lastError:
          "OAuth callback is not implemented yet. No live channel exists — configure the provider through its developer console and reconnect once OAuth support ships.",
      })
      .onConflictDoUpdate({
        target: [integrations.orgId, integrations.provider],
        set: {
          status: "error",
          accountLabel: "",
          scopes: provider.scopes,
          lastError:
            "OAuth callback is not implemented yet. No live channel exists — configure the provider through its developer console and reconnect once OAuth support ships.",
        },
      });
  }

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "integration.connect_requested",
    entity: "integration",
    entityId: provider.key,
    meta: { configured },
  });

  revalidatePath("/integrations");
}

export async function disconnectIntegration(formData: FormData) {
  const user = await requireUser();
  const providerKey = z.string().trim().min(1).max(60).safeParse(formData.get("provider"));
  if (!providerKey.success) {
    redirect("/integrations?error=Unknown%20provider");
  }
  const provider = INTEGRATION_PROVIDERS.find((p) => p.key === providerKey.data);
  if (!provider) {
    redirect("/integrations?error=Unknown%20provider");
  }

  await db
    .insert(integrations)
    .values({
      orgId: user.orgId,
      provider: provider.key,
      status: "disconnected",
      accountLabel: "",
      scopes: provider.scopes,
      lastError: "",
    })
    .onConflictDoUpdate({
      target: [integrations.orgId, integrations.provider],
      set: {
        status: "disconnected",
        accountLabel: "",
        lastError: "",
      },
    });

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "integration.disconnected",
    entity: "integration",
    entityId: provider.key,
  });

  revalidatePath("/integrations");
}
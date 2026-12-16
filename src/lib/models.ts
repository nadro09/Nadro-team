import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { modelConfigs } from "@/lib/db/schema";
import { env } from "@/lib/env";

export type ModelOption = { value: string; label: string };

export async function getModelOptions(orgId: string): Promise<ModelOption[]> {
  const rows = await db
    .select()
    .from(modelConfigs)
    .where(eq(modelConfigs.orgId, orgId));
  const enabled = rows.filter((r) => r.enabled);
  const options: ModelOption[] = [
    { value: "default", label: `${env.ai.model} (workspace default)` },
  ];
  for (const row of enabled) {
    if (row.model === env.ai.model) continue;
    options.push({
      value: row.model,
      label: `${row.label}${row.isDefault ? " · default" : ""}`,
    });
  }
  return options;
}

export const MODEL_CATALOGUE = [
  { provider: "openai", model: "gpt-4o-mini", label: "GPT-4o mini" },
  { provider: "openai", model: "gpt-4o", label: "GPT-4o" },
  { provider: "openai", model: "gpt-4.1", label: "GPT-4.1" },
  { provider: "openai", model: "gpt-4.1-mini", label: "GPT-4.1 mini" },
  { provider: "anthropic", model: "claude-sonnet-4-20250514", label: "Claude Sonnet 4" },
  { provider: "anthropic", model: "claude-3-5-sonnet-latest", label: "Claude 3.5 Sonnet" },
];

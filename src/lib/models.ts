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

// Every model here is served by the workspace's own local runtime (the `ai` service in
// docker-compose.base44.yml). No third-party AI provider is called and no prompt, document
// or lead record leaves our infrastructure. To offer another self-hosted model, pull it into
// the local runtime and add it below.
export const LOCAL_PROVIDER = "local";

export const MODEL_CATALOGUE = [
  { provider: LOCAL_PROVIDER, model: "qwen2.5:1.5b", label: "Qwen 2.5 1.5B — self-hosted" },
];

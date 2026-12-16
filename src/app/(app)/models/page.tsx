import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { Cpu, KeyRound, Star, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { modelConfigs, modelUsage } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { aiConfigured, aiStatus } from "@/lib/ai";
import { MODEL_CATALOGUE } from "@/lib/models";
import { PageBody } from "@/components/page-body";
import { Badge, Card, EmptyState, Notice, PageHeader, StatusPill } from "@/components/ui";
import { formatDateTime, titleCase } from "@/lib/utils";
import {
  addModelConfig,
  deleteModelConfig,
  setDefaultModelConfig,
  toggleModelConfig,
} from "./actions";

export const metadata = { title: "Model settings · CHWIX AI" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

// Presence checks only — key names, never values.
const ENV_KEYS = ["AI_API_KEY", "AI_BASE_URL", "AI_MODEL", "SEARCH_API_KEY"] as const;

export default async function ModelsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const error = one(params.error);

  const configured = aiConfigured();

  const [configs, totals, recentUsage] = await Promise.all([
    db
      .select()
      .from(modelConfigs)
      .where(eq(modelConfigs.orgId, user.orgId))
      .orderBy(desc(modelConfigs.isDefault), desc(modelConfigs.createdAt)),
    db
      .select({
        model: modelUsage.model,
        tokensIn: sql<number>`coalesce(sum(${modelUsage.tokensIn}), 0)::bigint`,
        tokensOut: sql<number>`coalesce(sum(${modelUsage.tokensOut}), 0)::bigint`,
        costUsd: sql<number>`coalesce(sum(${modelUsage.costUsd}), 0)::float8`,
      })
      .from(modelUsage)
      .where(eq(modelUsage.orgId, user.orgId))
      .groupBy(modelUsage.model)
      .orderBy(desc(sql`sum(${modelUsage.costUsd})`)),
    db
      .select()
      .from(modelUsage)
      .where(eq(modelUsage.orgId, user.orgId))
      .orderBy(desc(modelUsage.createdAt))
      .limit(10),
  ]);

  return (
    <PageBody>
      <PageHeader
        eyebrow="Model settings"
        title="Models"
        subtitle="Which self-hosted model the workspace runs, which models agents may pick, and what they cost in tokens."
        actions={
          <Link href="/integrations" className="btn-ghost">
            Integration keys live here
          </Link>
        }
      />

      {error ? (
        <div className="mb-4">
          <Notice tone="error" title="Something went wrong">
            {error}
          </Notice>
        </div>
      ) : null}

      <div className="mb-6 space-y-4">
        {configured ? (
          <Notice tone="success" title="Own model connected">
            This workspace runs on its own local model runtime: prompts, documents and lead data
            stay inside our infrastructure, and no external AI provider is called.
          </Notice>
        ) : (
          <Notice tone="warn" title="Local model runtime not connected">
            The workspace&apos;s own model service is not configured, so every AI feature (chat,
            proposal drafting, creative generation) shows an honest notice instead of producing
            output. Start the local model service and set <code>AI_BASE_URL</code> and{" "}
            <code>AI_API_KEY</code>.
          </Notice>
        )}
        <Notice tone="info" title="Where keys live">
          API keys are supplied through <strong>environment secrets</strong> only. They are never
          stored in the browser, in the database, or exposed to the client — this page shows key
          names and presence, never values.
        </Notice>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <section>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
              Active provider configuration
            </h2>
            <Card className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="label mb-0">Provider status</p>
                <div className="mt-1">
                  <StatusPill status={configured ? "connected" : "error"} />
                </div>
              </div>
              <div>
                <p className="label mb-0">Model in use</p>
                <p className="mt-1 font-mono text-xs">{aiStatus().model}</p>
              </div>
              <div className="sm:col-span-1">
                <p className="label mb-0">Environment keys (names only)</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ENV_KEYS.map((key) => (
                    <span
                      key={key}
                      className={
                        process.env[key]
                          ? "chip bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "chip bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300"
                      }
                    >
                      <KeyRound size={11} />
                      <span className="font-mono">{key}</span>
                      {process.env[key] ? "· set" : "· missing"}
                    </span>
                  ))}
                </div>
              </div>
              <p className="text-xs text-muted sm:col-span-2 dark:text-night-muted">
                Presence only: values are read from environment secrets at runtime and are never
                displayed, logged or persisted.
              </p>
            </Card>
          </section>

          <section>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
              Workspace models
            </h2>
            {configs.length === 0 ? (
              <EmptyState
                icon={<Cpu size={28} />}
                title="No workspace models configured"
                description="Add a model on the right so agents can pick it. The workspace falls back to the provider default."
              />
            ) : (
              <div className="table-wrap">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Model</th>
                      <th>Purpose</th>
                      <th>Default</th>
                      <th>Enabled</th>
                      <th className="text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {configs.map((config) => (
                      <tr key={config.id}>
                        <td>
                          <p className="font-medium">{config.label}</p>
                          <p className="font-mono text-xs text-muted dark:text-night-muted">
                            {config.provider} / {config.model}
                          </p>
                        </td>
                        <td>{titleCase(config.purpose)}</td>
                        <td>{config.isDefault ? <Badge>Default</Badge> : <span className="text-xs text-muted">—</span>}</td>
                        <td>
                          <form action={toggleModelConfig}>
                            <input type="hidden" name="id" value={config.id} />
                            <input
                              type="hidden"
                              name="enabled"
                              value={config.enabled ? "false" : "true"}
                            />
                            <button type="submit" className="btn-quiet text-xs">
                              {config.enabled ? "Disable" : "Enable"}
                            </button>
                          </form>
                          <div className="mt-1">
                            <StatusPill status={config.enabled ? "done" : "pending"} />
                          </div>
                        </td>
                        <td className="text-end">
                          <div className="flex justify-end gap-2">
                            {!config.isDefault ? (
                              <form action={setDefaultModelConfig}>
                                <input type="hidden" name="id" value={config.id} />
                                <button type="submit" className="btn-quiet" title="Set as default">
                                  <Star size={14} /> Default
                                </button>
                              </form>
                            ) : null}
                            <form action={deleteModelConfig}>
                              <input type="hidden" name="id" value={config.id} />
                              <button type="submit" className="btn-danger" title="Delete">
                                <Trash2 size={14} />
                              </button>
                            </form>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
              Usage totals per model
            </h2>
            {totals.length === 0 ? (
              <Card>
                <p className="text-sm text-muted dark:text-night-muted">
                  No model usage recorded yet. Totals appear once agents run with a configured
                  provider.
                </p>
              </Card>
            ) : (
              <div className="table-wrap">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Model</th>
                      <th>Tokens in</th>
                      <th>Tokens out</th>
                      <th>Cost (USD)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {totals.map((row) => (
                      <tr key={row.model}>
                        <td className="font-mono text-xs">{row.model}</td>
                        <td>{Number(row.tokensIn).toLocaleString()}</td>
                        <td>{Number(row.tokensOut).toLocaleString()}</td>
                        <td>${Number(row.costUsd).toFixed(4)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
              Last 10 usage records
            </h2>
            {recentUsage.length === 0 ? (
              <Card>
                <p className="text-sm text-muted dark:text-night-muted">
                  No usage rows yet.
                </p>
              </Card>
            ) : (
              <div className="space-y-2">
                {recentUsage.map((row) => (
                  <Card key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span className="font-mono text-xs">{row.model}</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge>in {row.tokensIn.toLocaleString()}</Badge>
                      <Badge>out {row.tokensOut.toLocaleString()}</Badge>
                      <Badge>${row.costUsd.toFixed(4)}</Badge>
                      <span className="text-xs text-muted dark:text-night-muted">
                        {formatDateTime(row.createdAt)}
                      </span>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>
        </div>

        <Card as="section" className="h-fit">
          <h2 className="mb-4 flex items-center gap-2 font-display text-lg">
            <Cpu size={17} className="text-chwix-deep" /> Add model
          </h2>
          <form action={addModelConfig} className="space-y-3">
            <div>
              <label className="label" htmlFor="m-provider">
                Provider
              </label>
              <input
                id="m-provider"
                name="provider"
                required
                maxLength={60}
                list="provider-options"
                className="input"
                placeholder="local"
              />
              <datalist id="provider-options">
                {[...new Set(MODEL_CATALOGUE.map((m) => m.provider))].map((provider) => (
                  <option key={provider} value={provider} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="label" htmlFor="m-model">
                Model id
              </label>
              <input
                id="m-model"
                name="model"
                required
                maxLength={120}
                list="model-options"
                className="input"
                placeholder="qwen2.5:1.5b"
              />
              <datalist id="model-options">
                {MODEL_CATALOGUE.map((m) => (
                  <option key={m.model} value={m.model}>
                    {m.label}
                  </option>
                ))}
              </datalist>
            </div>
            <div>
              <label className="label" htmlFor="m-label">
                Label
              </label>
              <input
                id="m-label"
                name="label"
                required
                maxLength={120}
                className="input"
                placeholder="Fast drafting model"
              />
            </div>
            <div>
              <label className="label" htmlFor="m-purpose">
                Purpose
              </label>
              <input
                id="m-purpose"
                name="purpose"
                maxLength={120}
                defaultValue="chat"
                className="input"
                placeholder="chat"
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="isDefault" className="h-4 w-4 accent-chwix" />
              Set as workspace default (only one default is kept)
            </label>
            <button type="submit" className="btn-primary w-full">
              Add model
            </button>
          </form>
        </Card>
      </div>
    </PageBody>
  );
}
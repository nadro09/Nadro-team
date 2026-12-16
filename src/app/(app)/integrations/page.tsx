import { eq } from "drizzle-orm";
import { Plug, PlugZap } from "lucide-react";
import { db } from "@/lib/db";
import { integrations } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { INTEGRATION_PROVIDERS, integrationEnvStatus } from "@/lib/integrations";
import { PageBody } from "@/components/page-body";
import { Badge, Card, Notice, PageHeader, StatusPill } from "@/components/ui";
import { timeAgo, titleCase } from "@/lib/utils";
import { connectIntegration, disconnectIntegration } from "./actions";

export const metadata = { title: "Integrations · CHWIX AI" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function IntegrationsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const error = one(params.error);

  const rows = await db
    .select()
    .from(integrations)
    .where(eq(integrations.orgId, user.orgId));

  const byProvider = new Map(rows.map((row) => [row.provider, row]));

  return (
    <PageBody>
      <PageHeader
        eyebrow="Integrations"
        title="Integrations"
        subtitle="Connect messaging, email, workspace and search providers. Credentials are supplied as environment secrets — never stored in the browser or database."
      />

      {error ? (
        <div className="mb-4">
          <Notice tone="error" title="Something went wrong">
            {error}
          </Notice>
        </div>
      ) : null}

      <div className="mb-6">
        <Notice tone="warn" title="OAuth callbacks are not implemented">
          This build has no OAuth callback endpoints, so <strong>no live channel exists yet</strong>{" "}
          for any provider. “Connect” records the connection state and any missing configuration; it
          cannot complete a real OAuth flow. Providers become usable once OAuth support ships and
          their credentials are configured as environment secrets.
        </Notice>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {INTEGRATION_PROVIDERS.map((provider) => {
          const row = byProvider.get(provider.key);
          const { configured, missing } = integrationEnvStatus(provider);
          const status = row?.status ?? "disconnected";

          return (
            <Card as="section" key={provider.key}>
              <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 font-display text-base">
                    {provider.category === "messaging" ||
                    provider.category === "email" ||
                    provider.category === "workspace" ? (
                      <Plug size={16} className="text-chwix-deep" />
                    ) : (
                      <PlugZap size={16} className="text-chwix-deep" />
                    )}
                    {provider.name}
                  </h2>
                  <p className="mt-1 text-sm text-muted dark:text-night-muted">
                    {provider.description}
                  </p>
                </div>
                <StatusPill status={status} />
              </div>

              <div className="mb-3 flex flex-wrap items-center gap-1.5">
                <Badge>{titleCase(provider.category)}</Badge>
                {provider.scopes.length ? (
                  <Badge>Scopes: {provider.scopes.join(", ")}</Badge>
                ) : (
                  <Badge>No OAuth scopes</Badge>
                )}
                {configured ? (
                  <Badge>Environment credentials present</Badge>
                ) : (
                  <Badge>Missing env vars: {missing.join(", ") || "—"}</Badge>
                )}
              </div>

              <dl className="mb-4 space-y-1 text-xs text-muted dark:text-night-muted">
                <div className="flex gap-2">
                  <dt className="min-w-24 font-medium">Account</dt>
                  <dd>{row?.accountLabel || "Not connected"}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="min-w-24 font-medium">Last sync</dt>
                  <dd>{row?.lastSyncAt ? timeAgo(row.lastSyncAt) : "Never"}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="min-w-24 font-medium">Last error</dt>
                  <dd className={row?.lastError ? "text-red-600 dark:text-red-300" : undefined}>
                    {row?.lastError || "—"}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap gap-2">
                <form action={connectIntegration}>
                  <input type="hidden" name="provider" value={provider.key} />
                  <button type="submit" className="btn-ghost">
                    Connect
                  </button>
                </form>
                <form action={disconnectIntegration}>
                  <input type="hidden" name="provider" value={provider.key} />
                  <button type="submit" className="btn-quiet">
                    Disconnect
                  </button>
                </form>
              </div>
            </Card>
          );
        })}
      </div>
    </PageBody>
  );
}